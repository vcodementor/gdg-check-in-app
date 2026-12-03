-- Complete GDG Check-in Supabase setup
-- Run this entire file once in the Supabase SQL Editor.

create extension if not exists pg_trgm;

create table if not exists public.desks (
  desk_id serial primary key,
  name text not null unique,
  rule_type text not null default 'last_name',
  rule_config jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.desks(name, rule_type, rule_config)
values
  ('Desk A','last_name','{"from":"A","to":"H"}'::jsonb),
  ('Desk B','last_name','{"from":"I","to":"P"}'::jsonb),
  ('Desk C','last_name','{"from":"Q","to":"Z"}'::jsonb),
  ('Help Desk','fallback','{}'::jsonb)
on conflict(name) do nothing;

create table if not exists public.roles (
  role_id serial primary key,
  name text not null unique,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.roles(name, description) values
  ('admin','Full event administration'),
  ('scanner','Ticket lookup and check-in'),
  ('desk','Assigned desk queue and handover')
on conflict(name) do nothing;

create table if not exists public.permissions (
  permission_id serial primary key,
  key text not null unique,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.permissions(key, description) values
  ('dashboard.view','View live event dashboard'),
  ('attendees.import','Import attendee data'),
  ('attendees.search','Search attendee records'),
  ('checkin.confirm','Confirm attendee check-in'),
  ('checkin.undo','Undo or override check-in'),
  ('desks.manage','Configure desks and desk rules'),
  ('staff.manage','Create and manage staff'),
  ('reports.export','Export attendee and activity reports'),
  ('desk.handover','Mark ID and swag collection')
on conflict(key) do nothing;

create table if not exists public.role_permissions (
  role_id integer not null references public.roles(role_id) on delete cascade,
  permission_id integer not null references public.permissions(permission_id) on delete cascade,
  primary key(role_id, permission_id)
);

insert into public.role_permissions(role_id, permission_id)
select r.role_id, p.permission_id
from public.roles r
join public.permissions p on
  r.name = 'admin'
  or (r.name = 'scanner' and p.key in ('dashboard.view','attendees.search','checkin.confirm','reports.export'))
  or (r.name = 'desk' and p.key in ('attendees.search','desk.handover'))
on conflict do nothing;

create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text,
  role_id integer,
  desk_id integer references public.desks(desk_id),
  active boolean not null default true,
  pin text,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.staff drop constraint if exists staff_role_id_fkey;
alter table public.staff add constraint staff_role_id_fkey
  foreign key(role_id) references public.roles(role_id);

create unique index if not exists staff_email_unique on public.staff(lower(email)) where email is not null;

create table if not exists public.attendees (
  ticket_id text primary key,
  name text not null,
  email text,
  phone text,
  company text,
  ticket_type text,
  swag_size text,
  assigned_desk integer references public.desks(desk_id),
  status text not null default 'not_arrived',
  checked_in_at timestamptz,
  checked_in_by uuid references public.staff(user_id),
  id_collected boolean not null default false,
  swag_collected boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  log_id bigserial primary key,
  ticket_id text references public.attendees(ticket_id),
  action text not null,
  staff_id uuid references public.staff(user_id),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists attendees_status_desk_idx on public.attendees(status, assigned_desk);
create index if not exists attendees_name_idx on public.attendees(lower(name));
create index if not exists attendees_email_idx on public.attendees(lower(email));
create index if not exists attendees_phone_idx on public.attendees(phone);
create index if not exists attendees_name_trgm_idx on public.attendees using gin(name gin_trgm_ops);
create index if not exists activity_ticket_idx on public.activity_log(ticket_id, created_at desc);
create index if not exists staff_role_id_idx on public.staff(role_id);

create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path = public as $$
  select r.name
  from public.staff s
  join public.roles r on r.role_id = s.role_id
  where s.user_id = auth.uid()
    and s.active = true
    and r.active = true
  limit 1;
$$;

create or replace function public.staff_has_permission(required_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.staff s
    join public.roles r on r.role_id = s.role_id
    join public.role_permissions rp on rp.role_id = r.role_id
    join public.permissions p on p.permission_id = rp.permission_id
    where s.user_id = auth.uid()
      and s.active = true
      and r.active = true
      and p.active = true
      and p.key = required_permission
  );
$$;

alter table public.desks enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff enable row level security;
alter table public.attendees enable row level security;
alter table public.activity_log enable row level security;

grant usage on schema public to authenticated, anon;
grant select on table public.desks, public.roles, public.permissions, public.role_permissions to authenticated;
grant select, insert, update, delete on table public.staff to authenticated;
grant select, insert, update, delete on table public.attendees to authenticated;
grant select, insert on table public.activity_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on function public.current_staff_role() from public;
revoke all on function public.staff_has_permission(text) from public;
grant execute on function public.current_staff_role() to authenticated;
grant execute on function public.staff_has_permission(text) to authenticated;

-- Policies
DROP POLICY IF EXISTS "staff read own profile" ON public.staff;
DROP POLICY IF EXISTS "staff read staff" ON public.staff;
DROP POLICY IF EXISTS "admin manage staff" ON public.staff;
create policy "staff read own profile" on public.staff for select to authenticated using(auth.uid() = user_id);
create policy "admin manage staff" on public.staff for all to authenticated
  using(public.current_staff_role() = 'admin') with check(public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS "authenticated read roles" ON public.roles;
DROP POLICY IF EXISTS "admin manage roles" ON public.roles;
create policy "authenticated read roles" on public.roles for select to authenticated using(true);
create policy "admin manage roles" on public.roles for all to authenticated
  using(public.current_staff_role() = 'admin') with check(public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS "authenticated read permissions" ON public.permissions;
DROP POLICY IF EXISTS "admin manage permissions" ON public.permissions;
create policy "authenticated read permissions" on public.permissions for select to authenticated using(true);
create policy "admin manage permissions" on public.permissions for all to authenticated
  using(public.current_staff_role() = 'admin') with check(public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS "authenticated read role permissions" ON public.role_permissions;
DROP POLICY IF EXISTS "admin manage role permissions" ON public.role_permissions;
create policy "authenticated read role permissions" on public.role_permissions for select to authenticated using(true);
create policy "admin manage role permissions" on public.role_permissions for all to authenticated
  using(public.current_staff_role() = 'admin') with check(public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS "staff read desks" ON public.desks;
DROP POLICY IF EXISTS "admin manage desks" ON public.desks;
create policy "staff read desks" on public.desks for select to authenticated using(exists(select 1 from public.staff s where s.user_id = auth.uid() and s.active));
create policy "admin manage desks" on public.desks for all to authenticated
  using(public.current_staff_role() = 'admin') with check(public.current_staff_role() = 'admin');

-- Create or repair the requested admin account profile.
insert into public.staff(user_id,name,email,role_id,active)
select u.id,'VCodementor Admin',u.email,r.role_id,true
from auth.users u
join public.roles r on r.name='admin'
where lower(u.email)='vcodementor@gmail.com'
on conflict(user_id) do update
set name='VCodementor Admin',email=excluded.email,role_id=excluded.role_id,active=true;

do $$
declare has_role_column boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='staff' and column_name='role'
  ) into has_role_column;

  if has_role_column then
    alter table public.staff add column if not exists role_id integer;

    insert into public.roles(name, description)
    select distinct s.role::text, 'Migrated staff role'
    from public.staff s
    left join public.roles r on r.name = s.role::text
    where r.role_id is null
    on conflict(name) do nothing;

    update public.staff s
    set role_id=r.role_id
    from public.roles r
    where r.name=s.role::text;

    alter table public.staff drop column role;
  end if;
end $$;
