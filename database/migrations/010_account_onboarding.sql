-- Run after the initial migrations and seed. No credentials in application tables.
begin;
insert into public.service_categories(category_name) values ('Cake'), ('Other')
on conflict do nothing;

create table if not exists public.account_enrollment (
  user_id uuid primary key references public.users on delete cascade,
  username text unique check (username ~ '^[a-z0-9._-]{3,24}$'),
  accepted_at timestamptz not null default now(),
  vendor_evidence text
);
alter table public.account_enrollment enable row level security;
revoke all on public.account_enrollment from public, anon, authenticated;

-- Only the backend passes the verified auth uid. Lock the auth row to serialize retries.
create or replace function public.enroll_account(
  p_uid uuid, p_role text, p_name text, p_phone text,
  p_business text, p_category text, p_evidence text, p_username text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_user uuid;
  v_role uuid;
  v_category uuid;
begin
  select lower(email) into strict v_email from auth.users
    where id = p_uid and email_confirmed_at is not null and email is not null for update;
  if p_role is null or p_role not in ('client','vendor') then
    raise exception 'Invalid self-service role';
  end if;
  select role_id into strict v_role from public.roles where role_name = p_role;
  select user_id into v_user from public.users where auth_user_id = p_uid;
  if found then
    if exists (select 1 from public.user_roles where user_id = v_user and role_id = v_role) then
      return v_user;
    end if;
    raise unique_violation using message = 'Existing account';
  end if;
  insert into public.users(auth_user_id,email,full_name,phone)
    values(p_uid,v_email,p_name,p_phone) returning user_id into v_user;
  insert into public.user_roles(user_id,role_id) values(v_user,v_role);
  if p_role = 'client' then
    insert into public.clients(user_id) values(v_user);
  else
    if nullif(p_evidence,'') is null then raise exception 'Missing vendor evidence'; end if;
    select category_id into strict v_category from public.service_categories where category_name = p_category;
    insert into public.vendors(user_id,category_id,business_name) values(v_user,v_category,p_business);
  end if;
  insert into public.account_enrollment(user_id,vendor_evidence,username) values(v_user,p_evidence,p_username);
  return v_user;
end $$;
revoke all on function public.enroll_account(uuid,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.enroll_account(uuid,text,text,text,text,text,text,text) to service_role;

-- No public directory of email addresses.
create or replace function public.account_login_email(p_username text)
returns text language sql stable security definer set search_path = '' as $$
  select a.email from public.account_enrollment e join public.users u using(user_id)
    join auth.users a on a.id=u.auth_user_id where e.username=p_username;
$$;
revoke all on function public.account_login_email(text) from public, anon, authenticated;
grant execute on function public.account_login_email(text) to service_role;

-- Existing self-update policies must not allow users to approve or reactivate themselves.
create or replace function public.protect_account_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_table_name = 'users' then
      if (new.account_status,new.auth_user_id,new.email) is distinct from
         (old.account_status,old.auth_user_id,old.email) and not public.has_permission('users.manage')
      then raise insufficient_privilege; end if;
    elsif not public.has_permission('vendors.review') then
      if tg_op = 'INSERT' then
        raise insufficient_privilege;
      elsif (new.verification_status,new.user_id) is distinct from (old.verification_status,old.user_id)
      then raise insufficient_privilege; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_user_account on public.users;
create trigger protect_user_account before update on public.users
for each row execute function public.protect_account_fields();
drop trigger if exists protect_vendor_account on public.vendors;
create trigger protect_vendor_account before insert or update on public.vendors
for each row execute function public.protect_account_fields();
commit;
