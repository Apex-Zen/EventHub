begin;
-- Existing disputes may cover a whole event. Bind a vendor explicitly on first contact.
alter table public.disputes
 add column review_vendor uuid references public.vendors,
 add column manager_outcome text check(manager_outcome in ('refund','dismiss')),
 add column award numeric(12,2),
 add column manager_reason text,
 add column review_version integer not null default 0;

create function public.manager_reports(actor uuid, op text, target uuid default null,
 party uuid default null, expected integer default null, reason text default null,
 amount_lkr numeric default 0)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 d disputes%rowtype;
 recipient uuid;
 customer uuid;
 msg text;
 permission_required text;
begin
 permission_required:=case op when 'events' then 'events.manage_all' when 'audit' then 'audit_logs.view' else 'disputes.manage' end;
 if not exists(select from users u join user_roles ur using(user_id) join roles r using(role_id)
 join role_permissions rp using(role_id) join permissions p using(permission_id)
 where u.user_id=actor and u.account_status='active' and r.role_name='event_manager'
 and p.permission_name=permission_required) then raise insufficient_privilege; end if;

 if op='events' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',event_id,'code',scanner_code,'name',event_name,
 'date',event_date,'visibility',event_visibility) order by event_date desc,event_id) from events),'[]');
 elsif op='audit' then
 return coalesce((select jsonb_agg(jsonb_build_object(
 'id',a.audit_id,'time',a.created_at,'user',coalesce(u.full_name,'System / deleted user'),
 'role',(select string_agg(replace(r.role_name,'_',' '),', ') from roles r join user_roles ur using(role_id) where ur.user_id=a.user_id),
 'action',a.action,'record',coalesce(e.event_name,a.entity_name),'event',e.event_name,
 'detail',concat_ws(' · ',a.entity_name,a.entity_id),'ip',coalesce(a.details->>'ip_address',a.details->>'ip','—'))
 order by a.created_at desc,a.audit_id)
 from audit_logs a left join users u using(user_id)
 left join disputes ds on a.entity_name='disputes' and ds.dispute_id=a.entity_id
 left join incidents i on a.entity_name='incidents' and i.incident_id=a.entity_id
 left join pay_stages s on (a.entity_name='payment_milestones' and s.milestone_id=a.entity_id)
 or (a.entity_name='payouts' and s.payout_id=a.entity_id)
 left join events e on e.event_id=coalesce(ds.event_id,i.event_id,s.event_id,case when a.entity_name='events' then a.entity_id end)),'[]');
 elsif op='disputes' then
 return coalesce((select jsonb_agg(jsonb_build_object(
 'id',x.dispute_id,'event',e.event_name,'claim',x.description,'created',x.created_at,
 'version',x.review_version,'status',x.dispute_status,'outcome',x.manager_outcome,
 'reason',x.manager_reason,'amount',x.award,'by',u.full_name,
 'vendors',coalesce((select jsonb_agg(jsonb_build_object('id',v.vendor_id,'name',v.business_name,
 'held',coalesce((select sum(s.amount) from pay_stages s where s.vendor_id=v.vendor_id
 and s.event_id=x.event_id and s.percentage=30 and s.milestone_status='held' and s.payout_id is null),0),
 'response',(select notes from dispute_activity da where da.user_id=v.user_id and da.dispute_id=x.dispute_id order by created_at desc limit 1)) order by v.business_name)
 from vendors v where (x.review_vendor is null or x.review_vendor=v.vendor_id)
 and exists(select from event_vendor_assignments z where z.vendor_id=v.vendor_id and z.event_id=x.event_id)),'[]'),
 'request',(select notes from dispute_activity da where da.user_id=c.user_id and da.dispute_id=x.dispute_id order by created_at desc limit 1),
 'evidence',coalesce((select jsonb_agg(jsonb_build_object('id',evidence_id,'label',coalesce(description,'Evidence'),'url',evidence_url))
 from dispute_evidence de where de.dispute_id=x.dispute_id),'[]'))
 order by x.created_at,x.dispute_id) from disputes x join events e using(event_id)
 join clients c using(client_id) join users u on u.user_id=x.raised_by),'[]');
 end if;

 if op not in ('refund','dismiss','request') or nullif(trim(reason),'') is null or length(reason)>1500
 then raise invalid_parameter_value; end if;
 select * into strict d from disputes where dispute_id=target for update;
 if d.manager_outcome is not null or d.dispute_status in ('closed','resolved')
 or d.review_version is distinct from expected then raise exception 'Changed' using errcode='40001'; end if;
 select c.user_id into strict customer from events e join clients c using(client_id) where event_id=d.event_id for update of e;
 select v.user_id into strict recipient from vendors v where v.vendor_id=party
 and (d.review_vendor is null or party=d.review_vendor)
 and exists(select from event_vendor_assignments a where a.event_id=d.event_id and a.vendor_id=party);
 if op='refund' then
   perform 1 from payment_milestones m join event_vendor_assignments a using(event_vendor_assignment_id)
   where a.event_id=d.event_id and a.vendor_id=party and m.percentage=30 for update of m;
   if amount_lkr is null or amount_lkr<=0 or round(amount_lkr,2)<>amount_lkr or amount_lkr>
   (select coalesce(sum(s.amount),0) from pay_stages s where s.event_id=d.event_id and s.vendor_id=party
     and s.percentage=30 and s.milestone_status='held' and s.payout_id is null)
   or exists(select from disputes x where x.event_id=d.event_id and x.review_vendor=party
    and x.manager_outcome='refund' and x.dispute_status not in ('resolved','closed'))
   then raise invalid_parameter_value; end if;
 end if;
 msg:=case op when 'request' then 'More evidence requested' when 'refund' then 'Refund decision LKR '||amount_lkr||' pending finance processing'
 else 'Claim dismissed' end || ' — ' || trim(reason);
 -- Keep refund cases blocking release until finance settles them separately.
 update disputes set assigned_to=actor,review_vendor=party,review_version=review_version+1,
 manager_outcome=case when op<>'request' then op end,manager_reason=trim(reason),
 award=case when op='refund' then amount_lkr end,
 dispute_status=case op when 'dismiss' then 'resolved' when 'request' then 'awaiting_response' else 'investigating' end
 where dispute_id=target;
 insert into dispute_activity(dispute_id,user_id,activity_type,notes) values(target,actor,'manager_'||op,msg);
 insert into audit_logs(user_id,action,entity_name,entity_id) values(actor,'Dispute '||op,'disputes',target);
 insert into notifications(user_id,title,message,notification_type)
 select distinct uid,'Dispute update',msg,'dispute_update' from unnest(array[recipient,customer]) uid;
 return jsonb_build_object('id',target);
end $$;
revoke all on function public.manager_reports(uuid,text,uuid,uuid,integer,text,numeric) from public,anon,authenticated;
grant execute on function public.manager_reports(uuid,text,uuid,uuid,integer,text,numeric) to service_role;
commit;
