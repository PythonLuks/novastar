# Operating the financial pilot

## Supported workflows

Each browser session uses a server-side identity. Active membership gates each organization. Readers can view and export financial data. Operators can record receipts, schedule obligations, settle approved expenses, upload statements and match existing entries. An administrator must approve an operator's payment request before settlement. Reversing that payment resets its approval. Administrators can also post expenses directly, manage accounts, create users, change access, review the latest 100 scoped actions and close prior periods. Disabling membership preserves its history. An administrator cannot change their own grant.

GET and POST resources under /api/ledger/{org} include accounts, bills, bank, budgets, closing and members. GET audit is administrator-only. POST bills/{id}/approve records the second actor. POST bank/{id} takes create=true for an explicit posting, create=false and a movement UUID for a match, or create=false alone to unlink. Unlinking retains the actual cash entry.

Statements accept a single BRL OFX bank transaction list with FITID or a UTF-8 semicolon CSV with columns id, data, descricao and valor in that order. Use ISO dates, signed amounts and stable bank references. The preview caps files at 2 MB and 1,000 entries. A conflicting identifier rolls back the entire batch. Review matches by account, date and signed amount. Verify each target bank's actual files in a pilot. File import does not initiate bank transactions.

Reports use settlement month. Reversals offset their original category in the reversal month. Consolidation excludes internal transfers. The expense budget is organization-wide and monthly. Duplicate candidates share account, normalized description, date and amount. They require review. Closing through a prior month blocks backdated cash entries and budget changes. The UI provides no reopen action. Confirm closing policy before use.

## Database operations

This machine uses PostgreSQL 19 on loopback. The local .env holds the bootstrap, migration and runtime credentials. With RUNTIME_PASSWORD configured, local.ps1 connects as enterprise_runtime and disables automatic migrations. Apply new Flyway migrations separately using a maintenance connection before restarting the restricted application. For an independent setup provision the login role with a unique secret, migrate and bootstrap with a maintenance identity, then apply scripts/runtime-grants.sql as the database owner and start the runtime with its limited credentials. Recheck grants after each migration. Never deploy the development launcher, browser fixtures or bootstrap account to a customer.

Run scripts/verify-restore.ps1 -Schema public during a quiet period. The script uses the PostgreSQL 19 client tools under LocalAppData/enterprise-saas-tools/client/pgsql/bin. It writes a custom dump under LocalAppData/enterprise-saas-tools/backups, creates a random temporary database, restores the archive, compares counts and row digests for every table and drops only the temporary database it created. Concurrent writes can invalidate the comparison. Protect these local archives as sensitive data. The drill excludes external files, role definitions, vault secrets and infrastructure. A client needs separate encrypted storage, retention rules and recovery targets.

## Release evidence and open gates

Local verification on 2026-12-15 covered the production frontend build, four Java tests, three browser scenarios, print visibility of six trend rows and viewport widths of 320, 390 and 1280 pixels. The restored public schema matched all eleven source tables. The browser suite used the restricted application and test roles. Flyway warned that the local PostgreSQL version was newer than its verified range.

Before a live pilot, validate the customer's legal entities, role matrix, payment thresholds, bank samples, transaction volumes and accounting conventions. Confirm data retention, privacy responsibilities, support ownership, incident response and restoration objectives. Test the customer deployment with TLS, secret rotation, password recovery, MFA, monitoring, load, rollback and off-site recovery. Outstanding product work includes departmental budgets, chart of accounts, accrual reporting, installments, recurring schedules, employee and document workflows, validated savings and governed AI. The currently delivered report is cash-based.

## Correcting accidental entries

An active organization administrator can use the trash action or entry details. POST /api/ledger/{org}/{id}/void locks reconciliation for the organization, validates each affected period and records a void marker with the actor and time. Both legs of a reversal pair leave active results together. Linked obligations reopen and statement lines return to pending. The audit trail retains the source records. Use reversal for a correction recorded today against a closed period. Migration V5 and the updated runtime grants are required.

## Local demonstration and classification

The Aurora Design demonstration uses a distinct organization and two identities within the local database. The local-only credentials are in .local/demo.txt, excluded from Git. scripts/demo.sql creates fictional examples in a single transaction with caller-supplied bcrypt digests. It is intentionally outside Flyway. Never ship these fixtures to a customer. Demo changes persist.

V6 adds optional category and cost center labels to entries and obligations. Settlement and reversal preserve these labels. The overview uses the São Paulo calendar month, excludes internal transfers and offsets reversals against the original flow. A missing opening amount suppresses consolidated balance. The due list filter does not change forecast scope.

Scheduling creates up to 60 monthly obligations atomically, anchored to the initial day with end-of-month adjustment. A recurring amount repeats in full. Installment mode distributes exact cents starting with the first installments. These are finite schedules. There is no automatic bank payment.

Seven backend tests and three browser scenarios passed. Verified both local demo sessions, approval and overdue filters, 375px layout, 51 postings and consolidated balance against PostgreSQL. The demo does not validate customer-specific banking formats, operating capacity or production readiness.
