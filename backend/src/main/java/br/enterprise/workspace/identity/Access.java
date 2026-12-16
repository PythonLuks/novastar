package br.enterprise.workspace.identity;

import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

@Configuration
@RestController
class Access {
    private final JdbcClient connection;

    Access(JdbcClient connection) {
        this.connection=connection;
    }

    @Bean
    BCryptPasswordEncoder encoder() { return new BCryptPasswordEncoder(12); }

    @Bean
    @Profile("!production")
    ApplicationRunner bootstrap(JdbcClient db, TransactionTemplate transaction, BCryptPasswordEncoder encoder,
            @Value("${LOCAL_PASSWORD:}") String password) {
        return args -> {
            if (password.isBlank()) return;
            transaction.executeWithoutResult(status -> {
                String email = "admin@local.test";
                int created = db.sql("insert into app_user values (?,?) on conflict do nothing")
                    .params(email, encoder.encode(password)).update();
                if (created == 1) {
                    UUID id = UUID.randomUUID();
                    db.sql("insert into organization values (?,?)").params(id, "Organização local").update();
                    db.sql("insert into membership(email,org_id,can_write,is_admin) values (?,?,true,true)").params(email,id).update();
                }
            });
        };
    }

    @Bean
    UserDetailsService users(JdbcClient db) {
        return email -> db.sql("select * from app_user u where email=? and not exists(select 1 from login_limit l where l.email=u.email and failures>=8 and started>now()-interval '10 minutes')").param(email)
            .query((row,index) -> User.withUsername(row.getString("email"))
                .password(row.getString("password_hash")).roles("MEMBER").build())
            .optional().orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
    }

    @GetMapping("/ready")
    String ready() {
        connection.sql("select 1 from recognition, company_document, employee limit 0").query().listOfRows();
        return "OK";
    }

    @GetMapping("/api/csrf")
    CsrfToken token(CsrfToken token) { return token; }

    @Bean
    SecurityFilterChain security(HttpSecurity http, JdbcClient db) throws Exception {
        return http.authorizeHttpRequests(auth -> auth
                .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                .requestMatchers("/","/index.html","/assets/**","/api/csrf","/api/login","/ready").permitAll()
                .requestMatchers("/api/organizations","/api/ledger/**").authenticated()
                .anyRequest().denyAll())
            .headers(headers -> headers.contentSecurityPolicy(csp -> csp.policyDirectives(
                "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")))
            .requestCache(cache -> cache.disable())
            .exceptionHandling(errors -> errors.authenticationEntryPoint((req,res,error) -> res.setStatus(401)))
            .formLogin(form -> form.loginProcessingUrl("/api/login")
                .successHandler((req,res,user) -> {
                    db.sql("delete from login_limit where email=?").param(user.getName()).update();
                    db.sql("insert into audit_event(actor,action) values (?,'LOGIN')").param(user.getName()).update();
                    res.setStatus(204);
                }).failureHandler((req,res,error) -> {
                    String email=req.getParameter("username");
                    if (email!=null && email.length()<=254) {
                        db.sql("""
                            insert into login_limit select email,1,now() from app_user where email=?
                            on conflict(email) do update set
                            failures=case when login_limit.started < now()-interval '10 minutes'
                                then 1 else least(login_limit.failures+1,8) end,
                            started=case when login_limit.started < now()-interval '10 minutes'
                                then now() else login_limit.started end
                            """).param(email.strip()).update();
                    }
                    res.setStatus(401);
                }))
            .logout(logout -> logout.logoutUrl("/api/logout").logoutSuccessHandler((req,res,user) -> res.setStatus(204)))
            .build();
    }
}
