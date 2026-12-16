alter table movement add column category varchar(60), add column cost_center varchar(60);
alter table obligation add column category varchar(60), add column cost_center varchar(60);
create or replace view active_movement as
    select m.* from movement m
    where not exists(select 1 from voided_movement v where v.movement_id=m.id);
