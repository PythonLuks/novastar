package br.enterprise.workspace.finance;

import java.io.IOException;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ledger/{org}")
class Corporate {
    private final Ledger ledger;
    private final JdbcClient db;

    Corporate(Ledger ledger, JdbcClient db) {
        this.ledger=ledger;
        this.db=db;
    }

    record Employee(UUID id, String name, String position, String department, BigDecimal salary,
                    BigDecimal benefits, String email, Boolean active) {}
    record Recognition(UUID id, LocalDate period, String kind, String description, BigDecimal amount, UUID source) {}
    private static final Set<String> KINDS=Set.of("revenue","deductions","cost","expense","financial","tax");

    private void admin(UUID org, Principal user) {
        if (!ledger.manager(org,user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void require(boolean condition) {
        if (!condition) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    private boolean money(BigDecimal value) {
        return value!=null && value.scale()<=2 && value.abs().compareTo(BigDecimal.TEN.pow(16))<0;
    }

    private boolean text(String value,int max) {
        return value!=null && !value.isBlank() && value.length()<=max;
    }

    private boolean access(UUID org, Principal user) {
        return db.sql("select is_admin from membership where org_id=? and email=? and active")
            .params(org,user.getName()).query(Boolean.class).optional()
            .orElseThrow(()->new ResponseStatusException(HttpStatus.FORBIDDEN));
    }

    @GetMapping("/employees")
    List<Map<String,Object>> employees(@PathVariable UUID org,Principal user) {
        boolean all=access(org,user);
        return db.sql("""
            select id,full_name,position,department,salary::text,benefits::text,email,active
            from employee where org_id=? and (? or (active and email=?)) order by full_name
            """).params(org,all,user.getName()).query().listOfRows();
    }

    @PostMapping("/employees")
    @Transactional
    void employee(@PathVariable UUID org,Principal user,@RequestBody Employee e) {
        admin(org,user);
        require(e.id()!=null && text(e.name(),120) && text(e.position(),100) && text(e.department(),100)
            && money(e.salary()) && money(e.benefits()) && e.salary().signum()>=0 && e.benefits().signum()>=0);
        String email=e.email()==null || e.email().isBlank()?null:e.email().strip().toLowerCase(Locale.ROOT);
        if (email!=null) require(db.sql("select exists(select 1 from membership where org_id=? and email=? and active)")
            .params(org,email).query(Boolean.class).single());
        try {
            db.sql("""
                insert into employee(org_id,id,full_name,position,department,salary,benefits,email,active)
                values (?,?,?,?,?,?,?,?,?) on conflict(org_id,id) do update set full_name=excluded.full_name,
                position=excluded.position,department=excluded.department,salary=excluded.salary,
                benefits=excluded.benefits,email=excluded.email,active=excluded.active
                """).params(org,e.id(),e.name().strip(),e.position().strip(),e.department().strip(),e.salary(),
                    e.benefits(),email,!Boolean.FALSE.equals(e.active())).update();
        } catch (org.springframework.dao.DuplicateKeyException conflict) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        ledger.audit(org,user,"EMPLOYEE",e.id());
    }

    private static final String SCOPE="""
        from company_document d left join employee e on e.org_id=d.org_id and e.id=d.employee_id
        where d.org_id=? and (? or (e.active and e.email=?))
        """;

    @GetMapping("/documents")
    List<Map<String,Object>> documents(@PathVariable UUID org,Principal user) {
        return db.sql("select d.id,d.title,d.category,d.expires::text,e.full_name,d.created_at::text "+
            SCOPE+" order by d.expires nulls last,d.created_at desc")
            .params(org,access(org,user),user.getName()).query().listOfRows();
    }

    @PostMapping("/documents")
    @Transactional
    void upload(@PathVariable UUID org, Principal user,@RequestParam UUID id,@RequestParam String title,
                @RequestParam String category,@RequestParam(required=false) UUID employee,
                @RequestParam(required=false) LocalDate expires,@RequestParam MultipartFile file) throws IOException {
        admin(org,user);
        require(text(title,120) && text(category,60) && file.getSize()>=8 && file.getSize()<=5242880);
        if (employee!=null) require(db.sql("select exists(select 1 from employee where org_id=? and id=? and active)")
            .params(org,employee).query(Boolean.class).single());
        byte[] bytes=file.getBytes();
        String type;
        if (Arrays.equals(Arrays.copyOf(bytes,5),new byte[]{37,80,68,70,45})) type="pdf";
        else if (Arrays.equals(Arrays.copyOf(bytes,8),new byte[]{-119,80,78,71,13,10,26,10})) type="png";
        else if (bytes[0]==-1 && bytes[1]==-40 && bytes[2]==-1) type="jpg";
        else throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        int count=db.sql("""
            insert into company_document(org_id,id,employee_id,title,category,expires,media_type,payload,actor)
            values (?,?,?,?,?,?,?,?,?) on conflict do nothing
            """).params(org,id,employee,title.strip(),category.strip(),expires,type,bytes,user.getName()).update();
        if (count!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        ledger.audit(org,user,"UPLOAD",id);
    }

    @GetMapping("/documents/{id}")
    @Transactional
    ResponseEntity<byte[]> download(@PathVariable UUID org,@PathVariable UUID id,Principal user) {
        var file=db.sql("select d.payload,d.media_type "+SCOPE+" and d.id=?")
            .params(org,access(org,user),user.getName(),id).query((rs,index)->Map.<String,Object>of("payload",rs.getBytes("payload"),"media_type",rs.getString("media_type"))).optional()
            .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
        ledger.audit(org,user,"DOWNLOAD",id);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
            .header("Content-Disposition","attachment; filename=\""+id+"."+file.get("media_type")+"\"")
            .cacheControl(CacheControl.noStore()).body((byte[])file.get("payload"));
    }

    @GetMapping("/income")
    List<Map<String,Object>> income(@PathVariable UUID org, Principal user) {
        ledger.authorize(org,user,false);
        return db.sql("""
            select a.id,a.period::text,a.kind,a.description,a.amount::text,a.source_id,a.reversal_of,
                exists(select 1 from recognition r where r.org_id=a.org_id and r.reversal_of=a.id) as reversed
            from recognition a where a.org_id=? order by a.period desc,a.description
            """).param(org).query().listOfRows();
    }

    @PostMapping("/income")
    @Transactional
    void recognize(@PathVariable UUID org, Principal user,@RequestBody Recognition item) {
        admin(org,user);
        require(item.id()!=null && item.period()!=null && item.period().getDayOfMonth()==1 &&
            item.kind()!=null && KINDS.contains(item.kind()) && text(item.description(),120));
        ledger.checkPeriod(org,item.period());
        BigDecimal amount=item.amount();
        if (item.source()!=null) {
            amount=db.sql("""
                select amount from active_movement m where org_id=? and id=? and destination is null
                and reversal_of is null and not exists(select 1 from movement r where r.reversal_of=m.id)
                """).params(org,item.source()).query(BigDecimal.class).optional()
                .orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST));
        }
        require(money(amount) && amount.signum()!=0 && (item.kind().equals("financial") ||
            (item.kind().equals("revenue")==(amount.signum()>0))));
        int count=db.sql("""
            insert into recognition(org_id,id,period,kind,description,amount,source_id,actor)
            values (?,?,?,?,?,?,?,?) on conflict do nothing
            """).params(org,item.id(),item.period(),item.kind(),item.description().strip(),amount,item.source(),user.getName()).update();
        if (count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        ledger.audit(org,user,"RECOGNIZE",item.id());
    }

    @PostMapping("/income/{id}/reverse")
    @Transactional
    void reverse(@PathVariable UUID org,@PathVariable UUID id,Principal user,@RequestBody Map<String,LocalDate> body) {
        admin(org,user);
        LocalDate period=body.get("period");
        require(period!=null && period.getDayOfMonth()==1);
        ledger.checkPeriod(org,period);
        int count=db.sql("""
            insert into recognition(org_id,id,period,kind,description,amount,reversal_of,actor)
            select org_id,gen_random_uuid(),?,kind,description,-amount,id,? from recognition
            where org_id=? and id=? and reversal_of is null and period<=? on conflict do nothing
            """).params(period,user.getName(),org,id,period).update();
        if (count!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        ledger.audit(org,user,"REVERSE_RECOGNITION",id);
    }
}
