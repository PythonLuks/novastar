package br.enterprise.workspace.finance;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class Ledger {
    private final JdbcClient db;
    Ledger(JdbcClient db) { this.db = db; }

    record Entry(UUID id, String description, LocalDate settled, BigDecimal amount, UUID account, UUID destination, String category, String costCenter) {
        Entry(UUID id,String description,LocalDate settled,BigDecimal amount,UUID account,UUID destination) {
            this(id,description,settled,amount,account,destination,null,null);
        }
    }
    record Account(UUID id, String name, BigDecimal opening) {}
    record Bill(UUID id, UUID account, String description, LocalDate due, BigDecimal amount,
        String category, String costCenter, Integer occurrences, Boolean split) {
        Bill(UUID id,UUID account,String description,LocalDate due,BigDecimal amount) {
            this(id,account,description,due,amount,null,null,1,false);
        }
    }

    private String label(String value) {
        if (value==null || value.isBlank()) return null;
        require(value.length()<=60);
        return value.strip();
    }

    private void require(boolean valid) {
        if (!valid) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    private boolean validAmount(BigDecimal amount) {
        return amount != null && amount.scale() <= 2 && amount.abs().compareTo(BigDecimal.TEN.pow(16)) < 0;
    }

    void checkAccount(UUID org, UUID account) {
        require(account != null && db.sql("select exists(select 1 from cash_account where org_id=? and id=?)")
            .params(org,account).query(Boolean.class).single());
    }

    @GetMapping("/ledger/{org}/accounts")
    List<Map<String,Object>> accounts(@PathVariable UUID org, Principal user) {
        authorize(org,user,false);
        return db.sql("""
            select a.id,a.name,a.opening::text,
                (a.opening + coalesce(sum(case when m.destination=a.id then -m.amount else m.amount end),0))::text as balance
            from cash_account a left join active_movement m on m.org_id=a.org_id
                and (m.account_id=a.id or m.destination=a.id)
            where a.org_id=? group by a.org_id,a.id order by (a.id=a.org_id) desc,a.name
            """).param(org).query().listOfRows();
    }

    @PostMapping("/ledger/{org}/accounts")
    @Transactional
    void createAccount(@PathVariable UUID org, Principal user, @RequestBody Account account) {
        authorize(org,user,true);
        if (!manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        require(account.id()!=null && account.name()!=null && !account.name().isBlank()
            && account.name().length()<=70 && validAmount(account.opening()));
        int count=db.sql("insert into cash_account values (?,?,?,?) on conflict do nothing")
            .params(org,account.id(),account.name().strip(),account.opening()).update();
        if (count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        audit(org,user,"ACCOUNT",account.id());
    }

    @PostMapping("/ledger/{org}/opening")
    @Transactional
    void opening(@PathVariable UUID org, Principal user, @RequestBody Account account) {
        authorize(org,user,true);
        if (!manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        require(account.id()!=null && validAmount(account.opening()));
        int count=db.sql("update cash_account set opening=? where org_id=? and id=? and opening is null")
            .params(account.opening(),org,account.id()).update();
        if (count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        audit(org,user,"OPENING",account.id());
    }

    @GetMapping("/ledger/{org}/bills")
    List<Map<String,Object>> bills(@PathVariable UUID org, Principal user) {
        authorize(org,user,false);
        return db.sql("""
            select id,account_id,description,due::text,amount::text,payment,needs_approval,requested_by,approved_by,category,cost_center
            from obligation where org_id=? order by payment is not null,due,id
            """).param(org).query().listOfRows();
    }

    @PostMapping("/ledger/{org}/bills")
    @Transactional
    void schedule(@PathVariable UUID org, Principal user, @RequestBody Bill bill) {
        authorize(org,user,true);
        checkAccount(org,bill.account());
        require(bill.id()!=null && bill.due()!=null && bill.description()!=null
            && !bill.description().isBlank() && bill.description().length()<=120
            && validAmount(bill.amount()) && bill.amount().signum()!=0);
        int count=bill.occurrences()==null ? 1 : bill.occurrences();
        require(count>=1 && count<=60 && (count==1 || bill.description().length()<=110));
        boolean split=Boolean.TRUE.equals(bill.split());
        long total=bill.amount().movePointRight(2).longValueExact();
        require(!split || Math.abs(total)>=count);
        boolean approval=total<0 && !manager(org,user);
        for (int i=0;i<count;i++) {
            long part=split ? total/count + (i<Math.abs(total%count) ? Long.signum(total) : 0) : total;
            UUID id=i==0 ? bill.id() : UUID.randomUUID();
            String description=bill.description().strip()+(count==1 ? "" : " ("+(i+1)+"/"+count+")");
            int added=db.sql("""
                insert into obligation(id,org_id,account_id,description,due,amount,requested_by,needs_approval,category,cost_center)
                values (?,?,?,?,?,?,?,?,?,?) on conflict do nothing
                """).params(id,org,bill.account(),description,bill.due().plusMonths(i),BigDecimal.valueOf(part,2),
                    user.getName(),approval,label(bill.category()),label(bill.costCenter())).update();
            if (added==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
            audit(org,user,"SCHEDULE",id);
        }
    }

    @PostMapping("/ledger/{org}/bills/{id}/settle")
    @Transactional
    void settle(@PathVariable UUID org, @PathVariable UUID id, Principal user) {
        authorize(org,user,true);
        checkPeriod(org,LocalDate.now(ZoneId.of("America/Sao_Paulo")));
        UUID payment=UUID.randomUUID();
        boolean available=db.sql("select id from obligation where id=? and org_id=? and payment is null and (not needs_approval or approved_by is not null) for update")
            .params(id,org).query(UUID.class).optional().isPresent();
        if (!available) throw new ResponseStatusException(HttpStatus.CONFLICT);
        db.sql("""
            insert into movement(id,org_id,actor,account_id,description,amount,settled,category,cost_center)
            select ?,org_id,?,account_id,description,amount,(now() at time zone 'America/Sao_Paulo')::date,category,cost_center
            from obligation where id=? and org_id=?
            """).params(payment,user.getName(),id,org).update();
        db.sql("update obligation set payment=? where id=? and org_id=?").params(payment,id,org).update();
        audit(org,user,"SETTLE",payment);
    }

    @GetMapping("/organizations")
    List<Map<String,Object>> organizations(Principal user) {
        return db.sql("select id,name,can_write,is_admin,email,portal_only from organization join membership on id=org_id where email=? and active order by name")
            .param(user.getName()).query().listOfRows();
    }

    void authorize(UUID org, Principal user, boolean write) {
        boolean allowed = db.sql("select exists(select 1 from membership where email=? and org_id=? and active and not portal_only and (can_write or ?))")
            .params(user.getName(),org,!write).query(Boolean.class).single();
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    boolean manager(UUID org, Principal user) {
        return db.sql("select exists(select 1 from membership where org_id=? and email=? and is_admin and active)")
            .params(org,user.getName()).query(Boolean.class).single();
    }

    void lockReconciliation(UUID org) {
        db.sql("select id from organization where id=? for update").param(org).query(UUID.class).single();
    }

    void checkPeriod(UUID org, LocalDate date) {
        boolean open=db.sql("select closed_through is null or closed_through < ? from organization where id=? for share")
            .params(date,org).query(Boolean.class).single();
        if (!open) throw new ResponseStatusException(HttpStatus.LOCKED);
    }

    @PostMapping("/ledger/{org}/bills/{id}/approve")
    @Transactional
    void approve(@PathVariable UUID org,@PathVariable UUID id,Principal user) {
        if (!manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        int changed=db.sql("""
            update obligation set approved_by=? where org_id=? and id=? and requested_by<>?
            and payment is null and needs_approval and approved_by is null
            """).params(user.getName(),org,id,user.getName()).update();
        if (changed!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        audit(org,user,"APPROVE",id);
    }

    @GetMapping("/ledger/{org}")
    List<Map<String,Object>> entries(@PathVariable UUID org, Principal user) {
        authorize(org,user,false);
        return db.sql("""
            select m.id,m.description,m.settled::text,m.amount::text,m.actor,m.reversal_of,m.account_id,m.destination,m.category,m.cost_center,
                   exists(select 1 from movement r where r.reversal_of=m.id) as reversed,
                   sum(case when destination is null then m.amount else 0 end) over(order by m.settled,m.created_at,m.id)::text as balance
            from active_movement m where m.org_id=? order by settled desc,created_at desc,id desc
            """).param(org).query().listOfRows();
    }

    @PostMapping("/ledger/{org}")
    @Transactional
    void post(@PathVariable UUID org, Principal user, @RequestBody Entry entry) {
        authorize(org,user,true);
        if (entry.id()==null || entry.description()==null || entry.description().isBlank()
            || entry.description().length()>120 || entry.settled()==null
            || entry.settled().isAfter(LocalDate.now(ZoneId.of("America/Sao_Paulo")))
            || entry.amount()==null || entry.amount().scale()>2 || entry.amount().signum()==0
            || entry.amount().abs().compareTo(BigDecimal.TEN.pow(16))>=0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        checkPeriod(org,entry.settled());
        if (entry.amount().signum()<0 && !manager(org,user))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        UUID account = entry.account()==null ? org : entry.account();
        checkAccount(org,account);
        if (entry.destination()!=null) {
            checkAccount(org,entry.destination());
            require(!entry.destination().equals(account) && entry.amount().signum()<0);
        }
        int changed = db.sql("""
            insert into movement(id,org_id,actor,description,settled,amount,account_id,destination,category,cost_center)
            values (?,?,?,?,?,?,?,?,?,?) on conflict do nothing
            """).params(entry.id(),org,user.getName(),entry.description().strip(),entry.settled(),entry.amount(),account,entry.destination(),label(entry.category()),label(entry.costCenter())).update();
        if (changed==0) {
            boolean same = db.sql("""
                select exists(select 1 from movement where id=? and org_id=? and actor=?
                and description=? and settled=? and amount=? and account_id=? and destination is not distinct from ? and category is not distinct from ? and cost_center is not distinct from ? and reversal_of is null)
                """).params(entry.id(),org,user.getName(),entry.description().strip(),entry.settled(),entry.amount(),account,entry.destination(),label(entry.category()),label(entry.costCenter()))
                .query(Boolean.class).single();
            if (!same) throw new ResponseStatusException(HttpStatus.CONFLICT);
        } else audit(org,user,"POST",entry.id());
    }

    @PostMapping("/ledger/{org}/{id}/void")
    @Transactional
    void voidEntry(@PathVariable UUID org, @PathVariable UUID id, Principal user) {
        if (!manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        lockReconciliation(org);
        UUID original = db.sql("select coalesce(reversal_of,id) from active_movement where org_id=? and id=?")
            .params(org,id).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        record Target(UUID id, LocalDate settled) {}
        var targets = db.sql("""
            select id,settled from active_movement where org_id=? and (id=? or reversal_of=?)
            """).params(org,original,original).query(Target.class).list();
        for (Target target : targets) checkPeriod(org,target.settled());
        for (Target target : targets) {
            db.sql("insert into voided_movement(org_id,movement_id,actor) values (?,?,?)")
                .params(org,target.id(),user.getName()).update();
            releaseLinks(org,target.id());
            audit(org,user,"VOID",target.id());
        }
    }

    @PostMapping("/ledger/{org}/{id}/reverse")
    @Transactional
    void reverse(@PathVariable UUID org, @PathVariable UUID id, Principal user) {
        authorize(org,user,true);
        if (!manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        lockReconciliation(org);
        checkPeriod(org,LocalDate.now(ZoneId.of("America/Sao_Paulo")));
        int changed = db.sql("""
            insert into movement(id,org_id,actor,description,settled,amount,reversal_of,account_id,destination,category,cost_center)
            select gen_random_uuid(),org_id,?,left('Estorno · ' || description,120),
                (now() at time zone 'America/Sao_Paulo')::date,-amount,id,account_id,destination,category,cost_center
            from active_movement where org_id=? and id=? and reversal_of is null on conflict do nothing
            """).params(user.getName(),org,id).update();
        if (changed==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        releaseLinks(org,id);
        audit(org,user,"REVERSE",id);
    }

    private void releaseLinks(UUID org,UUID id) {
        db.sql("update obligation set payment=null,approved_by=null where org_id=? and payment=?").params(org,id).update();
        db.sql("update statement_line set movement_id=null where org_id=? and movement_id=?").params(org,id).update();
    }

    void audit(UUID org,Principal user,String action,UUID id) {
        db.sql("insert into audit_event(org_id,actor,action,resource) values (?,?,?,?)").params(org,user.getName(),action,id).update();
    }
}
