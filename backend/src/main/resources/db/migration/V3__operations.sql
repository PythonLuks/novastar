alter table membership add column is_admin boolean not null default false;
update membership set is_admin=true where email='admin@local.test' and can_write;
alter table membership add constraint admin_can_write check(not is_admin or can_write);
alter table audit_event add column org_id uuid references organization;
create index audit_scope on audit_event(org_id,id desc);
create table expense_budget (
    org_id uuid references organization,
    period date not null check(extract(day from period)=1),
    amount numeric(18,2) not null check(amount>0),
    primary key(org_id,period)
);
create table statement_line (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null,
    account_id uuid not null,
    external_id varchar(200) not null,
    settled date not null,
    description varchar(120) not null,
    amount numeric(18,2) not null check(amount<>0),
    movement_id uuid,
    foreign key(org_id,account_id) references cash_account,
    foreign key(org_id,movement_id) references movement(org_id,id),
    unique(org_id,account_id,external_id),
    unique(org_id,account_id,movement_id)
);
create index bank_order on statement_line(org_id,settled desc);
create table login_limit (
    email text primary key references app_user,
    failures int not null,
    started timestamptz not null
);
