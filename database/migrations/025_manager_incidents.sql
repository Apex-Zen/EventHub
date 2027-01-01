begin;

alter table public.incidents
  add column severity text not null default 'Medium' check (severity in ('Low','Medium','High')),
  add column manager_version integer not null default 0,
  add column backup_assignment_id uuid references public.event_vendor_assignments(event_vendor_assignment_id) on delete set null;

-- Use the same eligibility rules when displaying and reserving a service.
create function public.incident_backups(eid uuid)
returns table(id uuid, vendor uuid, label text, price numeric)
language sql stable set search_path = public, pg_temp as $$
  select s.service_id,v.vendor_id,v.business_name || ' · ' || s.service_name,s.base_price
  from events e join vendor_availability a on a.available_date=e.event_date
  join vendors v using(vendor_id)
  join users u on u.user_id=v.user_id
  join vendor_services s on s.vendor_id=v.vendor_id
  where e.event_id=eid and e.event_status not in ('cancelled','completed')
    and a.availability_status='available' and v.verification_status='verified'
    and u.account_status='active' and s.is_active
    and not exists (select from vendor_blacklist_entries bl where bl.vendor_id=v.vendor_id)
    and not exists (
      select 1 from event_vendor_assignments x join events y on y.event_id=x.event_id
      where x.vendor_id=v.vendor_id and y.event_date=e.event_date
        and (x.assignment_status <> 'cancelled' or (y.event_id=eid and x.service_id=s.service_id))
    )
$$;
revoke all on function public.incident_backups(uuid) from public, anon, authenticated;

create function public.manager_incidents(actor uuid, op text, target uuid default null,
  expected integer default null, note text default null, service uuid default null, quoted numeric default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  item incidents%rowtype;
  ev events%rowtype;
  candidate record;
  entry text;
begin
  if not exists (
    select 1 from users u join user_roles ur using(user_id) join roles r using(role_id)
    where u.user_id=actor and u.account_status='active' and r.role_name='event_manager'
      and (select count(distinct p.permission_name) from role_permissions rp
        join permissions p using(permission_id) where rp.role_id=r.role_id
        and p.permission_name in ('events.manage_all','incidents.manage'))=2
  ) then raise insufficient_privilege; end if;

  if op='list' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.incident_id,'title',i.incident_type,'description',i.description,
      'event',e.event_name,'eventId',e.event_id,'date',e.event_date,
      'version',i.manager_version,'reportedBy',u.full_name,'time',i.created_at,
      'severity',case when i.incident_status='escalated' then 'High' else i.severity end,
      'status',case when i.incident_status in ('resolved','closed') then 'Resolved' else 'Open' end,
      'contacts',coalesce((select jsonb_agg(distinct jsonb_build_object('name',v.business_name,'phone',vu.phone))
        from event_vendor_assignments x join vendors v using(vendor_id) join users vu using(user_id)
        where x.event_id=i.event_id and x.assignment_status <> 'cancelled' and vu.phone is not null),'[]'),
      'timeline',coalesce((select jsonb_agg(jsonb_build_object('id',t.timeline_id,'by',tu.full_name,
        'time',t.created_at,'action',t.action,'notes',t.notes) order by t.created_at,t.timeline_id)
        from incident_timeline t join users tu using(user_id) where t.incident_id=i.incident_id),'[]'),
      'backups',case when i.backup_assignment_id is null and i.incident_status not in ('resolved','closed')
        then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'label',b.label,'price',b.price)
          order by b.label) from incident_backups(i.event_id) b),'[]') else '[]'::jsonb end
    ) order by i.created_at desc,i.incident_id)
    from incidents i join events e using(event_id) join users u on u.user_id=i.reported_by),'[]');
  end if;

  select * into strict item from incidents where incident_id=target for update;
  if item.manager_version is distinct from expected or item.incident_status in ('resolved','closed')
    then raise exception 'Incident changed' using errcode='40001'; end if;
  select * into strict ev from events where event_id=item.event_id for update;
  case op
    when 'backup' then
      perform 1 from vendor_services where service_id=service for share;
      select * into candidate from incident_backups(item.event_id) where id=service;
      if not found or candidate.price is distinct from quoted or item.backup_assignment_id is not null then
        raise exception 'Unavailable' using errcode='40001';
      end if;
      update vendor_availability set availability_status='reserved'
        where vendor_id=candidate.vendor and available_date=ev.event_date and availability_status='available';
      if not found then raise exception 'Unavailable' using errcode='40001'; end if;
      insert into event_vendor_assignments(event_id,vendor_id,service_id,agreed_price,assignment_status)
        values(item.event_id,candidate.vendor,service,candidate.price,'pending')
        returning event_vendor_assignment_id into item.backup_assignment_id;
      entry:='Backup requested';
      note:=candidate.label || ' (pending confirmation)' || coalesce(' — ' || note,'');
    when 'update' then
      if nullif(trim(note),'') is null then raise invalid_parameter_value; end if;
      entry:='Manager update';
    when 'escalate' then entry:='Escalated';
    when 'resolve' then entry:='Resolved';
    else raise invalid_parameter_value;
  end case;

  update incidents set manager_version=manager_version+1,assigned_to=actor,
    backup_assignment_id=item.backup_assignment_id,
    incident_status=case when op='resolve' then 'resolved'
      when op='escalate' or incident_status='escalated' then 'escalated' else 'in_progress' end,
    severity=case when op='escalate' then 'High' else severity end
    where incident_id=target;
  insert into incident_timeline(incident_id,user_id,action,notes) values(target,actor,entry,note);
  if op <> 'resolve' then
    insert into notifications(user_id,title,message,notification_type)
      select user_id,entry,concat_ws(' · ',ev.event_name,item.incident_type,note),'incident_update'
      from clients where client_id=ev.client_id;
  end if;
  return jsonb_build_object('id',target);
end $$;
revoke all on function public.manager_incidents(uuid,text,uuid,integer,text,uuid,numeric) from public, anon, authenticated;
grant execute on function public.manager_incidents(uuid,text,uuid,integer,text,uuid,numeric) to service_role;
commit;
