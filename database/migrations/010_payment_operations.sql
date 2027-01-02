-- Apply once after 009. Service-only views and invoker RPCs.
begin;
alter table payments add column checkout_key uuid, add column initiated_at timestamptz default now(),
 add column vat_bps integer default 0 check(vat_bps between 0 and 10000),
 add column fee_bps integer default 0 check(fee_bps between 0 and 10000);
alter table receipts add column payment_snapshot jsonb;
alter table refunds add column gateway_reference text;
create unique index payment_checkout_once on payments(payer_user_id,checkout_key) where checkout_key is not null;
create unique index payment_gateway_once on payments(provider_payment_id) where provider='payhere_sandbox' and provider_payment_id is not null;
create unique index payment_open_once on payments(due_id) where provider='payhere_sandbox' and payment_status in ('pending','processing','succeeded','held');

-- The existing owner policies do not constrain approval or activation fields.
create policy payment_request_only on refunds as restrictive for insert to authenticated
 with check (refund_status='requested' and approved_by is null and processed_at is null and gateway_reference is null);
create policy payment_account_review on payout_accounts as restrictive for insert to authenticated
 with check (not is_active);
create policy payment_account_protect on payout_accounts as restrictive for update to authenticated
 using (not is_active) with check (not is_active);
-- A bank processor can only update a queued transfer, never originate a release.
create policy payment_queue_only on payouts as restrictive for insert to authenticated with check(false);

create function pay_protect_transfer() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if (new.milestone_id,new.amount,new.commission_amount,new.approved_by,new.payout_account_id,new.payout_id)
 is distinct from (old.milestone_id,old.amount,old.commission_amount,old.approved_by,old.payout_account_id,old.payout_id)
 then raise exception 'immutable payout'; end if;
 return new;
end $$;
create trigger pay_preserve_release before update on payouts for each row execute function pay_protect_transfer();

create view pay_bookings with (security_invoker=true) as
select b.booking_id,b.booking_number,b.booking_status,b.package_id,c.user_id,e.event_id,e.event_name,e.event_date,e.event_status,
 k.total_amount,round(k.total_amount*.2,2) deposit,k.total_amount-round(k.total_amount*.2,2) balance,
 t.paid,k.total_amount-t.paid outstanding,
 (select jsonb_agg(to_jsonb(d) order by due_type) from payment_dues d where d.package_id=k.package_id) dues
from bookings b join packages k using(package_id) join events e on e.event_id=k.event_id and e.client_id=b.client_id
join clients c on c.client_id=b.client_id
cross join lateral (select coalesce(sum(p.amount),0) paid from payments p join payment_dues d using(due_id)
 where d.package_id=k.package_id and d.due_type in ('deposit_20','balance_80') and p.payment_status in ('succeeded','held')) t;

create view pay_history with (security_invoker=true) as
select h.*,p.provider,p.payment_id,p.provider_payment_id,p.payment_status,p.initiated_at,p.amount,p.currency,p.paid_at,
 d.due_type,d.due_date,r.receipt_number,
 (select jsonb_agg(jsonb_build_object('status',f.refund_status,'amount',f.amount)) from refunds f where f.payment_id=p.payment_id) refunds
from payments p join payment_dues d using(due_id) join pay_bookings h using(package_id)
left join receipts r using(payment_id) where p.payer_user_id=h.user_id;

create view pay_stages with (security_invoker=true) as
select a.event_id,e.event_name,sc.category_name,v.user_id,v.business_name,a.vendor_id,a.agreed_price,m.*,p.payout_id,p.payout_status,
 (select max(decided_at) from payment_release_decisions where milestone_id=m.milestone_id and decision='approved') queued_at,
 p.transferred_at,p.commission_amount,p.amount net,p.approved_by,
 case when p.payout_status='failed' then 'failed' else m.milestone_status end display_status
from event_vendor_assignments a join events e using(event_id) join vendors v using(vendor_id)
join service_categories sc on sc.category_id=v.category_id
join payment_milestones m using(event_vendor_assignment_id) left join payouts p using(milestone_id);

create view pay_totals with (security_invoker=true) as
select user_id,sum(amount) gross,coalesce(sum(commission_amount),0) commission,
 coalesce(sum(net) filter(where payout_status='transferred'),0) transferred,
 coalesce(sum(amount) filter(where milestone_status='held'),0) held,
 coalesce(sum(amount) filter(where milestone_status='released'),0) released,
 sum(amount)-coalesce(sum(commission_amount),0)-coalesce(sum(net) filter(where payout_status='transferred'),0) outstanding
