-- Public ticket and private guest scanner. Requires 001-009 and 011_guest_access.
begin;
alter table public.events add column scanner_code varchar(24) unique
 check(scanner_code ~ '^[A-Z0-9_-]{2,24}$');

create table public.scanner_links(
 assignment_id uuid primary key references public.gate_assignments(gate_assignment_id) on delete cascade,
 issued_for uuid not null references public.users(user_id),
 issued_gate uuid not null references public.event_gates(gate_id),
 digest text unique not null,
 expires_at timestamptz not null,
 opened_at timestamptz
);
-- Unknown codes have no ticket_id. Never retain their raw input.
create table public.scanner_refusals(
 refusal_id uuid primary key default gen_random_uuid(),
 gate_id uuid not null references public.event_gates on delete restrict,
 scanned_by uuid not null references public.users on delete restrict,
 reason text not null check(reason in ('not_recognized','wrong_event','already_used')),
 scanned_at timestamptz not null default now()
);
create index scanner_refused_gate on public.scanner_refusals(gate_id,scanned_at);
create index scanner_ticket_gate on public.ticket_checkins(gate_id,scanned_at);
alter table public.scanner_links enable row level security;
alter table public.scanner_refusals enable row level security;
revoke all on public.scanner_links,public.scanner_refusals from public,anon,authenticated;
grant select,insert,update,delete on public.scanner_links to service_role;
grant select,insert on public.scanner_refusals to service_role;
-- Prevent bypassing the admission transaction through direct PostgREST inserts.
create policy scanner_checked_insert on public.ticket_checkins as restrictive for insert to authenticated with check(false);

create view public.scanner_activity with(security_invoker=true) as
select gate_id,scanned_at,scan_status='accepted' accepted,
 case when scan_status='accepted' then null when scan_status='duplicate' then 'already_used'
 else coalesce(rejection_reason,'not_recognized') end reason from ticket_checkins
union all select gate_id,scanned_at,false,reason from scanner_refusals
union all select gate_id,admitted_at,true,null from guest_access where admitted_at is not null;
create view public.scanner_assignments with(security_invoker=true) as
select ga.gate_assignment_id,ga.gate_id,g.gate_name,g.event_id,u.user_id
 from gate_assignments ga join event_gates g using(gate_id) join staff_profiles s using(staff_id)
 join users u using(user_id) join user_roles ur using(user_id) join roles r using(role_id)
 join role_permissions rp using(role_id) join permissions p using(permission_id)
 where r.role_name='gate_staff' and p.permission_name='tickets.scan' and u.account_status='active'
 and s.staff_status='active' and ga.assignment_status in ('assigned','active') and g.is_active;
revoke all on public.scanner_activity,public.scanner_assignments from public,anon,authenticated;
grant select on public.scanner_activity,public.scanner_assignments to service_role;

