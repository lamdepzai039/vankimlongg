begin;

do $$
begin
  if not exists (
    select 1
    from auth.users
    where lower(email) = 'davinci0309@gmail.com'
  ) then
    raise exception 'Create the admin account with davinci0309@gmail.com before running this setup.';
  end if;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  full_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant all on table public.profiles to service_role;

create or replace function public.handle_new_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  username_value text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
begin
  if username_value = '' then
    return new;
  end if;

  if username_value !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then
    raise exception 'username_invalid';
  end if;

  if username_value = 'admin' and lower(coalesce(new.email, '')) <> 'davinci0309@gmail.com' then
    raise exception 'username_reserved';
  end if;

  insert into public.profiles (id, username, full_name)
  values (
    new.id,
    username_value,
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_username_profile on auth.users;
create trigger on_auth_user_created_username_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user_profile();

with candidates as (
  select
    id,
    lower(btrim(raw_user_meta_data ->> 'username')) as username,
    nullif(btrim(raw_user_meta_data ->> 'full_name'), '') as full_name,
    lower(coalesce(email, '')) as email
  from auth.users
  where coalesce(raw_user_meta_data ->> 'username', '') <> ''
)
insert into public.profiles (id, username, full_name)
select id, username, full_name
from candidates
where username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'
  and (username <> 'admin' or email = 'davinci0309@gmail.com')
on conflict do nothing;

insert into public.profiles (id, username, full_name)
select
  id,
  'admin',
  nullif(btrim(raw_user_meta_data ->> 'full_name'), '')
from auth.users
where lower(email) = 'davinci0309@gmail.com'
on conflict (id) do update
set username = excluded.username,
    full_name = coalesce(excluded.full_name, public.profiles.full_name);

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where lower(email) = 'davinci0309@gmail.com';

grant select on table public.quote_requests to authenticated;
alter table public.quote_requests enable row level security;

do $$
declare
  policy record;
begin
  for policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'quote_requests'
      and cmd in ('SELECT', 'ALL')
  loop
    execute format('drop policy %I on public.quote_requests', policy.policyname);
  end loop;
end
$$;

create policy admins_can_read_quote_requests
  on public.quote_requests
  for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

commit;
