-- Migration 010: Reproduce Phase 00 read access after migration 009.
-- Only the category catalog is shared with anonymous visitors.
GRANT SELECT ON TABLE public.service_categories TO anon, authenticated;

-- Session identity, role and profile lookups remain subject to RLS.
GRANT SELECT ON TABLE
    public.users,
    public.roles,
    public.user_roles,
    public.vendors,
    public.vendor_services,
    public.clients,
    public.staff_profiles
TO authenticated;
