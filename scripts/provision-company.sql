-- Run as the database owner only on a freshly migrated, dedicated database.
-- Supply company_name, admin_email and admin_hash from a secure psql session.
\set ON_ERROR_STOP on
begin;
lock table organization in exclusive mode;
do $$
begin
    if exists(select 1 from organization) or exists(select 1 from app_user) then
        raise exception 'Provisioning requires an empty installation';
    end if;
end $$;
create temporary table initial_admin (
    email text check(email like '%@%.%'),
    password_hash text check(length(password_hash)=60 and left(password_hash,7) in ('$2a$12$','$2b$12$','$2y$12$')),
    company text check(length(trim(company)) between 1 and 120)
) on commit drop;
insert into initial_admin values (lower(trim(:'admin_email')), :'admin_hash', :'company_name');
insert into app_user select email,password_hash from initial_admin;
insert into organization(id,name) select gen_random_uuid(),company from initial_admin returning id as company_id \gset
insert into membership(email,org_id,is_admin,can_write) select email,:'company_id',true,true from initial_admin;
insert into audit_event(actor,action,resource,org_id) select email,'PROVISION',:'company_id',:'company_id' from initial_admin;
commit;
