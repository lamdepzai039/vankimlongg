begin;

create table if not exists public.admin_fleet_vehicles (
  id uuid primary key default gen_random_uuid(),
  plate_number text not null unique,
  vehicle_type text not null,
  capacity_kg numeric check (capacity_kg is null or capacity_kg >= 0),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_fleet_drivers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  license_class text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_quote_workflows (
  quote_request_id text primary key,
  status text not null default 'new'
    check (status in ('new', 'contacting', 'quoted', 'won', 'lost')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'urgent')),
  assignee_name text,
  follow_up_at timestamptz,
  internal_notes text not null default '',
  dispatch_status text not null default 'unplanned'
    check (dispatch_status in ('unplanned', 'assigned', 'loading', 'in_transit', 'delivered', 'cancelled')),
  vehicle_id uuid references public.admin_fleet_vehicles(id) on delete set null,
  driver_id uuid references public.admin_fleet_drivers(id) on delete set null,
  pickup_at timestamptz,
  delivery_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_quote_activity (
  id uuid primary key default gen_random_uuid(),
  quote_request_id text not null,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);

alter table public.admin_fleet_vehicles enable row level security;
alter table public.admin_fleet_drivers enable row level security;
alter table public.admin_quote_workflows enable row level security;
alter table public.admin_quote_activity enable row level security;

revoke all on table public.admin_fleet_vehicles, public.admin_fleet_drivers,
  public.admin_quote_workflows, public.admin_quote_activity from public, anon, authenticated;
grant select, insert, update on table public.admin_fleet_vehicles, public.admin_fleet_drivers,
  public.admin_quote_workflows to authenticated;
grant select on table public.admin_quote_activity to authenticated;

drop policy if exists admin_manage_fleet_vehicles on public.admin_fleet_vehicles;
create policy admin_manage_fleet_vehicles
  on public.admin_fleet_vehicles
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists admin_manage_fleet_drivers on public.admin_fleet_drivers;
create policy admin_manage_fleet_drivers
  on public.admin_fleet_drivers
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists admin_manage_quote_workflows on public.admin_quote_workflows;
create policy admin_manage_quote_workflows
  on public.admin_quote_workflows
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists admin_read_quote_activity on public.admin_quote_activity;
create policy admin_read_quote_activity
  on public.admin_quote_activity
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.touch_admin_quote_workflow()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_admin_quote_workflow_updated_at on public.admin_quote_workflows;
create trigger touch_admin_quote_workflow_updated_at
  before update on public.admin_quote_workflows
  for each row execute function public.touch_admin_quote_workflow();

create or replace function public.log_admin_quote_workflow_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, new_value)
    values (new.quote_request_id, new.updated_by, 'created', 'Workflow created');
    return new;
  end if;

  if old.status is distinct from new.status then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'status', old.status, new.status);
  end if;
  if old.priority is distinct from new.priority then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'priority', old.priority, new.priority);
  end if;
  if old.assignee_name is distinct from new.assignee_name then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'assignee', old.assignee_name, new.assignee_name);
  end if;
  if old.follow_up_at is distinct from new.follow_up_at then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'follow_up', old.follow_up_at::text, new.follow_up_at::text);
  end if;
  if old.internal_notes is distinct from new.internal_notes then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'internal_note', 'updated', 'updated');
  end if;
  if old.dispatch_status is distinct from new.dispatch_status then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'dispatch_status', old.dispatch_status, new.dispatch_status);
  end if;
  if old.vehicle_id is distinct from new.vehicle_id then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'vehicle', old.vehicle_id::text, new.vehicle_id::text);
  end if;
  if old.driver_id is distinct from new.driver_id then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'driver', old.driver_id::text, new.driver_id::text);
  end if;
  if old.pickup_at is distinct from new.pickup_at then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'pickup', old.pickup_at::text, new.pickup_at::text);
  end if;
  if old.delivery_at is distinct from new.delivery_at then
    insert into public.admin_quote_activity (quote_request_id, actor_id, event_type, old_value, new_value)
    values (new.quote_request_id, new.updated_by, 'delivery', old.delivery_at::text, new.delivery_at::text);
  end if;
  return new;
end;
$$;

drop trigger if exists log_admin_quote_workflow_changes on public.admin_quote_workflows;
create trigger log_admin_quote_workflow_changes
  after insert or update on public.admin_quote_workflows
  for each row execute function public.log_admin_quote_workflow_changes();

create or replace view public.admin_quote_analytics
with (security_invoker = true)
as
select
  count(*)::bigint as total_requests,
  count(*) filter (
    where q.created_at >= date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'
  )::bigint as today_requests,
  count(*) filter (where q.created_at >= now() - interval '7 days')::bigint as last_7_days,
  count(*) filter (where q.created_at >= now() - interval '30 days')::bigint as last_30_days,
  count(*) filter (where coalesce(w.status, 'new') = 'new')::bigint as new_requests,
  count(*) filter (where coalesce(w.status, 'new') = 'contacting')::bigint as contacting_requests,
  count(*) filter (where coalesce(w.status, 'new') = 'quoted')::bigint as quoted_requests,
  count(*) filter (where coalesce(w.status, 'new') = 'won')::bigint as won_requests,
  count(*) filter (where coalesce(w.status, 'new') = 'lost')::bigint as lost_requests,
  count(*) filter (
    where w.follow_up_at < now()
      and coalesce(w.status, 'new') not in ('won', 'lost')
  )::bigint as overdue_follow_ups,
  count(*) filter (
    where coalesce(w.status, 'new') not in ('won', 'lost')
      and nullif(btrim(w.assignee_name), '') is null
  )::bigint as unassigned_requests
from public.quote_requests q
left join public.admin_quote_workflows w on w.quote_request_id = q.id::text;

create or replace view public.admin_quote_daily_analytics
with (security_invoker = true)
as
select
  (q.created_at at time zone 'Asia/Ho_Chi_Minh')::date as activity_date,
  count(*)::bigint as request_count,
  count(*) filter (where w.status = 'won')::bigint as won_count
from public.quote_requests q
left join public.admin_quote_workflows w on w.quote_request_id = q.id::text
where q.created_at >= now() - interval '30 days'
group by (q.created_at at time zone 'Asia/Ho_Chi_Minh')::date;

create or replace view public.admin_quote_route_analytics
with (security_invoker = true)
as
select
  coalesce(nullif(btrim(q.origin), ''), 'Chưa cung cấp') as origin,
  coalesce(nullif(btrim(q.destination), ''), 'Chưa cung cấp') as destination,
  count(*)::bigint as request_count,
  count(*) filter (where w.status = 'won')::bigint as won_count
from public.quote_requests q
left join public.admin_quote_workflows w on w.quote_request_id = q.id::text
where q.created_at >= now() - interval '30 days'
group by 1, 2
order by count(*) desc, origin, destination
limit 10;

grant select on public.admin_quote_analytics, public.admin_quote_daily_analytics,
  public.admin_quote_route_analytics to authenticated;

notify pgrst, 'reload schema';

commit;
