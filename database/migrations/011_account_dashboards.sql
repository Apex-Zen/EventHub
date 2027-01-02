-- Each aggregate is scoped by the signed-in user's own role profile.
create or replace function public.account_dashboard(p_role text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner_id uuid;
  profile_id uuid;
  today date := (now() at time zone 'Asia/Colombo')::date;
begin
  select u.user_id into strict owner_id
    from public.users u join public.user_roles ur using(user_id) join public.roles r using(role_id)
    where u.auth_user_id = auth.uid() and u.account_status = 'active' and r.role_name = p_role;

  if p_role = 'client' then
    select client_id into strict profile_id from public.clients where user_id = owner_id;
    return jsonb_build_object(
      'events', coalesce((select jsonb_agg(jsonb_build_object(
        'id',event_id,'title',event_name,'subtitle',concat_ws(' · ',event_date,venue,district),
        'eventDate',event_date,'statusText',event_status,'isDraft',event_status='draft',
        'tabCategory',case when event_status='draft' then 'drafts'
          when event_status='cancelled' then 'cancelled'
          when event_status='completed' or event_date < today then 'past' else 'upcoming' end
      ) order by event_date,event_id) from public.events where client_id=profile_id),'[]'),
      'bookingCounts',coalesce((select jsonb_object_agg(booking_status,n) from (
        select booking_status,count(*) n from public.bookings where client_id=profile_id group by booking_status
      ) counts),'{}')
    );
  elsif p_role = 'vendor' then
    select vendor_id into strict profile_id from public.vendors where user_id = owner_id;
    return jsonb_build_object(
      'profile',(select to_jsonb(v) || jsonb_build_object('category',c.category_name)
        from public.vendors v join public.service_categories c using(category_id) where vendor_id=profile_id),
      'services',coalesce((select jsonb_agg(s order by service_name) from public.vendor_services s where vendor_id=profile_id),'[]'),
      'portfolio',coalesce((select jsonb_agg(p) from public.vendor_portfolio p where vendor_id=profile_id),'[]'),
      'availability',coalesce((select jsonb_agg(a order by available_date) from public.vendor_availability a
        where vendor_id=profile_id and available_date>=today),'[]'),
      'reviews',coalesce((select jsonb_agg(r order by created_at desc) from
        (select review_id,rating,comment,created_at from public.reviews where vendor_id=profile_id order by created_at desc limit 10) r),'[]'),
      'assignments',coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.event_vendor_assignment_id,'eventName',e.event_name,'date',e.event_date,'status',a.assignment_status
      ) order by e.event_date) from public.event_vendor_assignments a join public.events e using(event_id)
        where a.vendor_id=profile_id and e.event_date>=today and a.assignment_status<>'cancelled'),'[]'),
      'pendingRequests',(select count(*) from public.package_requests where vendor_id=profile_id
        and request_status='pending' and (response_deadline is null or response_deadline>now())),
      'paidThisMonth',coalesce((select sum(p.amount - p.commission_amount)
        from public.payouts p join public.payout_accounts pa using(payout_account_id)
        where pa.vendor_id=profile_id and p.payout_status='transferred'
          and date_trunc('month',p.transferred_at at time zone 'Asia/Colombo')=date_trunc('month',today::timestamp)),0),
      'pendingPayouts',coalesce((select sum(p.amount - p.commission_amount)
        from public.payouts p join public.payout_accounts pa using(payout_account_id)
        where pa.vendor_id=profile_id and p.payout_status in ('pending','processing')),0),
      'heldInEscrow',coalesce((select sum(m.amount) from public.payment_milestones m
        join public.event_vendor_assignments a using(event_vendor_assignment_id)
        where a.vendor_id=profile_id and m.milestone_status='held'),0)
    );
  end if;
  raise insufficient_privilege;
end $$;
revoke all on function public.account_dashboard(text) from public, anon;
grant execute on function public.account_dashboard(text) to authenticated;
