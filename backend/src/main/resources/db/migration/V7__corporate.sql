alter table membership add column portal_only boolean not null default false;
alter table membership add check(not portal_only or not can_write);
create table employee (
    org_id uuid references organization,
    id uuid not null,
    full_name varchar(120) not null,
    position varchar(100) not null,
    department varchar(100) not null,
    salary numeric(18,2) not null check(salary>=0),
    benefits numeric(18,2) not null check(benefits>=0),
    email text,
    active boolean not null default true,
    primary key(org_id,id),
    unique(org_id,email),
    foreign key(email,org_id) references membership(email,org_id)
);
create table company_document (
    org_id uuid references organization,
    id uuid not null,
    employee_id uuid,
    title varchar(120) not null,
    category varchar(60) not null,
    expires date,
    media_type text not null,
    payload bytea not null check(octet_length(payload) between 1 and 5242880),
    actor text references app_user,
    created_at timestamptz not null default now(),
    primary key(org_id,id),
    foreign key(org_id,employee_id) references employee
);
create table recognition (
    org_id uuid references organization,
    id uuid not null,
    period date not null check(extract(day from period)=1),
    kind text not null check(kind in ('revenue','deductions','cost','expense','financial','tax')),
    description varchar(120) not null,
    amount numeric(18,2) not null check(amount<>0),
    source_id uuid,
    reversal_of uuid,
    actor text references app_user,
    primary key(org_id,id),
    unique(org_id,reversal_of),
    foreign key(org_id,reversal_of) references recognition
);
create unique index recognized_once on recognition(org_id,source_id) where source_id is not null;
create index recognition_period on recognition(org_id,period);
