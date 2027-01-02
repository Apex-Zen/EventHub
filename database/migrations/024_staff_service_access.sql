-- Server-only permissions for the invoker-rights staff_event RPC and staff routes.
begin;
grant usage on schema public to service_role;
grant select on public.users, public.roles, public.user_roles, public.staff_profiles,
  public.events, public.event_staff_assignments, public.vendors, public.vendor_services,
  public.event_vendor_assignments, public.clients, public.audit_logs, public.incidents,
  public.event_guests, public.invitations, public.rsvp_responses, public.notifications to service_role;
grant update(full_name,phone,profile_image) on public.users to service_role;
-- Row locks require UPDATE on at least one column of each locked table.
grant update(staff_id) on public.staff_profiles to service_role;
grant update(user_role_id) on public.user_roles to service_role;
grant update(guest_id) on public.event_guests to service_role;
grant update(event_status) on public.events to service_role;
grant update(assignment_status) on public.event_staff_assignments to service_role;
grant insert on public.incidents, public.incident_timeline, public.notifications,
  public.audit_logs, public.event_guests, public.invitations to service_role;
grant update(is_read) on public.notifications to service_role;
grant update(invitation_status,sent_at) on public.invitations to service_role;
commit;
