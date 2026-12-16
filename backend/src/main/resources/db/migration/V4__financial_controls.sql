alter table organization add column closed_through date;
alter table obligation add column requested_by text references app_user,
    add column approved_by text references app_user,
    add column needs_approval boolean not null default false,
    add check(approved_by is null or approved_by<>requested_by);
alter table membership add column active boolean not null default true;
