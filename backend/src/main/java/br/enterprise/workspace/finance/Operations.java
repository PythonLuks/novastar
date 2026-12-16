package br.enterprise.workspace.finance;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ledger/{org}")
class Operations {
    private final Ledger ledger;
    private final JdbcClient db;
    private final PasswordEncoder encoder;

    Operations(Ledger ledger, JdbcClient db, PasswordEncoder encoder) {
        this.ledger=ledger;
        this.db=db;
        this.encoder=encoder;
    }

    record Budget(LocalDate period, BigDecimal amount) {}
    record Member(String email, String role, String password) {}
    record Line(String externalId, LocalDate date, String description, BigDecimal amount) {}
    record Batch(UUID account, List<Line> lines) {}
    record Match(UUID movement, boolean create) {}

    private void require(boolean condition) {
        if (!condition) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    private void admin(UUID org, Principal user) {
        boolean allowed=db.sql("select exists(select 1 from membership where org_id=? and email=? and active and is_admin)")
            .params(org,user.getName()).query(Boolean.class).single();
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private boolean valid(BigDecimal amount) {
        return amount!=null && amount.signum()!=0 && amount.scale()<=2
            && amount.abs().compareTo(BigDecimal.TEN.pow(16))<0;
    }

    @GetMapping("/closing")
    Map<String,Object> closing(@PathVariable UUID org,Principal user) {
        ledger.authorize(org,user,false);
        return db.sql("select closed_through::text from organization where id=?").param(org).query().singleRow();
    }

    record Closing(LocalDate through) {}

    @PostMapping("/closing")
    @Transactional
    void close(@PathVariable UUID org, Principal user,@RequestBody Closing closing) {
        admin(org,user);
        LocalDate through=closing.through();
        require(through!=null && through.getDayOfMonth()==through.lengthOfMonth()
            && through.isBefore(LocalDate.now(ZoneId.of("America/Sao_Paulo"))));
        int changed=db.sql("""
            update organization set closed_through=? where id=? and (closed_through is null or closed_through<?)
            """).params(through,org,through).update();
        if (changed!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        ledger.audit(org,user,"CLOSE "+through,org);
    }

    @GetMapping("/budgets")
    List<Map<String,Object>> budgets(@PathVariable UUID org, Principal user) {
        ledger.authorize(org,user,false);
        return db.sql("select period::text,amount::text from expense_budget where org_id=? order by period desc")
            .param(org).query().listOfRows();
    }

    @PostMapping("/budgets")
    @Transactional
    void budget(@PathVariable UUID org, Principal user, @RequestBody Budget budget) {
        admin(org,user);
        require(budget.period()!=null && budget.period().getDayOfMonth()==1
            && valid(budget.amount()) && budget.amount().signum()>0);
        ledger.checkPeriod(org,budget.period());
        db.sql("""
            insert into expense_budget values (?,?,?)
            on conflict(org_id,period) do update set amount=excluded.amount
            """).params(org,budget.period(),budget.amount()).update();
        ledger.audit(org,user,"BUDGET "+budget.period()+" "+budget.amount().toPlainString(),org);
    }

    @GetMapping("/members")
    List<Map<String,Object>> members(@PathVariable UUID org,Principal user) {
        admin(org,user);
        return db.sql("""
            select email,case when not active then 'remove' when portal_only then 'portal' when is_admin then 'admin' when can_write then 'writer' else 'reader' end as role
            from membership where org_id=? order by email
            """).param(org).query().listOfRows();
    }

    @PostMapping("/members")
    @Transactional
    void member(@PathVariable UUID org, Principal user, @RequestBody Member member) {
        admin(org,user);
        require(member.email()!=null && member.email().length()<=254 && member.email().matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"));
        String email=member.email().toLowerCase(Locale.ROOT);
        require(!email.equalsIgnoreCase(user.getName()) && member.role()!=null
            && Set.of("admin","writer","reader","portal","remove").contains(member.role()));
        boolean manager=member.role().equals("admin");
        boolean portal=member.role().equals("portal");
        boolean writer=manager || member.role().equals("writer");
        if (member.password()!=null) {
            require(!member.role().equals("remove") && member.password().length()>=12
                && !member.password().isBlank() && member.password().getBytes(StandardCharsets.UTF_8).length<=72);
            if (db.sql("insert into app_user values (?,?) on conflict do nothing")
                .params(email,encoder.encode(member.password())).update()==0)
                throw new ResponseStatusException(HttpStatus.CONFLICT);
            db.sql("insert into membership(email,org_id,can_write,is_admin,portal_only) values (?,?,?,?,?)")
                .params(email,org,writer,manager,portal).update();
        } else {
            int changed=member.role().equals("remove")
                ? db.sql("update membership set active=false where org_id=? and email=?").params(org,email).update()
                : db.sql("update membership set active=true,can_write=?,is_admin=?,portal_only=? where org_id=? and email=?")
                    .params(writer,manager,portal,org,email).update();
            require(changed==1);
        }
        ledger.audit(org,user,"MEMBER "+member.role()+" "+email,org);
    }

    @GetMapping("/audit")
    List<Map<String,Object>> audit(@PathVariable UUID org,Principal user) {
        admin(org,user);
        return db.sql("""
            select id,actor,action,resource,recorded_at::text from audit_event
            where org_id=? order by id desc limit 100
            """).param(org).query().listOfRows();
    }

    @GetMapping("/bank")
    List<Map<String,Object>> bank(@PathVariable UUID org,Principal user) {
        ledger.authorize(org,user,false);
        return db.sql("""
            select id,account_id,external_id,settled::text,description,amount::text,movement_id
            from statement_line where org_id=? order by settled desc,id
            """).param(org).query().listOfRows();
    }

    @PostMapping("/bank")
    @Transactional
    void upload(@PathVariable UUID org,Principal user,@RequestBody Batch batch) {
        ledger.authorize(org,user,true);
        ledger.checkAccount(org,batch.account());
        require(batch.lines()!=null && !batch.lines().isEmpty() && batch.lines().size()<=1000);
        int added=0;
        for (Line line:batch.lines()) {
            require(line!=null && line.externalId()!=null && !line.externalId().isBlank() && line.externalId().length()<=200
                && line.description()!=null && !line.description().isBlank() && line.description().length()<=120
                && valid(line.amount()) && line.date()!=null && !line.date().isAfter(LocalDate.now(ZoneId.of("America/Sao_Paulo"))));
            int inserted=db.sql("""
                insert into statement_line(org_id,account_id,external_id,settled,description,amount)
                values (?,?,?,?,?,?) on conflict do nothing
                """).params(org,batch.account(),line.externalId(),line.date(),line.description(),line.amount()).update();
            if (inserted==0) {
                boolean same=db.sql("""
                    select exists(select 1 from statement_line where org_id=? and account_id=? and external_id=?
                        and settled=? and description=? and amount=?)
                    """).params(org,batch.account(),line.externalId(),line.date(),line.description(),line.amount())
                    .query(Boolean.class).single();
                if (!same) throw new ResponseStatusException(HttpStatus.CONFLICT);
            }
            added+=inserted;
        }
        if (added>0) ledger.audit(org,user,"IMPORT "+added,batch.account());
    }

    @PostMapping("/bank/{id}")
    @Transactional
    void match(@PathVariable UUID org,@PathVariable UUID id,Principal user,@RequestBody Match match) {
        ledger.authorize(org,user,true);
        ledger.lockReconciliation(org);
        UUID movement=match.movement();
        if (match.create()) {
            admin(org,user);
            require(movement==null);
            LocalDate day=db.sql("select settled from statement_line where org_id=? and id=?")
                .params(org,id).query(LocalDate.class).optional().orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
            ledger.checkPeriod(org,day);
            movement=UUID.randomUUID();
            int created=db.sql("""
                insert into movement(id,org_id,actor,account_id,settled,description,amount)
                select ?,org_id,?,account_id,settled,description,amount from statement_line
                where org_id=? and id=? and movement_id is null
                """).params(movement,user.getName(),org,id).update();
            if (created==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
            ledger.audit(org,user,"POST",movement);
        }
        if (movement!=null) {
            boolean available=db.sql("""
                select id from active_movement where id=? and org_id=? and reversal_of is null
                """).params(movement,org).query(UUID.class).optional().isPresent();
            require(available);
            int changed=db.sql("""
                update statement_line s set movement_id=m.id from movement m
                where s.org_id=? and s.id=? and s.movement_id is null and m.id=? and m.org_id=s.org_id
                and m.settled=s.settled and ((m.account_id=s.account_id and m.amount=s.amount)
                   or (m.destination=s.account_id and -m.amount=s.amount))
                and not exists(select 1 from movement r where r.reversal_of=m.id)
                and not exists(select 1 from statement_line b where b.org_id=s.org_id and b.account_id=s.account_id and b.movement_id=m.id)
                """).params(org,id,movement).update();
            if (changed==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        } else {
            require(db.sql("update statement_line set movement_id=null where id=? and org_id=? and movement_id is not null")
                .params(id,org).update()==1);
        }
        ledger.audit(org,user,movement==null?"UNMATCH":"MATCH "+movement,id);
    }
}