create function public.scanner_run(op text, event_key text, actor uuid, token_hash text, args jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 e events; a scanner_assignments; t tickets; ord ticket_orders; tier text; first_gate text;
 first_time timestamptz; reason_code text; ticket_data jsonb; snapshot jsonb; counts jsonb;
 link_end timestamptz; incident uuid; report jsonb; code_input text:=args->>'code';
begin
 select * into e from events where
 (event_id=case when length(event_key)=36 then event_key::uuid end or scanner_code=upper(event_key)) for share;
 if not found then raise exception 'missing'; end if;
 if op in ('report','issue','revoke','assignments') then
  if not exists(select from users u join user_roles ur using(user_id) join role_permissions rp using(role_id)
   join permissions p using(permission_id) where u.user_id=actor and u.account_status='active'
   and p.permission_name=case when op='report' then 'events.manage_all' else 'staff.assign' end)
   then raise exception 'forbidden'; end if;
  if op='assignments' then
   return (select coalesce(jsonb_agg(jsonb_build_object('assignmentId',sa.gate_assignment_id,
    'gate',sa.gate_name,'staff',u.full_name,'expiresAt',l.expires_at,'openedAt',l.opened_at)
    order by sa.gate_name,u.full_name),'[]') from scanner_assignments sa join users u using(user_id)
    left join scanner_links l on l.assignment_id=sa.gate_assignment_id where sa.event_id=e.event_id);
  elsif op in ('issue','revoke') then
   select * into a from scanner_assignments where event_id=e.event_id and gate_assignment_id=(args->>'assignmentId')::uuid;
   if not found then raise exception 'forbidden'; end if;
   if op='issue' then
    link_end:=least(now()+interval '12 hours',((e.event_date+1)::timestamp at time zone 'Asia/Colombo'));
    if link_end<=now() or e.event_status not in ('confirmed','in_progress') then raise exception 'closed'; end if;
    insert into scanner_links(assignment_id,issued_for,issued_gate,digest,expires_at)
    values(a.gate_assignment_id,a.user_id,a.gate_id,args->>'digest',link_end)
    on conflict(assignment_id) do update set issued_for=excluded.issued_for,issued_gate=excluded.issued_gate,
    digest=excluded.digest,expires_at=excluded.expires_at,opened_at=null;
   else
    delete from scanner_links where assignment_id=a.gate_assignment_id;
   end if;
   insert into audit_logs(user_id,action,entity_name,entity_id) values(actor,'scanner_'||op,'gate_assignments',a.gate_assignment_id);
   return jsonb_build_object('expiresAt',link_end,'gate',a.gate_name);
  end if;
 else
  if token_hash is not null then
   select sa.* into a from scanner_assignments sa join scanner_links l on l.assignment_id=sa.gate_assignment_id
    where sa.event_id=e.event_id and l.digest=token_hash and l.expires_at>clock_timestamp()
    and l.issued_for=sa.user_id and l.issued_gate=sa.gate_id for update of l;
   if not found then raise exception 'forbidden'; end if;
   if op='snapshot' then
    update scanner_links set opened_at=now() where assignment_id=a.gate_assignment_id and opened_at is null;
   end if;
  else
   select * into strict a from scanner_assignments where user_id=actor and event_id=e.event_id;
  end if;
  if e.event_status not in ('confirmed','in_progress') then raise exception 'closed'; end if;
  if op='incident' then
   insert into incidents(event_id,reported_by,incident_type,description)
    values(e.event_id,a.user_id,'Gate',args->>'description') returning incident_id into incident;
   insert into incident_timeline(incident_id,user_id,action,notes) values(incident,a.user_id,'Reported',a.gate_name);
   return jsonb_build_object('incidentId',incident);
  elsif op='scan' then
   if e.event_date<>(now() at time zone 'Asia/Colombo')::date then raise exception 'closed'; end if;
   if e.event_visibility='private' then
    if guest_admit(a.user_id,e.event_id,a.gate_id,code_input) then
     reason_code:='valid';
    else
     reason_code:=case when exists(select from guest_access where gate_id=a.gate_id and pass=code_input and admitted_at is not null)
      then 'already_used' else 'not_recognized' end;
     insert into scanner_refusals(gate_id,scanned_by,reason) values(a.gate_id,a.user_id,reason_code);
    end if;
    if reason_code in ('valid','already_used') then
     select jsonb_build_object('code','Guest pass','eventId',event_key,'type','Guest','quantity',1,
      'buyer',case when reason_code='valid' then g.guest_name else '' end,
      'status',case when reason_code='valid' then 'paid' else 'used' end,
      'checkedInAt',ga.admitted_at,'checkedInBy',a.gate_name,'eventName',e.event_name,'eventDate',to_char(e.event_date,'DD Mon YYYY'))
      into ticket_data from guest_access ga join invitations i using(invitation_id)
      join event_guests g using(guest_id,event_id)
      where i.event_id=e.event_id and ga.gate_id=a.gate_id and ga.pass=code_input;
    end if;
   else
   select * into t from tickets where ticket_code=code_input for update;
   if not found then reason_code:='not_recognized';
   elsif t.event_id<>e.event_id then reason_code:='wrong_event';
   else
    select o.* into ord from ticket_orders o join ticket_order_items i using(ticket_order_id)
     where i.order_item_id=t.order_item_id and i.tier_id=t.tier_id and o.event_id=e.event_id for share of o,i;
    select tier_name into tier from ticket_tiers where tier_id=t.tier_id and event_id=e.event_id;
    select c.scanned_at,g.gate_name into first_time,first_gate from ticket_checkins c join event_gates g using(gate_id)
     where c.ticket_id=t.ticket_id and c.scan_status='accepted' order by c.scanned_at limit 1;
    if ord.ticket_order_id is null or tier is null then reason_code:='not_recognized';
    elsif t.ticket_status='refunded' or ord.order_status='refunded' then reason_code:='refunded';
    elsif t.ticket_status='cancelled' or ord.order_status in ('expired','cancelled') then reason_code:='not_recognized';
    elsif t.ticket_status='used' or first_time is not null then reason_code:='already_used';
    elsif ord.order_status<>'paid' then reason_code:='payment_pending';
    else
     update tickets set ticket_status='used' where ticket_id=t.ticket_id and ticket_status='valid';
     if not found then raise exception 'closed'; end if;
     reason_code:='valid'; first_time:=clock_timestamp(); first_gate:=a.gate_name;
    end if;
    insert into ticket_checkins(ticket_id,gate_id,scanned_by,scan_status,rejection_reason,scanned_at)
     values(t.ticket_id,a.gate_id,a.user_id,case reason_code when 'valid' then 'accepted' when 'already_used' then 'duplicate' else 'rejected' end,
     nullif(reason_code,'valid'),case when reason_code='valid' then first_time else clock_timestamp() end);
    if reason_code<>'not_recognized' then
     ticket_data:=jsonb_build_object('code',t.ticket_code,'eventId',event_key,'type',tier,'quantity',1,
      'buyer',case when reason_code='valid' then ord.buyer_name else '' end,
      'status',case reason_code when 'already_used' then 'used' when 'payment_pending' then 'pending' when 'refunded' then 'refunded' else 'paid' end,
      'checkedInAt',first_time,'checkedInBy',first_gate,'eventName',e.event_name,'eventDate',to_char(e.event_date,'DD Mon YYYY'));
    end if;
   end if;
   if t.ticket_id is null or reason_code='wrong_event' then
    insert into scanner_refusals(gate_id,scanned_by,reason) values(a.gate_id,a.user_id,reason_code);
   end if;
   end if;
  elsif op<>'snapshot' then raise exception 'forbidden'; end if;
 end if;

 select jsonb_build_object('letIn',count(*) filter(where accepted),'rejected',count(*) filter(where not accepted),
  'ticketsSold',case when e.event_visibility='private' then
    (select count(*) from guest_access ga join invitations i using(invitation_id) where i.event_id=e.event_id and ga.pass is not null and ga.revoked_at is null and i.invitation_status='responded')
    else (select count(*) from tickets tt join ticket_order_items oi using(order_item_id)
   join ticket_orders o using(ticket_order_id) where tt.event_id=e.event_id and o.event_id=e.event_id
   and o.order_status='paid' and tt.ticket_status in ('valid','used')) end) into counts
 from scanner_activity join event_gates using(gate_id) where event_id=e.event_id;
 snapshot:=jsonb_build_object('event',jsonb_build_object('id',event_key,'name',e.event_name,'date',to_char(e.event_date,'DD Mon YYYY'),
 'gate',a.gate_name,'stats',counts),'demoMode',false);
 if op='scan' then return snapshot||jsonb_build_object('outcome',case when reason_code='valid' then 'allowed' else 'rejected' end,
  'reason',reason_code,'ticket',ticket_data); end if;
 if op='report' then
  with activity as (select * from scanner_activity join event_gates using(gate_id) where event_id=e.event_id)
  select jsonb_build_object(
   'gateRows',coalesce((select jsonb_agg(to_jsonb(x)) from (
    select g.gate_name gate,count(s.scanned_at) filter(where s.accepted) scanned,count(*) filter(where not s.accepted) refused,
    max(s.scanned_at) "lastScan",(select count(*) from scanner_links l join gate_assignments ga on ga.gate_assignment_id=l.assignment_id
    where ga.gate_id=g.gate_id and opened_at is not null) "openedLinks"
    from event_gates g left join activity s using(gate_id) where g.event_id=e.event_id group by g.gate_id order by g.gate_name)x),'[]'),
   'scansByTime',coalesce((select jsonb_agg(to_jsonb(x)) from (
    select date_trunc('hour',scanned_at at time zone 'Asia/Colombo') as time,count(*) scans from activity where accepted group by 1 order by 1)x),'[]'),
   'refusals',coalesce((select jsonb_object_agg(reason,n) from (select reason,count(*) n from activity where not accepted group by reason)x),'{}')
  ) into report;
  return snapshot||report;
 end if;
 return snapshot;
end $$;
revoke execute on function public.scanner_run from public,anon,authenticated;
grant execute on function public.scanner_run to service_role;
commit;
