-- Backend only. Apply after the team's 001-009 and the payment, guest and gate migrations.
begin;
grant usage on schema public to service_role;
grant select on public.users, public.roles, public.user_roles, public.role_permissions,
 public.permissions,public.payment_release_decisions,public.service_categories, public.clients, public.staff_profiles, public.vendors, public.events,
 public.bookings, public.packages, public.event_vendor_assignments, public.disputes,
 public.event_gates, public.gate_assignments, public.ticket_orders, public.ticket_order_items,
 public.ticket_tiers, public.tickets, public.ticket_checkins, public.incidents,
 public.event_guests, public.invitations, public.rsvp_responses, public.payment_dues,
 public.payments, public.payment_attempts, public.receipts, public.payment_milestones,
 public.payout_accounts, public.payouts, public.refunds to service_role;
grant select (provider_event_id) on public.payment_webhook_events to service_role;
grant insert on public.event_guests, public.invitations, public.rsvp_responses, public.ticket_checkins,
 public.incidents, public.incident_timeline, public.audit_logs, public.payment_attempts,
 public.payment_webhook_events, public.payment_dues, public.payments, public.receipts,
 public.payment_milestones, public.payment_release_decisions, public.payout_accounts,
 public.payouts, public.refunds to service_role;
grant update (payment_status, provider_payment_id, paid_at) on public.payments to service_role;
grant update (due_status) on public.payment_dues to service_role;
grant update (attempt_status) on public.payment_attempts to service_role;
grant update (milestone_status) on public.payment_milestones to service_role;
grant update (approved_by,refund_status,gateway_reference,processed_at) on public.refunds to service_role;
grant update (ticket_status) on public.tickets to service_role;
grant update (invitation_status) on public.invitations to service_role;
grant update (response,number_of_attendees,responded_at) on public.rsvp_responses to service_role;
-- PostgreSQL row locks require UPDATE on at least one column of each locked relation.
grant update (event_id) on public.events to service_role;
grant update (booking_id) on public.bookings to service_role;
grant update (package_id) on public.packages to service_role;
grant update (event_vendor_assignment_id) on public.event_vendor_assignments to service_role;
grant update (payout_account_id) on public.payout_accounts to service_role;
grant update (ticket_order_id) on public.ticket_orders to service_role;
grant update (order_item_id) on public.ticket_order_items to service_role;
create or replace view public.pay_finance with(security_invoker=true) as
 select s.*,u.full_name customer from public.pay_stages s join public.events e using(event_id)
 join public.clients c using(client_id) join public.users u on u.user_id=c.user_id
 where s.payout_id is not null;
revoke all on public.pay_finance from public,anon,authenticated;
grant select on public.pay_finance to service_role;
commit;
