package br.enterprise.workspace.finance;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class ControlTests {
    @Autowired Ledger ledger;
    @Autowired Operations operations;
    @Autowired JdbcClient db;
    private final UUID org=UUID.randomUUID();
    private final Principal manager=()->"control-admin@example.test";
    private final Principal writer=()->"control-writer@example.test";
    private final Principal reader=()->"control-reader@example.test";
    private final LocalDate day=LocalDate.of(2024,8,4);

    @BeforeEach
    void setup() {
        db.sql("insert into organization(id,name) values (?, 'Fixture')").param(org).update();
        for (Principal user:List.of(manager,writer,reader)) {
            db.sql("insert into app_user values (?,'disabled')").param(user.getName()).update();
            db.sql("insert into membership(email,org_id,can_write,is_admin) values (?,?,?,?)")
                .params(user.getName(),org,user!=reader,user==manager).update();
        }
    }

    @Test
    void permissionsAndApproval() {
        var bill=new Ledger.Bill(UUID.randomUUID(),org,"Freight",day,new BigDecimal("-19.99"));
        assertThrows(ResponseStatusException.class,()->ledger.schedule(org,reader,bill));
        assertThrows(ResponseStatusException.class,()->operations.members(org,writer));
        assertThrows(ResponseStatusException.class,()->operations.audit(UUID.randomUUID(),manager));
        ledger.schedule(org,writer,bill);
        assertThrows(ResponseStatusException.class,()->ledger.settle(org,bill.id(),writer));
        assertThrows(ResponseStatusException.class,()->ledger.approve(org,bill.id(),writer));
        ledger.approve(org,bill.id(),manager);
        ledger.settle(org,bill.id(),writer);
        assertThrows(ResponseStatusException.class,()->ledger.settle(org,bill.id(),writer));
        UUID payment=(UUID)ledger.entries(org,manager).getFirst().get("id");
        ledger.reverse(org,payment,manager);
        assertThrows(ResponseStatusException.class,()->ledger.settle(org,bill.id(),writer));
        operations.member(org,manager,new Operations.Member(reader.getName(),"remove",null));
        assertThrows(ResponseStatusException.class,()->ledger.entries(org,reader));
    }

    @Test
    void voidingRequiresAnAdministratorAndOpenPeriod() {
        var entry=new Ledger.Entry(UUID.randomUUID(),"Cash",day,BigDecimal.TEN,org,null);
        ledger.post(org,manager,entry);
        assertThrows(ResponseStatusException.class,()->ledger.voidEntry(org,entry.id(),writer));
        operations.close(org,manager,new Operations.Closing(day.withDayOfMonth(31)));
        assertThrows(ResponseStatusException.class,()->ledger.voidEntry(org,entry.id(),manager));
        assertEquals(1,ledger.entries(org,manager).size());
    }

    @Test
    void voidingPaymentRestoresBalanceAndReopensBill() {
        ledger.opening(org,manager,new Ledger.Account(org,null,BigDecimal.ZERO));
        var bill=new Ledger.Bill(UUID.randomUUID(),org,"Cash",day,BigDecimal.TEN);
        ledger.schedule(org,manager,bill);
        ledger.settle(org,bill.id(),manager);
        UUID id=(UUID)ledger.entries(org,manager).getFirst().get("id");
        ledger.voidEntry(org,id,manager);
        assertTrue(ledger.entries(org,manager).isEmpty());
        assertEquals("0.00",ledger.accounts(org,manager).getFirst().get("balance"));
        assertNull(ledger.bills(org,manager).getFirst().get("payment"));
        assertThrows(ResponseStatusException.class,()->ledger.reverse(org,id,manager));
    }

    @Test
    void installmentsKeepCentsAndAnchorDay() {
        var bill=new Ledger.Bill(UUID.randomUUID(),org,"Annual plan",LocalDate.of(2024,1,31),
            new BigDecimal("-100.00"),"Service","Operations",3,true);
        ledger.schedule(org,manager,bill);
        var rows=ledger.bills(org,manager);
        assertEquals(3,rows.size());
        assertEquals("-33.34",rows.getFirst().get("amount"));
        assertEquals("-33.33",rows.getLast().get("amount"));
        assertEquals("2024-02-29",rows.get(1).get("due"));
        assertEquals("2024-03-31",rows.getLast().get("due"));
        ledger.settle(org,bill.id(),manager);
        assertEquals("Operations",ledger.entries(org,manager).getFirst().get("cost_center"));
    }

    @Test
    void closeBlocksAllBackdatedPostingPaths() {
        var line=new Operations.Line("ref",day,"Bank",BigDecimal.TEN);
        operations.upload(org,manager,new Operations.Batch(org,List.of(line)));
        UUID id=(UUID)operations.bank(org,manager).getFirst().get("id");
        operations.close(org,manager,new Operations.Closing(day.withDayOfMonth(31)));
        assertThrows(ResponseStatusException.class,()->operations.match(org,id,manager,new Operations.Match(null,true)));
        assertThrows(ResponseStatusException.class,()->operations.budget(org,manager,
            new Operations.Budget(day.withDayOfMonth(1),BigDecimal.TEN)));
        assertThrows(ResponseStatusException.class,()->ledger.post(org,manager,
            new Ledger.Entry(UUID.randomUUID(),"Cash",day,BigDecimal.ONE,org,null)));
        assertTrue(ledger.entries(org,manager).isEmpty());
    }
}