from pay_stages where milestone_status<>'cancelled' group by user_id;

create view pay_statistics with (security_invoker=true) as
select payment_status,count(*) transactions,sum(amount) amount from pay_history where currency='LKR' group by payment_status;

create function pay_start(actor uuid, booking uuid, stage text, token uuid, retry uuid, vat int, fee int)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare h pay_bookings; d payment_dues; p payments; expected numeric; old payments;
begin
 if retry is not null then
  select * into old from payments where payment_id=retry and payer_user_id=actor and provider='payhere_sandbox';
  if old.payment_status is null or old.payment_status not in ('failed','cancelled') then raise exception 'conflict'; end if;
  select booking_id,due_type into booking,stage from pay_history where payment_id=retry;
 end if;
 perform 1 from bookings b join packages k using(package_id) where b.booking_id=booking and k.package_status in ('approved','booked') for update of b,k;
 if not found then raise exception 'unavailable'; end if;
 select * into h from pay_bookings where booking_id=booking and user_id=actor;
 if not found then raise exception 'missing'; end if;
 if h.event_status='cancelled' or h.booking_status in ('cancelled','disputed') or stage not in ('deposit_20','balance_80') then raise exception 'conflict'; end if;
 expected:=case stage when 'deposit_20' then h.deposit else h.balance end;
 if expected<=0 or expected>h.outstanding or (stage='balance_80' and (h.paid<>h.deposit or not exists
 (select from pay_history where booking_id=booking and due_type='deposit_20' and payment_status in ('held','succeeded') and amount=h.deposit)))
 or (stage='deposit_20' and h.paid<>0) then raise exception 'conflict'; end if;
 if (select count(*) from payment_dues where package_id=h.package_id and due_type=stage)>1 then raise exception 'ambiguous'; end if;
 select * into d from payment_dues where package_id=h.package_id and due_type=stage for update;
 if not found then
  insert into payment_dues(package_id,due_type,amount,due_date) values(h.package_id,stage,expected,
   case stage when 'deposit_20' then now() else h.event_date::timestamp at time zone 'Asia/Colombo' end) returning * into d;
 end if;
 if stage='deposit_20' and not exists(select from payment_dues where package_id=h.package_id and due_type='balance_80') then
  insert into payment_dues(package_id,due_type,amount,due_date) values(h.package_id,'balance_80',h.balance,h.event_date::timestamp at time zone 'Asia/Colombo');
 end if;
 if d.amount<>expected or d.due_status not in ('pending','overdue') then raise exception 'conflict'; end if;
 select * into p from payments where payer_user_id=actor and checkout_key=token;
 if found then
  if p.due_id<>d.due_id or p.payment_status<>'pending' or p.amount<>expected then raise exception 'conflict'; end if;
 else
  if exists(select from payments where due_id=d.due_id and payment_status in ('processing','pending','succeeded','held')) then raise exception 'conflict'; end if;
  insert into payments(due_id,payer_user_id,provider,amount,checkout_key,vat_bps,fee_bps)
  values(d.due_id,actor,'payhere_sandbox',expected,token,vat,fee) returning * into p;
  insert into payment_attempts(payment_id,attempt_number,attempt_status) values(p.payment_id,1,'initiated');
  insert into audit_logs(user_id,action,entity_name,entity_id,details) values(actor,'checkout','payments',p.payment_id,jsonb_build_object('retry',retry));
 end if;
 return jsonb_build_object('order_id',p.payment_id,'amount',p.amount::text,'items',h.booking_number||' '||stage);
end $$;

