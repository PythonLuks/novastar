package br.enterprise.workspace.finance;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest
@Transactional
class LedgerTests {
    @Autowired Ledger ledger;
    @Autowired JdbcClient db;

    @Test
    void scopeRetriesAndReversal() {
        UUID org = UUID.randomUUID();
        Principal actor = () -> "fixture@local.test";
        db.sql("insert into app_user values (?, 'disabled')").param(actor.getName()).update();
        db.sql("insert into organization values (?, 'Test')").param(org).update();
        db.sql("insert into membership(email,org_id,can_write,is_admin) values (?,?,true,true)").params(actor.getName(),org).update();
        var entry = new Ledger.Entry(UUID.randomUUID(),"Test",LocalDate.of(2025,1,1),new BigDecimal("12.34"),null,null);
        assertThrows(ResponseStatusException.class, () -> ledger.entries(UUID.randomUUID(),actor));
        ledger.post(org,actor,entry);
        ledger.post(org,actor,entry);
        assertEquals(1,ledger.entries(org,actor).size());
        assertEquals("12.34",ledger.entries(org,actor).getFirst().get("balance"));
        ledger.reverse(org,entry.id(),actor);
        assertEquals("0.00",ledger.entries(org,actor).getFirst().get("balance"));
        assertThrows(ResponseStatusException.class, () -> ledger.reverse(org,entry.id(),actor));
    }
}

