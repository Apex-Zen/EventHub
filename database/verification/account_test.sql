-- Disposable PostgreSQL test database only, with auth.users and auth.uid() stubs.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('10000000-0000-0000-0000-000000000001','client@example.test',now()),
('10000000-0000-0000-0000-000000000002','vendor@example.test',now()),
('10000000-0000-0000-0000-000000000003','second@example.test',now()),
('10000000-0000-0000-0000-000000000004','pending@example.test',null);
do $$
declare
  c uuid := '10000000-0000-0000-0000-000000000001';
  v uuid := '10000000-0000-0000-0000-000000000002';
  u uuid;
  d jsonb;
begin
  u := public.enroll_account(c,'client','One','12345678',null,null,null,'client1');
  assert public.account_login_email('client1')='client@example.test';
  assert public.enroll_account(c,'client','Two','12345678',null,null,null)=u;
  begin
    perform public.enroll_account(c,'vendor','One','12345678','Business','Cake','encrypted');
    raise exception 'Role changed';
  exception when unique_violation then null; end;
  begin
    perform public.enroll_account('10000000-0000-0000-0000-000000000004','client','Four','12345678',null,null,null);
    raise exception 'Unverified account created';
  exception when no_data_found then null; end;
  perform public.enroll_account(v,'vendor','Vendor','12345678','Business','Cake','encrypted');
  perform public.enroll_account('10000000-0000-0000-0000-000000000003','client','Two','12345678',null,null,null);
  insert into public.events(client_id,event_name,event_type,event_date)
    select client_id,user_id::text,'party',current_date from public.clients;
  perform set_config('test.uid',c::text,true);
  d := public.account_dashboard('client');
  assert jsonb_array_length(d->'events')=1 and d#>>'{events,0,title}'=u::text;
  begin
    perform public.account_dashboard('vendor');
    raise exception 'Wrong role had access';
  exception when no_data_found then null; end;
  perform set_config('test.uid',v::text,true);
  d := public.account_dashboard('vendor');
  assert d#>>'{profile,verification_status}'='pending' and d->>'paidThisMonth'='0';
  assert not has_function_privilege('authenticated','public.enroll_account(uuid,text,text,text,text,text,text,text)','EXECUTE');
  assert not has_table_privilege('authenticated','public.account_enrollment','SELECT');
end $$;
grant usage on schema auth to authenticated;
grant select,update on all tables in schema public to authenticated;
set local role authenticated;
do $$
begin
  begin
    update public.vendors set verification_status='verified' where user_id=public.current_user_id();
    raise exception 'Self verification allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.users set account_status='suspended' where auth_user_id=auth.uid();
    raise exception 'Self status change allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