create function pay_notify(ord uuid, txn text, gross numeric, code text)
returns text language plpgsql set search_path=public,pg_temp as $$
declare p payments; h pay_bookings; d payment_dues; target text; fee numeric; ev uuid;
begin
 select k.event_id into ev from payments x join payment_dues y using(due_id) join packages k using(package_id) where x.payment_id=ord;
 perform 1 from events where event_id=ev for update;
 perform 1 from bookings b join packages k using(package_id) join payment_dues y using(package_id)
 join payments x using(due_id) where x.payment_id=ord for update of b,k;
 select * into p from payments where payment_id=ord and provider='payhere_sandbox' and currency='LKR' and amount=gross for update;
 if not found then raise exception 'mismatch'; end if;
 select * into d from payment_dues where due_id=p.due_id for update;
 select * into h from pay_bookings where package_id=d.package_id and user_id=p.payer_user_id;
 target:=case code when '2' then 'succeeded' when '0' then 'processing' when '-1' then 'cancelled' when '-2' then 'failed' when '-3' then 'refunded' end;
 insert into payment_webhook_events(provider,provider_event_id,event_type,payload,processed_at)
 values(p.provider,'ph:'||ord||':'||code,target,jsonb_build_object('order',ord,'transaction',txn,'amount',gross),now())
 on conflict do nothing;
 if not found then return 'duplicate'; end if;
 if p.payment_status in ('succeeded','refunded','held') and code<>'-3' then return 'ignored'; end if;
 if code='-3' then
  if p.provider_payment_id is not null and p.provider_payment_id<>txn then raise exception 'mismatch'; end if;
  if p.payment_status not in ('succeeded','held','refunded') then
   insert into audit_logs(action,entity_name,entity_id) values('review_chargeback','payments',ord);
   return 'review';
  end if;
  if p.payment_status='refunded' then return 'ignored'; end if;
  update payment_dues set due_status='cancelled' where due_id=p.due_id;
 elsif code='2' then
  if exists(select from payment_webhook_events where provider_event_id='ph:'||ord||':-3')
   or h.booking_id is null or h.event_status='cancelled' or h.booking_status in ('cancelled','disputed') or gross>h.outstanding or d.amount<>gross
   or gross<>(case when d.due_type='deposit_20' then h.deposit else h.balance end)
   or d.due_status not in ('pending','overdue') or p.payment_status not in ('pending','processing')
   or (d.due_type='balance_80' and h.paid<>h.deposit) then
    insert into audit_logs(action,entity_name,entity_id) values('review_late_capture','payments',ord);
    return 'review';
  end if;
  update payment_dues set due_status='paid' where due_id=p.due_id;
  fee:=round(gross*p.fee_bps/10000,2);
  insert into receipts(payment_id,receipt_number,payment_snapshot) values(ord,'EH-'||ord,
   jsonb_build_object('Customer',(select full_name from users where user_id=h.user_id),'Event',h.event_name,
   'Booking',h.booking_number,'Transaction',txn,'Paid at',now(),'Type',d.due_type,'Total LKR',h.total_amount,
   'Paid LKR',gross,'Remaining LKR',h.outstanding-gross,'VAT included',gross-fee-round((gross-fee)*10000/(10000+p.vat_bps),2),
   'Service fee',fee,'Status',target));
 elsif p.payment_status not in ('pending','processing') then return 'ignored';
 end if;
 update payments set payment_status=target,provider_payment_id=case when code='2' then txn else provider_payment_id end,
 paid_at=case when code='2' then now() else paid_at end where payment_id=ord;
 if code<>'-3' then update payment_attempts set attempt_status=target where payment_id=ord; end if;
 insert into audit_logs(action,entity_name,entity_id) values('payhere_'||code,'payments',ord);
 return target;
end $$;

