begin;

create table public.staff_tasks (
  task_id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  created_by uuid not null references public.users,
  task varchar(255) not null,
  responsible varchar(150) not null,
  due_time time not null,
  done boolean not null default false
);
create index staff_tasks_order on public.staff_tasks(event_id,due_time,task_id);

create table public.staff_messages (
  message_id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  sender_id uuid not null references public.users,
  channel text not null check(channel in ('staff','vendor','client')),
  vendor_id uuid references public.vendors,
  body varchar(4000) not null,
  sent_at timestamptz not null default now(),
  check ((channel='vendor') = (vendor_id is not null))
);
create index staff_messages_order on public.staff_messages(event_id,channel,vendor_id,sent_at desc);
alter table public.staff_tasks enable row level security;
alter table public.staff_messages enable row level security;
alter table public.invitations add column delivery_channel text check(delivery_channel in ('sms','whatsapp')),
  add column message_template varchar(1600);
-- The delivery worker must never process a browser-created or edited draft.
create policy staff_delivery_insert on public.invitations as restrictive for insert to authenticated
  with check (delivery_channel is null);
create policy staff_delivery_update on public.invitations as restrictive for update to authenticated
  using (delivery_channel is null) with check (delivery_channel is null);
alter table public.incidents add column attachment_path text;
create index staff_activity on public.audit_logs(entity_id,created_at desc) where entity_name='staff_event';

