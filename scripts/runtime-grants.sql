grant usage on schema public to enterprise_runtime;
grant select on organization, app_user, membership, cash_account, movement,
  obligation, statement_line, expense_budget, audit_event, login_limit to enterprise_runtime;
grant insert on app_user, membership, cash_account, movement, obligation,
  statement_line, expense_budget, audit_event, login_limit to enterprise_runtime;
grant update(closed_through) on organization to enterprise_runtime;
grant update(can_write, is_admin, active) on membership to enterprise_runtime;
grant update(opening) on cash_account to enterprise_runtime;
grant update(payment, approved_by) on obligation to enterprise_runtime;
grant update(movement_id) on statement_line to enterprise_runtime;
grant update(amount) on expense_budget to enterprise_runtime;
grant update, delete on login_limit to enterprise_runtime;
grant usage on sequence audit_event_id_seq to enterprise_runtime;

grant select on active_movement, voided_movement to enterprise_runtime;
grant insert on voided_movement to enterprise_runtime;

grant select,insert on employee,company_document,recognition to enterprise_runtime;
grant update(active,position,department,salary,benefits,full_name,email) on employee to enterprise_runtime;
grant update(portal_only) on membership to enterprise_runtime;
