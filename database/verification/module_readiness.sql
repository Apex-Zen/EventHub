-- Read-only metadata check for the database maintainer. Does not fetch application rows.
with required(name) as (values ('pay_bookings'),('pay_history'),('pay_totals'),('pay_statistics'),
 ('pay_stages'),('guest_access'),('scanner_links'),('scanner_refusals'),('scanner_activity'),('scanner_assignments'),
 ('payments'),('bookings'),('payment_dues'),('payouts'),('event_guests'),('invitations'),('gate_assignments'),('ticket_checkins'))
select name, to_regclass('public.'||name) is not null as installed,
 coalesce(has_table_privilege('service_role',to_regclass('public.'||name),'SELECT'),false) as backend_readable
from required order by name;

with required(name) as (values ('pay_start'),('pay_notify'),('pay_vendor'),('pay_refund'),
 ('guest_manage'),('guest_reply'),('guest_admit'),('scanner_run'))
select r.name,p.oid is not null as installed,
 coalesce(has_function_privilege('service_role',p.oid,'EXECUTE'),false) as backend_can_execute,
 coalesce(has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'),false) as unexpected_browser_access
from required r left join pg_proc p on p.proname=r.name and p.pronamespace='public'::regnamespace
order by r.name;
