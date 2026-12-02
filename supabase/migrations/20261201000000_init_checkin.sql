create extension if not exists pg_trgm;

create type attendee_status as enum ('not_arrived','checked_in','completed','cancelled','blocked');
create type staff_role as enum ('admin','scanner','desk');

create table public.desks (
  desk_id serial primary key,
  name text not null unique,
  rule_type text not null default 'last_name',
  rule_config jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role staff_role not null,
  desk_id integer references public.desks(desk_id),
  active boolean not null default true,
  pin text,
  created_at timestamptz not null default now()
);

create table public.attendees (
  ticket_id text primary key,
  name text not null,
  email text,
  phone text,
  company text,
  ticket_type text,
  swag_size text,
  assigned_desk integer references public.desks(desk_id),
  status attendee_status not null default 'not_arrived',
  checked_in_at timestamptz,
  checked_in_by uuid references public.staff(user_id),
  id_collected boolean not null default false,
  swag_collected boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_log (
  log_id bigserial primary key,
  ticket_id text references public.attendees(ticket_id),
  action text not null,
  staff_id uuid references public.staff(user_id),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index attendees_status_desk_idx on public.attendees(status, assigned_desk);
create index attendees_name_idx on public.attendees(lower(name));
create index attendees_email_idx on public.attendees(lower(email));
create index attendees_phone_idx on public.attendees(phone);
create index attendees_name_trgm_idx on public.attendees using gin (name gin_trgm_ops);
create index activity_ticket_idx on public.activity_log(ticket_id, created_at desc);

insert into public.desks(name, rule_type, rule_config) values
  ('Desk A','last_name','{"from":"A","to":"H"}'::jsonb),
  ('Desk B','last_name','{"from":"I","to":"P"}'::jsonb),
  ('Desk C','last_name','{"from":"Q","to":"Z"}'::jsonb),
  ('Help Desk','fallback','{}'::jsonb)
on conflict do nothing;

alter table public.desks enable row level security;
alter table public.staff enable row level security;
alter table public.attendees enable row level security;
alter table public.activity_log enable row level security;

create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path = public as $$
  select role::text from public.staff where user_id = auth.uid() and active = true;
$$;

create policy "staff read desks" on public.desks for select to authenticated
  using (exists (select 1 from public.staff s where s.user_id = auth.uid() and s.active));
create policy "admin manage desks" on public.desks for all to authenticated
  using (public.current_staff_role() = 'admin') with check (public.current_staff_role() = 'admin');

create policy "staff read staff" on public.staff for select to authenticated
  using (auth.uid() = user_id or public.current_staff_role() = 'admin');
create policy "admin manage staff" on public.staff for all to authenticated
  using (public.current_staff_role() = 'admin') with check (public.current_staff_role() = 'admin');

create policy "staff read attendees" on public.attendees for select to authenticated
  using (
    public.current_staff_role() = 'admin'
    or public.current_staff_role() = 'scanner'
    or (public.current_staff_role() = 'desk' and assigned_desk = (select desk_id from public.staff where user_id = auth.uid()))
  );
create policy "scanner admin manage attendees" on public.attendees for update to authenticated
  using (public.current_staff_role() in ('admin','scanner','desk'))
  with check (public.current_staff_role() in ('admin','scanner','desk'));
create policy "admin import attendees" on public.attendees for insert to authenticated
  with check (public.current_staff_role() in ('admin','scanner'));

create policy "staff read activity" on public.activity_log for select to authenticated
  using (exists (select 1 from public.staff s where s.user_id = auth.uid() and s.active));
create policy "staff write activity" on public.activity_log for insert to authenticated
  with check (staff_id = auth.uid());

create or replace function public.attendee_completed_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id_collected and new.swag_collected then
    new.status := 'completed';
    new.completed_at := coalesce(new.completed_at, now());
  elsif old.status = 'completed' then
    new.status := 'checked_in';
    new.completed_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists attendee_completed on public.attendees;
create trigger attendee_completed before update on public.attendees
for each row execute function public.attendee_completed_trigger();
