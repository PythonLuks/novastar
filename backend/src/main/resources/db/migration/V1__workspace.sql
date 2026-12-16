create table app_user (
    email text primary key,
    password_hash text not null
);
create table organization (
    id uuid primary key,
    name text not null
);
create table membership (
    email text references app_user,
    org_id uuid references organization,
    can_write boolean not null default false,
    primary key(email, org_id)
);
create table movement (
    id uuid primary key,
    org_id uuid not null references organization,
    actor text not null references app_user,
    description varchar(120) not null,
    settled date not null,
    amount numeric(18,2) not null check(amount <> 0),
    created_at timestamptz not null default now(),
    reversal_of uuid unique,
    unique(org_id,id),
    foreign key(org_id,reversal_of) references movement(org_id,id)
);
create index ledger_order on movement(org_id,settled,created_at);
create table audit_event (
    id bigint generated always as identity primary key,
    actor text not null,
    action text not null,
    resource uuid,
    recorded_at timestamptz not null default now()
);
