create table cash_account (
    org_id uuid references organization,
    id uuid not null,
    name varchar(70) not null,
    opening numeric(18,2),
    primary key(org_id,id)
);
create unique index account_names on cash_account(org_id,lower(name));
insert into cash_account(org_id,id,name) select id,id,'Caixa principal' from organization;
create function setup_cash_account() returns trigger language plpgsql as $$
begin
    insert into cash_account(org_id,id,name) values(new.id,new.id,'Caixa principal');
    return new;
end $$;
create trigger organization_cash after insert on organization for each row execute function setup_cash_account();

alter table movement add column account_id uuid, add column destination uuid;
update movement set account_id=org_id;
alter table movement alter column account_id set not null,
    add foreign key(org_id,account_id) references cash_account,
    add foreign key(org_id,destination) references cash_account,
    add check(destination is null or destination<>account_id);

create table obligation (
    id uuid primary key,
    org_id uuid not null,
    account_id uuid not null,
    description varchar(120) not null,
    due date not null,
    amount numeric(18,2) not null check(amount<>0),
    payment uuid,
    foreign key(org_id,account_id) references cash_account,
    foreign key(org_id,payment) references movement(org_id,id)
);
create index due_dates on obligation(org_id,due);
