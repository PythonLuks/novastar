# Financial intelligence MVP · discovery and delivery plan

## Product and operating assumptions

The first customer is a Brazilian organization with 50–500 employees. A finance operator records movements, reconciles a statement and investigates exceptions. A manager sees which movements explain the cash balance and can trace a claimed saving to supporting records. Validate the workflow with a pilot finance lead before extending it across departments. The technical name is enterprise-saas.

The Windows workspace began empty, outside a Git repository. The shell resolved Node 24.21.0, npm 11.19.0, Git 2.55.0 and Python 3.14.7. Java, javac, Maven, Docker, psql and GitHub CLI were absent from PATH. The brief specifies 16 GB memory and zero additional initial spend. Stage services on demand. Confirm an approved container runtime and Java 21 distribution before builds.

## Proposed architecture and boundaries

```mermaid
flowchart LR
  U[Finance operator] --> UI[React application]
  UI -->|Same-origin HTTPS| API[Spring Security and REST API]
  API --> IAM[Identity and organizational scope]
  API --> FIN[Finance]
  FIN -->|Atomic transaction| DB[(Dedicated PostgreSQL)]
  IAM --> DB
  FIN -->|Committed events| INT[Intelligence and reporting]
  INT --> DB
  API --> DOC[Authorized document access]
  DOC --> FS[Private installation storage]
```

