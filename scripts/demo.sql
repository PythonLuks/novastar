-- Local fixtures only. Supply BCrypt digests via psql variables.
begin;
select gen_random_uuid() as company,gen_random_uuid() as reserve,gen_random_uuid() as petty,
       (now() at time zone 'America/Sao_Paulo')::date as today \gset
insert into app_user values ('demo@aurora.test', :'admin_hash'),('operacao@aurora.test', :'writer_hash');
insert into organization(id,name) values (:'company','Aurora Design · Demonstração');
insert into membership(email,org_id,can_write,is_admin) values
('demo@aurora.test',:'company',true,true),('operacao@aurora.test',:'company',true,false);
update cash_account set opening=28000 where org_id=:'company';
insert into cash_account values (:'company',:'reserve','Reserva de capital',15000),(:'company',:'petty','Caixa do escritório',850);
insert into movement(id,org_id,actor,description,settled,amount,account_id,category,cost_center)
select gen_random_uuid(),:'company','demo@aurora.test',item,
    least(:'today'::date,(date_trunc('month',:'today'::date)-n*interval '1 month')::date+offset_days),
    base+n*variation,:'company',category,center
from generate_series(0,5) n cross join (values
('Projeto Estúdio Maré',1,28450,-920,'Projetos','Criação'),
('Contrato Flor do Vale',3,16900,-510,'Contratos','Comercial'),
('Folha de pagamento',4,-21200,330,'Pessoal','Operações'),
('Aluguel do escritório',5,-4600,0,'Infraestrutura','Administrativo'),
('Licenças de software',7,-1890,60,'Tecnologia','Criação'),
('Mídia digital',9,-4150,240,'Marketing','Comercial'),
('Serviços contábeis',10,-1350,0,'Serviços','Administrativo'),
('Consultoria Ponto Norte',11,7850,-800,'Consultoria','Operações')
) items(item,offset_days,base,variation,category,center);
insert into movement(id,org_id,actor,description,settled,amount,account_id,category,cost_center)
select gen_random_uuid(),:'company','demo@aurora.test','Hospedagem de sites',:'today',-390,:'company','Tecnologia','Criação' from generate_series(1,2);
insert into movement(id,org_id,actor,description,settled,amount,account_id,destination)
values(gen_random_uuid(),:'company','demo@aurora.test','Reserva mensal',:'today',-3000,:'company',:'reserve');
insert into obligation(id,org_id,account_id,description,due,amount,requested_by,needs_approval,category,cost_center)
select gen_random_uuid(),:'company',:'company',item,:'today'::date+days,amount,'operacao@aurora.test',approval,category,center
from (values ('Fatura Ponto Norte',-5,6450,false,'Consultoria','Operações'),
('Serviço de impressão',-2,-780,false,'Produção','Criação'),
('Renovação de equipamentos',2,-4200,true,'Equipamentos','Criação'),
('Internet do escritório',0,-289.90,false,'Infraestrutura','Administrativo'),
('Projeto Horizonte',7,18500,false,'Projetos','Criação'),
('Equipe de fotografia',12,-2300,false,'Serviços','Operações')) v(item,days,amount,approval,category,center);
insert into expense_budget values (:'company',date_trunc('month',:'today'::date)::date,32000);
insert into statement_line(org_id,account_id,external_id,settled,description,amount,movement_id)
select org_id,account_id,id::text,settled,description,amount,case when description='Aluguel do escritório' then id end
from movement where org_id=:'company' and description in ('Aluguel do escritório','Contrato Flor do Vale')
and settled>=date_trunc('month',:'today'::date)::date;
insert into statement_line(org_id,account_id,external_id,settled,description,amount)
values(:'company',:'company','demo-fee',:'today','Tarifa bancária',-49.90);
insert into audit_event(org_id,actor,action,resource) select org_id,actor,'POST',id from movement where org_id=:'company';
commit;
