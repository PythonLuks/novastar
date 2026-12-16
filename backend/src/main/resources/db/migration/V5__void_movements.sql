create table voided_movement (
    org_id uuid not null,
    movement_id uuid primary key,
    actor text not null references app_user,
    voided_at timestamptz not null default now(),
    foreign key(org_id,movement_id) references movement(org_id,id)
);
create view active_movement as
    select m.* from movement m
    where not exists(select 1 from voided_movement v where v.movement_id=m.id);
