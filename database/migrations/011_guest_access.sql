-- Independent of payment migration 010. Apply after 001-009.
begin;
create table public.guest_access (
 invitation_id uuid primary key references public.invitations on delete cascade,
 gate_id uuid not null references public.event_gates on delete restrict,
 code_hash text unique not null,
 closes_at timestamptz not null,
 expires_at timestamptz not null check (expires_at > closes_at),
 pass text unique,
 admitted_at timestamptz,
 admitted_by uuid references public.users,
 revoked_at timestamptz
);
alter table public.guest_access enable row level security;
revoke all on public.guest_access from public, anon, authenticated;
grant select, insert, update on public.guest_access to service_role;

create function public.guest_manage(actor uuid, ev uuid, op text, args jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare e events; gid uuid; inv uuid; starts timestamptz; deadline timestamptz; expiry timestamptz; result jsonb;
begin
 select * into e from events where event_id=ev and event_visibility='private';
 if not found or not exists (
  select from users u join user_roles ur using(user_id) join roles r using(role_id)
  where u.user_id=actor and u.account_status='active' and
   (r.role_name='event_manager' or (r.role_name='client' and exists
    (select from clients where client_id=e.client_id and user_id=actor)))
 ) then raise exception 'missing'; end if;
 if op='list' then
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') into result from (
   select g.guest_id,g.guest_name,g.guest_email,g.guest_phone,i.invitation_id,i.invitation_status,
    r.response,a.gate_id,a.closes_at,a.expires_at,a.admitted_at,a.revoked_at
   from event_guests g left join invitations i on i.guest_id=g.guest_id and i.event_id=ev
   left join guest_access a using(invitation_id) left join rsvp_responses r using(invitation_id)
   where g.event_id=ev order by g.guest_name,g.guest_id,i.invitation_id
   limit (args->>'size')::int offset (args->>'skip')::int
  ) t;
  return result;
 elsif op='cancel' then
  inv:=(args->>'invitationId')::uuid;
  update guest_access a set revoked_at=now() from invitations i where i.invitation_id=inv
   and a.invitation_id=inv and i.event_id=ev and a.admitted_at is null and a.revoked_at is null;
  if not found then raise exception 'unavailable'; end if;
  update invitations set invitation_status='cancelled' where invitation_id=inv;
 elsif op='issue' then
  starts:=(e.event_date+e.start_time) at time zone 'Asia/Colombo';
  deadline:=(args->>'closesAt')::timestamptz;
  expiry:=(args->>'expiresAt')::timestamptz;
  if starts is null or deadline<=now() or deadline>starts or expiry<=starts or e.event_status in ('completed','cancelled')
   or not exists(select from event_gates where event_id=ev and gate_id=(args->>'gateId')::uuid and is_active)
   then raise exception 'unavailable'; end if;
  insert into event_guests(event_id,guest_name,guest_email,guest_phone)
   values(ev,args->>'guest',args->>'email',args->>'phone') returning guest_id into gid;
  insert into invitations(guest_id,event_id,invited_by,invitation_status,invitation_token)
   values(gid,ev,actor,'draft',args->>'digest') returning invitation_id into inv;
  insert into guest_access(invitation_id,gate_id,code_hash,closes_at,expires_at)
   values(inv,(args->>'gateId')::uuid,args->>'digest',deadline,expiry);
 else raise exception 'unavailable'; end if;
 insert into audit_logs(user_id,action,entity_name,entity_id) values(actor,'guest_'||op,'invitations',inv);
 return jsonb_build_object('invitationId',inv,'guestId',gid);
end $$;

create function public.guest_reply(digest text, reply text, new_pass text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare a guest_access; info jsonb; answer text; frozen boolean;
begin
 select * into a from guest_access where code_hash=digest and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'missing'; end if;
 select jsonb_build_object('title',e.event_name,'guest',g.guest_name,'venue',coalesce(e.venue,''),
  'town',coalesce(e.district,''),'gate',t.gate_name,'startsAt',(e.event_date+e.start_time) at time zone 'Asia/Colombo',
  'closesAt',a.closes_at) into info
 from invitations i join events e using(event_id) join event_guests g using(event_id,guest_id)
 join event_gates t using(event_id)
 where i.invitation_id=a.invitation_id and i.invitation_status<>'cancelled' and e.event_visibility='private'
 and e.event_status not in ('cancelled','completed') and t.gate_id=a.gate_id and t.is_active and e.start_time is not null;
 if not found then raise exception 'missing'; end if;
 select case response when 'attending' then 'yes' when 'declined' then 'no' end into answer
 from rsvp_responses where invitation_id=a.invitation_id;
 frozen:=a.admitted_at is not null or now()>=a.closes_at or now()>=(info->>'startsAt')::timestamptz;
 if reply is not null and not frozen and reply is distinct from answer then
  if reply not in ('yes','no') then raise exception 'unavailable'; end if;
  insert into rsvp_responses(invitation_id,response,number_of_attendees)
   values(a.invitation_id,case reply when 'yes' then 'attending' else 'declined' end,case reply when 'yes' then 1 else 0 end)
   on conflict(invitation_id) do update set response=excluded.response,number_of_attendees=excluded.number_of_attendees,responded_at=now();
  update invitations set invitation_status='responded' where invitation_id=a.invitation_id;
  update guest_access set pass=case when reply='yes' then new_pass end where invitation_id=a.invitation_id returning * into a;
  answer:=reply;
 end if;
 return jsonb_build_object('details',info,'answer',answer,'pass',case when a.admitted_at is null then a.pass end,
 'closed',frozen,'used',a.admitted_at is not null);
end $$;

create function public.guest_admit(actor uuid,ev uuid,gate uuid,entry_pass text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare inv uuid;
begin
 if not exists(select from gate_assignments ga join staff_profiles s using(staff_id)
 join users u using(user_id) join user_roles ur using(user_id) join roles r using(role_id)
 where s.user_id=actor and s.staff_status='active' and u.account_status='active' and r.role_name='gate_staff'
 and ga.gate_id=gate and ga.assignment_status in ('active','assigned')) then raise exception 'forbidden'; end if;
 update guest_access a set admitted_at=now(),admitted_by=actor from invitations i
 join events e using(event_id) join event_gates t using(event_id) join rsvp_responses r using(invitation_id)
 join event_guests g using(event_id,guest_id)
 where a.invitation_id=i.invitation_id and i.event_id=ev and a.gate_id=gate and t.gate_id=gate and t.is_active
 and e.event_visibility='private' and e.event_status in ('confirmed','in_progress')
 and (now() at time zone 'Asia/Colombo')::date>=e.event_date
 and i.invitation_status='responded' and r.response='attending' and a.pass=entry_pass
 and a.admitted_at is null and a.revoked_at is null and a.expires_at>now() returning a.invitation_id into inv;
 if not found then return false; end if;
 insert into audit_logs(user_id,action,entity_name,entity_id) values(actor,'guest_admitted','invitations',inv);
 return true;
end $$;
revoke execute on function guest_manage,guest_reply,guest_admit from public,anon,authenticated;
grant execute on function guest_manage,guest_reply,guest_admit to service_role;
commit;