create function pay_vendor(actor uuid, item uuid, op text, rate int, schedule int[])
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare a event_vendor_assignments; m payment_milestones; ev uuid; i int; part numeric; used numeric:=0; available numeric; acct uuid; commission numeric;
begin
 select event_id into ev from event_vendor_assignments where event_vendor_assignment_id=
 case when op='schedule' then item else (select event_vendor_assignment_id from payment_milestones where milestone_id=item) end;
 perform 1 from events where event_id=ev and event_status<>'cancelled' for update;
 if not found then raise exception 'event'; end if;
 select * into a from event_vendor_assignments where event_id=ev and assignment_status in ('confirmed','in_progress','completed')
 and event_vendor_assignment_id=case when op='schedule' then item else (select event_vendor_assignment_id from payment_milestones where milestone_id=item) end for update;
 if not found then raise exception 'missing'; end if;
 if rate not between 0 and 10000 then raise exception 'rate'; end if;
 if op='schedule' then
  if cardinality(schedule)<>3 or (select sum(x) from unnest(schedule) x)<>100 or exists(select from payment_milestones where event_vendor_assignment_id=item)
  then raise exception 'schedule'; end if;
  for i in 1..3 loop
   part:=case when i=3 then a.agreed_price-used else round(a.agreed_price*schedule[i]/100,2) end;
   if part<=0 then raise exception 'amount'; end if;
   insert into payment_milestones(event_vendor_assignment_id,milestone_name,percentage,amount,milestone_status)
   values(item,(array['Confirmation','Preparation','Completion'])[i],schedule[i],part,'held');
   used:=used+part;
  end loop;
 else
  select * into m from payment_milestones where milestone_id=item and event_vendor_assignment_id=a.event_vendor_assignment_id for update;
  if not found then raise exception 'missing'; end if;
  if not (select sum(percentage)=100 and sum(amount)=a.agreed_price from payment_milestones
   where event_vendor_assignment_id=a.event_vendor_assignment_id and milestone_status<>'cancelled') then raise exception 'schedule'; end if;
  if op='approve' and m.milestone_status in ('held','eligible','pending') then
   insert into payment_release_decisions(milestone_id,officer_id,decision) values(item,actor,'approved');
   update payment_milestones set milestone_status='approved' where milestone_id=item;
  elsif op='release' and m.milestone_status='approved' then
   select coalesce(sum(amount),0) into available from pay_history h where event_id=ev and currency='LKR' and payment_status in ('succeeded','held')
    and due_type in ('deposit_20','balance_80') and booking_status not in ('cancelled','disputed')
    and not exists(select from public.refunds f where f.payment_id=h.payment_id and refund_status not in ('failed','rejected'));
   if exists(select from pay_history where event_id=ev and payment_status='refunded' and due_type='deposit_20') or available < m.amount+(select coalesce(sum(amount),0) from pay_stages where event_id=ev and (milestone_status='released' or payout_id is not null))
    or exists(select from disputes where event_id=ev and dispute_status in ('open','investigating','awaiting_response')) then raise exception 'funds'; end if;
   select payout_account_id into strict acct from payout_accounts where vendor_id=a.vendor_id and is_active for update;
   commission:=round(m.amount*rate/10000,2);
   insert into payouts(milestone_id,payout_account_id,approved_by,amount,commission_amount,payout_status)
   values(item,acct,actor,m.amount-commission,commission,'pending');
   update payment_milestones set milestone_status='released' where milestone_id=item;
  else raise exception 'state'; end if;
 end if;
 insert into audit_logs(user_id,action,entity_name,entity_id,details) values(actor,op,'payment_milestones',item,jsonb_build_object('gross',m.amount,'commission',commission));
 return jsonb_build_object('action',op,'id',item);
end $$;

create function pay_refund(actor uuid, ord uuid, reason_text text, result text, ref text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare ev uuid; p payments; r refunds;
begin
 select event_id into ev from pay_history where payment_id=ord;
 perform 1 from events where event_id=ev for update;
 select * into p from payments where payment_id=ord and payment_status='succeeded' and provider='payhere_sandbox' for update;
 if not found or ev is null then raise exception 'missing'; end if;
 if result='approved' then
  if exists(select from refunds where payment_id=ord and refund_status='requested' and amount<>p.amount)
   then raise exception 'partial refund requires review'; end if;
  if exists(select from pay_stages where event_id=ev and (milestone_status='released' or payout_id is not null))
   or exists(select from refunds where payment_id=ord and refund_status not in ('requested','failed','rejected'))
   then raise exception 'reserved'; end if;
  update refunds set approved_by=actor,refund_status=result where payment_id=ord and refund_status='requested' and amount=p.amount returning * into r;
  if not found then
   insert into refunds(payment_id,requested_by,approved_by,amount,reason,refund_status)
    values(ord,actor,actor,p.amount,reason_text,result) returning * into r;
  end if;
 else
  update refunds set refund_status=result,gateway_reference=ref,processed_at=now()
   where payment_id=ord and approved_by=actor and refund_status='approved' and result in ('processed','failed') returning * into r;
  if not found then raise exception 'state'; end if;
  if result='processed' then
   update payments set payment_status='refunded' where payment_id=ord;
   update payment_dues set due_status='cancelled' where due_id=p.due_id;
  end if;
 end if;
 insert into audit_logs(user_id,action,entity_name,entity_id) values(actor,'refund_'||result,'refunds',r.refund_id);
 return jsonb_build_object('refundId',r.refund_id,'transaction',p.provider_payment_id,'status',result);
end $$;

revoke all on pay_history,pay_bookings,pay_stages,pay_totals,pay_statistics from public,anon,authenticated;
grant select on pay_history,pay_bookings,pay_stages,pay_totals,pay_statistics to service_role;
revoke execute on function pay_start,pay_notify,pay_vendor,pay_refund from public,anon,authenticated;
grant execute on function pay_start,pay_notify,pay_vendor,pay_refund to service_role;
commit;