-- Only the server may supply the actor. Each command runs in one transaction.
create function public.staff_event(
  actor uuid, eid uuid, op text, payload jsonb, skip_rows int, page_size int
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  sid uuid;
  ev events%rowtype;
  result jsonb;
  target uuid := (payload->>'id')::uuid;
  vid uuid := (payload->>'vendor_id')::uuid;
  recipient uuid;
  item jsonb;
  writing boolean := op like 'write_%';
begin
  select s.staff_id into sid from staff_profiles s join users u using(user_id)
    join user_roles ur using(user_id) join roles r using(role_id)
    where u.user_id=actor and u.account_status='active' and s.staff_status='active'
      and r.role_name='office_staff' for share of s,u,ur;
  if sid is null then raise insufficient_privilege; end if;

  if writing then
    select * into ev from events where event_id=eid for update;
  else
    select * into ev from events where event_id=eid;
  end if;
  perform 1 from event_staff_assignments where event_id=eid and staff_id=sid
    and (assignment_status in ('assigned','active','confirmed') or
         (not writing and assignment_status='completed')) for share;
  if not found then raise no_data_found; end if;
  if writing and ev.event_status in ('completed','cancelled') then raise sqlstate 'P4090'; end if;
  if op in ('guests','write_guests','invitations','write_invitations') and ev.event_visibility <> 'private'
    then raise insufficient_privilege; end if;

  if op in ('messages','write_messages') then
    if payload->>'channel'='vendor' then
      select v.user_id into recipient from vendors v join event_vendor_assignments a using(vendor_id)
        where a.event_id=eid and v.vendor_id=vid and a.assignment_status <> 'cancelled' limit 1;
      if not found then raise no_data_found; end if;
    elsif payload->>'channel'='client' then
      select user_id into recipient from clients where client_id=ev.client_id;
    end if;
  end if;

  case op
  when 'dashboard' then
    return jsonb_build_object('event_name',ev.event_name,'status',ev.event_status,
      'pending_tasks',(select count(*) from staff_tasks where event_id=eid and not done),
      'open_incidents',(select count(*) from incidents where event_id=eid and incident_status not in ('resolved','closed')),
      'guests',(select count(*) from event_guests where event_id=eid),
      'vendors',(select count(*) from event_vendor_assignments where event_id=eid and assignment_status<>'cancelled'));
  when 'tasks' then
    select jsonb_agg(t) into result from (select * from staff_tasks where event_id=eid
      order by due_time,task_id limit page_size offset skip_rows) t;
  when 'vendors' then
    select jsonb_agg(t) into result from (select a.event_vendor_assignment_id,v.vendor_id,v.business_name,
      u.phone,a.assignment_status,a.arrival_status,vs.service_name from event_vendor_assignments a
      join vendors v using(vendor_id) join users u on u.user_id=v.user_id
      join vendor_services vs on vs.service_id=a.service_id
      where a.event_id=eid and a.assignment_status<>'cancelled'
      order by v.business_name,a.event_vendor_assignment_id limit page_size offset skip_rows) t;
  when 'activity' then
    select jsonb_agg(t) into result from (select audit_id,user_id,action,created_at from audit_logs
      where entity_name='staff_event' and entity_id=eid order by created_at desc,audit_id limit page_size offset skip_rows) t;
  when 'incidents' then
    select jsonb_agg(t) into result from (select * from incidents where event_id=eid
      order by created_at desc,incident_id limit page_size offset skip_rows) t;
  when 'guests' then
    select jsonb_agg(t) into result from (select g.*,i.invitation_status,i.sent_at,r.response from event_guests g
      left join lateral (select * from invitations where guest_id=g.guest_id and event_id=eid
        and invitation_status<>'cancelled' order by sent_at desc nulls last,invitation_id limit 1) i on true
      left join rsvp_responses r on r.invitation_id=i.invitation_id
      where g.event_id=eid order by g.guest_name,g.guest_id limit page_size offset skip_rows) t;
  when 'invitations' then
    select jsonb_agg(t) into result from (select invitation_id,guest_id,invitation_status,delivery_channel,sent_at
      from invitations where event_id=eid order by invitation_id limit page_size offset skip_rows) t;
  when 'messages' then
    select jsonb_agg(t) into result from (select * from staff_messages where event_id=eid
      and channel=payload->>'channel' and vendor_id is not distinct from vid
      order by sent_at desc,message_id limit page_size offset skip_rows) t;
  when 'write_messages' then
    insert into staff_messages(event_id,sender_id,channel,vendor_id,body)
      values(eid,actor,payload->>'channel',vid,payload->>'body') returning to_jsonb(staff_messages) into result;
    if recipient is not null then
      insert into notifications(user_id,title,message,notification_type)
        values(recipient,left(ev.event_name,255),payload->>'body','staff_message');
    end if;
  when 'write_tasks' then
    insert into staff_tasks(event_id,created_by,task,responsible,due_time)
      values(eid,actor,payload->>'task',payload->>'who',(payload->>'time')::time)
      returning to_jsonb(staff_tasks) into result;
  when 'write_task_status' then
    update staff_tasks set done=(payload->>'done')::boolean where event_id=eid and task_id=target
      returning to_jsonb(staff_tasks) into result;
    if not found then raise no_data_found; end if;
  when 'write_incidents' then
    insert into incidents(event_id,reported_by,incident_type,description,attachment_path)
      values(eid,actor,payload->>'title',payload->>'detail',payload->>'attachment') returning incident_id into target;
    insert into incident_timeline(incident_id,user_id,action) values(target,actor,'reported');
    insert into notifications(user_id,title,message,notification_type)
      select distinct assigned_by,'Incident reported',payload->>'title','staff_incident'
      from event_staff_assignments where event_id=eid and staff_id=sid and assignment_status in ('assigned','active','confirmed');
    result:=jsonb_build_object('incident_id',target);
  when 'write_guests' then
    insert into event_guests(event_id,guest_name,guest_phone,guest_email)
      select eid,x->>'name',x->>'phone',x->>'email' from jsonb_array_elements(payload->'guests') x;
    result:=jsonb_build_object('created',jsonb_array_length(payload->'guests'));
  when 'write_invitations' then
    for item in select value from jsonb_array_elements(payload->'guest_ids') loop
      target:=(item#>>'{}')::uuid;
      perform 1 from event_guests where guest_id=target and event_id=eid and nullif(guest_phone,'') is not null for share;
      if not found then raise no_data_found; end if;
      if exists(select from invitations where guest_id=target and event_id=eid and invitation_status<>'cancelled')
        then raise sqlstate 'P4090'; end if;
      insert into invitations(guest_id,event_id,invited_by,invitation_token,delivery_channel,message_template)
        values(target,eid,actor,gen_random_uuid()::text,payload->>'channel',payload->>'template');
    end loop;
    result:=jsonb_build_object('drafts',jsonb_array_length(payload->'guest_ids'));
  when 'write_completion' then
    if ev.event_status<>'in_progress' or exists(select from staff_tasks where event_id=eid and not done)
      or not exists(select from event_staff_assignments where event_id=eid and staff_id=sid and assignment_status='active')
      then raise sqlstate 'P4090'; end if;
    update events set event_status='completed' where event_id=eid;
    update event_staff_assignments set assignment_status='completed' where event_id=eid and assignment_status<>'cancelled';
    result:=jsonb_build_object('status','completed');
  else raise invalid_parameter_value;
  end case;
  if writing then
    insert into audit_logs(user_id,action,entity_name,entity_id)
      values(actor,op,'staff_event',eid);
    return result;
  end if;
  return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function public.staff_event(uuid,uuid,text,jsonb,int,int) from public, anon, authenticated;
grant execute on function public.staff_event(uuid,uuid,text,jsonb,int,int) to service_role;
grant select,insert,update on public.staff_tasks,public.staff_messages to service_role;
commit;
