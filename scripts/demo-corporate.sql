begin;
select org_id as org from membership where email='demo@aurora.test' and is_admin \gset
insert into app_user values ('portal@aurora.test',:'portal_hash');
insert into membership(email,org_id,portal_only) values('portal@aurora.test',:'org',true);
insert into employee(org_id,id,full_name,position,department,salary,benefits,email)
values (:'org',gen_random_uuid(),'Marina Duarte','Designer','Criação',6200,870,'portal@aurora.test'),
(:'org',gen_random_uuid(),'Hugo Vidal','Coordenador','Operações',8500,990,null),
(:'org',gen_random_uuid(),'Lia Moura','Analista','Comercial',6500,780,null);
insert into company_document(org_id,id,employee_id,title,category,expires,media_type,payload,actor)
select org_id,gen_random_uuid(),id,'Guia de integração · exemplo','Integração',current_date+18,'pdf',decode(:'demo_pdf','base64'),'demo@aurora.test'
from employee where org_id=:'org' and email='portal@aurora.test';
insert into recognition(org_id,id,period,kind,description,amount,source_id,actor)
select org_id,gen_random_uuid(),date_trunc('month',settled)::date,
case when amount>0 then 'revenue' when category='Pessoal' then 'cost' else 'expense' end,
description,amount,id,'demo@aurora.test' from active_movement m
where org_id=:'org' and destination is null and reversal_of is null and
not exists (select 1 from movement r where r.reversal_of=m.id);
commit;
