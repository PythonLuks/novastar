# enterprise-saas

Local financial workspace for Brazilian organizations. See the [engineering plan](docs/discovery.md) for the roadmap and scope.

## Local development on this Windows machine

Run `.\local.ps1` in PowerShell from the repository root. This uses the portable Java 21 and PostgreSQL binaries in the user's LocalAppData enterprise-saas-tools folder. The script starts PostgreSQL on loopback port 55432 and runs Spring Boot on port 8080 through the Maven wrapper. The first run generates a local .env file. The existing workspace now uses a restricted runtime role. See [operations](docs/operations.md) before applying migrations. Keep it private. Changing that file alone will not rotate credentials already stored in PostgreSQL.

In a second terminal run `cd frontend`, `npm ci` on first setup and `npm run dev`. Open http://127.0.0.1:5173 and sign in with admin@local.test and LOCAL_PASSWORD from .env. Data persists in the tools directory. Stop each foreground server with Ctrl+C. Stop PostgreSQL using pg_ctl from the same native bin directory referenced by local.ps1 with the data directory passed via -D.

For an independent environment use Java 21, Node 24 and Docker Compose. Supply unique DB_PASSWORD and LOCAL_PASSWORD values in the process environment, run `docker compose up -d db`, then run the Maven wrapper with `spring-boot:run` from backend. Set SECURE_COOKIE=false only for loopback HTTP. The Compose database and portable database share a port and must run separately.

## API and verification

GET /api/csrf supplies the header name and token for mutations. POST /api/login takes form fields username and password. Refresh the token after login. GET /api/organizations returns memberships. GET /api/ledger/{org} lists signed movements. POST to the same resource with id (UUID), description, settled (ISO date) and amount (signed decimal string). Reuse the UUID for retries. POST /api/ledger/{org}/{id}/reverse creates one compensating entry. POST /api/logout invalidates the session.

Run the Maven wrapper with `test` against a dedicated development database with DB_PASSWORD exported. Run `npm run build` and `npm test` in frontend. To include the mutation test, start another backend with SERVER_PORT=18080, SPRING_FLYWAY_SCHEMAS=browser_test and SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:55432/postgres?currentSchema=browser_test. Set LEDGER_TEST=1 in the test process. This test writes records in that schema.

Verified locally on 2026-12-15 with seven passing Maven tests and three passing Playwright tests, including keyboard login, narrow viewport, logout, tenant rejection, retries and reversal. The TypeScript and Vite build passed. Flyway applied the migration on PostgreSQL 19 with a compatibility warning about versions above 18. Compose targets 18 and remains untested.

## Scope

Local development only. This increment uses organization-scoped accounts, a bootstrap account and membership write grants. The displayed net amount is the signed sum for the selected month or all recorded dates. Text search filters the table and CSV only. Partial settlement, account recovery, company-specific approval policies, automated off-host backups and production deployment remain open. Keep real customer data out of this development environment.