Deploy one Java 21 Spring Boot modular monolith per customer. Validate module boundaries with Spring Modulith. Identity owns principals, credentials and sessions. Organization owns legal entities, branches, departments and cost centers. Finance owns obligations, settlements, accounts and postings. Documents owns metadata and file access. Intelligence consumes committed facts and records evidence and validation. Audit records actor, scope and operation. A future control plane tracks installation versions and entitlements using separate credentials. Expose explicit service contracts across modules. Introduce a durable outbox when a committed operation must trigger retriable external work. [Spring Modulith](https://spring.io/projects/spring-modulith/)

## Domain and initial relational model

| Relations | Ownership and constraints |
| --- | --- |
| organization, legal_entity, branch | A legal entity belongs to an organization. Each branch belongs to one legal entity. Validate CNPJ handling against the pilot's registry. |
| department, cost_center | Scope each record to its organization. Confirm how managers allocate one cost across centers. |
| app_user, membership, role_grant | Membership links a principal to an organization. A scoped grant identifies the permitted role and operational perimeter. Employee records have a separate lifecycle. |
| financial_account, movement, posting | Each posting references an account and a movement within the same organization through composite foreign keys. Index organization, account and settlement date. |
| obligation, settlement | Separate due date, competence date and settlement date. Allocate partial settlements explicitly. |
| import_batch, import_row, audit_event | Preserve source identity and row outcome. Enforce unique import identity within scope. Record financial mutation and its audit evidence in one transaction. |
| opportunity, validation | Link an estimate to source transactions, baseline and period. Record the reviewer, evidence and realized amount separately. |

Store BRL amounts as exact NUMERIC and use BigDecimal in Java and decimal strings in JSON. Propose two decimal places for posted BRL amounts. Confirm intermediate precision, rounding and installment remainder rules with the finance lead. Post both legs of a transfer atomically. Exclude internal legs from consolidated external cash flow and retain them in individual account statements. Reversals link to the original movement. Reject changes to closed periods. Lock affected accounts in deterministic order and enforce a unique scoped idempotency key with payload comparison. [PostgreSQL numeric types](https://www.postgresql.org/docs/current/datatype-numeric.html)

## Security and isolation

Use a dedicated database, file store and secrets per installation. Within one installation derive accessible organizations and branches from authenticated membership. Verify operation, resource and scope on every query and mutation, including exports, jobs and future AI tools. Require separation between requester and approver where policy applies. Start with server-side sessions, adaptive password hashing, session rotation, HttpOnly/Secure cookies over HTTPS, CSRF tokens, login throttling and single-use expiring recovery tokens.

| Initial threat | Control and verification |
| --- | --- |
| Cross-company disclosure | Scope queries and file downloads. Exercise list, detail and export with two organizations and disjoint grants. |
| Duplicate payment or import | Database uniqueness and atomic writes. Submit concurrent retries and verify a single financial effect. |
| Account takeover | Throttle attempts and revoke sessions on recovery. Test token replay and session expiry. |
| Malicious attachment | Restrict type and size, quarantine before release and recheck permission at download. Test rejected and unauthorized files. |
| Sensitive data in logs or model prompts | Redact operational logs. Keep AI disabled until provider, allowed fields, retention and cost are approved. |

## First screen and visual system

Proposed first financial screen: the account statement. The operator's question is “Which entries explain this balance?” Put organization, account and period above one ledger. Show opening balance, movements and closing balance in reading order. Distinguish an unknown opening balance from a known zero. Open a movement to show source, posting date and audit history.

| Surface | Proposed visible pt-BR copy or treatment |
| --- | --- |
| Heading and filters | “Extrato da conta”, “Conta”, “Período”. Offer the action “Registrar movimentação” only when supported and authorized. |
| Ledger | “Data”, “Descrição”, “Entrada”, “Saída”, “Saldo”. Right-align tabular currency and keep the amount on one line. |
| Empty period | “Nenhuma movimentação neste período.” Offer “Alterar período”. Preserve a known opening balance. |
| Failed request | “Não foi possível carregar o extrato.” Offer “Tentar novamente”. Keep the active filters. |
| Narrow screen | Show date, description and signed value first. Expose remaining fields in the accessible row detail. |

Use the ledger as the main visual element. Keep headings descriptive and place evidence next to the value it explains. Use Source Sans 3 with a system fallback, 16 px body, 14 px table text, and a 4/8/12/16/24/32 px spacing scale. Proposed light tokens: paper #FAFAF7, ink #182820, action #17543D. Dark tokens: surface #151C19, text #EDF4EE, action #8CDFB3. Indicate status with a label or sign alongside color. Future charts must expose source, unit, period, formula and an accessible table. Validate contrast, keyboard focus, zoom and mobile reading order against rendered screens in both themes. Brand exploration is deferred under section 6 of the brief.

Use React, TypeScript and Vite with Tailwind tokens, accessible Radix primitives, TanStack Query for scoped server state and TanStack Table for the ledger. Invalidate cached financial data on organization change and logout. Introduce React Hook Form and Zod with the first input workflow and ECharts with the first sourced series.

## Delivery order, acceptance and evidence

| Priority | Increment | Acceptance evidence |
| --- | --- | --- |
| P0 · Technical foundation | Verify Java 21, Maven Wrapper, container runtime and PostgreSQL compatibility. Initialize Git locally, then backend, frontend, Flyway and Compose. | Clean checkout starts locally using documented commands. Migration succeeds on a fresh database. CI runs build, module verification and PostgreSQL integration tests. |
| P0 · First protected workflow | Session login, organization selection, grants, audit and a responsive internal shell. | Authorized user sees only assigned organizations. Anonymous and out-of-scope calls are denied. Keyboard login, expired session and both themes pass Playwright checks. |
| P1 · Financial core | Accounts, opening balances, receipts, expenses, payables, receivables, transfers and cash statements. | JUnit fixtures reconcile opening plus signed movements to closing. Concurrent transfers, reversal and closed-period tests use real PostgreSQL through Testcontainers. |
| P1 · Corporate finance | CSV/OFX preview, reconciliation, chart of accounts, installment and recurring schedules, expense approvals, budgets, closing, management income statement and reports. | A repeated file has one effect. Ambiguous matches require review. Trial reports reconcile to source postings under agreed competence rules. |
| P2 · Operations | Restricted employee costs, employee portal essentials, financial documents, reminders and scheduled reports. | Access tests protect payroll evidence. A retried scheduled job emits one intended effect and records completion. |
| P2 · Intelligence | Duplicate candidates, deviations, projections, action plans, verified savings, dashboard and permission-aware AI. | Each finding links to evidence. A reviewer can reject it. Estimated and validated totals reconcile separately. AI cites authorized data and stays within a configured budget. |
| Pilot gate | Dedicated installation, monitoring, backups, restore drills, upgrade and rollback. | Restore a backup to a separate environment and reconcile agreed records. Record measured recovery time and data loss against customer targets. |

Phase 1 ends with the verified local foundation and a minimal protected route, before financial posting. Pin compatible stable versions using official documentation during implementation. Introduce OpenAPI for API contracts, Vitest for component behavior, Playwright for user journeys and GitHub Actions after authorized repository setup. Store configuration examples without secrets. Keep PostgreSQL off the public network. Determine encrypted backup destination, retention and restore owners before a pilot.

## Decisions, risks and open questions

- Proposed decisions for review: dedicated installations, modular monolith, exact BRL postings, session-based same-origin UI, and an account statement as the first financial workflow.
- Technical risks include container memory pressure, inconsistent bank files and scope leakage in reports. Measure local resource use, obtain anonymized pilot files with permission and test all read paths with disjoint scopes.
- Commercial risks include dedicated hosting and support costs, long onboarding and unproven savings attribution. Cost one pilot installation, time a representative reconciliation and agree on a savings baseline before quoting ROI.
- Confirm with the pilot owner: first operator and bank format, organization/branch hierarchy, approval thresholds, opening-balance source, rounding and closing policy, recovery targets and data retention. These decisions gate their respective increments.
- Future roadmap: pilot operations precede CRM, procurement, inventory, ATS, learning and advanced integrations. Public acquisition and definitive branding require separate approval.

The owner approved implementation. The first local increment includes session authentication, organization-scoped ledger access, signed entries, reversals and CSV export. See the [setup and verification record](../README.md) for evidence and remaining work. The register shows net movements until opening balances and account-level posting are available.

## Interface review · 2026-12-15

The local redesign uses a shared landscape on sign-in and the net result panel. Organization selection now lives in the header. Month selection scopes the summary and records together. Search filters rows and CSV. The desktop type column collapses on narrow screens where the signed value and row details remain accessible.

Verified the production frontend build, keyboard login, theme switching, month filtering, search, entry creation and reversal in Playwright. Checked the ledger at 320, 390, 768, 1024 and 1440 CSS pixels without document overflow. Financial test records used the browser_test schema.

## Cash accounts and due dates

The default theme is black. Both themes use grayscale photography and honor reduced motion. The register now supports account selection and includes source and destination fields in CSV exports. Migration V2 assigns existing entries to the primary account. Its opening amount stays unknown until a writer supplies it once. Other accounts require an opening amount on creation.

A transfer is one atomic movement with a source and destination. The source takes its signed amount and the destination takes its inverse. Organization totals exclude internal movements. Reversal compensates both balances. Obligations remain outside realized totals until full settlement on the current São Paulo date. The settlement operation locks the obligation and creates a linked movement in one transaction. Reversal reopens it.

The projection starts at the sum of current balances and adds signed open obligations through the selected date, including overdue items. The initial horizon is 30 days. Unknown balances suppress the forecast. This assumes full collection and payment. Partial settlements, rescheduling, automatic bank feeds and reconciliation are pending.

The local V2 migration, two Maven tests, TypeScript production build and both Playwright scenarios passed. Browser checks included creation, transfer, payment, forecast stability through settlement, reversal and reopening in the browser_test schema. Checked the ledger for horizontal overflow from 320 to 1440 pixels.

## Enterprise controls increment

See [operations](operations.md) for the delivered workflows, API additions, restore drill and open release gates. V3 adds statement reconciliation, budgets, scoped audit and administrative grants. V4 adds active memberships, approval state and period closing. The chosen pilot policy requires administrator review for expenses requested by operators. Customer approval thresholds remain an open requirement.
