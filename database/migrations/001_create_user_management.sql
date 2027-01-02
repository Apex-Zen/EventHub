-- ============================================================================
-- Migration 001: User Management, RBAC, Notifications & Audit Logs
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- ============================================================================
-- Note: Supabase Auth manages authentication credentials in auth.users.
--       Application tables reference auth.users(id) and never recreate auth tables.
--       event_staff_assignments is created in Migration 003 (depends on events).
-- ============================================================================

-- Enable UUID generation extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Reusable trigger function to keep updated_at current
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. users (shared application user table for all registered users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id    UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    email           VARCHAR(255) NOT NULL UNIQUE,
    full_name       VARCHAR(255) NOT NULL,
    phone           VARCHAR(50),
    profile_image   TEXT,
    account_status  VARCHAR(50) NOT NULL DEFAULT 'active'
                    CHECK (account_status IN ('pending', 'active', 'suspended', 'deactivated')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.users IS 'Shared application profile table for all registered EventHub users. Linked to Supabase auth.users via auth_user_id.';
COMMENT ON COLUMN public.users.auth_user_id IS 'References auth.users(id). Prevents duplicate auth accounts across roles.';

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_auth_user_id ON public.users(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users(account_status);

-- ----------------------------------------------------------------------------
-- 2. roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
    role_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_name       VARCHAR(100) NOT NULL UNIQUE,
    description     TEXT
);

COMMENT ON TABLE public.roles IS 'Application RBAC roles. Per system.txt, Event Manager is the main admin role (no separate Company Admin role).';

-- ----------------------------------------------------------------------------
-- 3. user_roles (many-to-many: users <-> roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_role_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    role_id         UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_roles_user_role UNIQUE (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON public.user_roles(role_id);

-- ----------------------------------------------------------------------------
-- 4. permissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permissions (
    permission_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_name VARCHAR(150) NOT NULL UNIQUE,
    description     TEXT
);

-- ----------------------------------------------------------------------------
-- 5. role_permissions (many-to-many: roles <-> permissions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_permissions (
    role_permission_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id             UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE CASCADE ON UPDATE CASCADE,
    permission_id       UUID NOT NULL REFERENCES public.permissions(permission_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT uq_role_permissions_role_perm UNIQUE (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON public.role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id ON public.role_permissions(permission_id);

-- ----------------------------------------------------------------------------
-- 6. clients (1:0..1 extension profile for client users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clients (
    client_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    district        VARCHAR(100),
    address         TEXT
);

CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_clients_district ON public.clients(district);

-- ----------------------------------------------------------------------------
-- 7. staff_profiles (1:0..1 extension profile for internal staff users)
--    Job titles (e.g., Finance Officer, Operations Coordinator) are stored
--    separately from RBAC roles per system.txt.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_profiles (
    staff_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    job_title       VARCHAR(150) NOT NULL,
    department      VARCHAR(150),
    staff_status    VARCHAR(50) NOT NULL DEFAULT 'active'
                    CHECK (staff_status IN ('active', 'on_leave', 'suspended', 'inactive'))
);

COMMENT ON TABLE public.staff_profiles IS 'Stores internal staff metadata such as job_title and department, separate from application roles.';

CREATE INDEX IF NOT EXISTS idx_staff_profiles_user_id ON public.staff_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_status ON public.staff_profiles(staff_status);

-- ----------------------------------------------------------------------------
-- 8. staff_invitations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_invitations (
    invitation_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invited_by          UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    email               VARCHAR(255) NOT NULL,
    role_id             UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    invitation_status   VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (invitation_status IN ('pending', 'accepted', 'expired', 'revoked')),
    expires_at          TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_invitations_email ON public.staff_invitations(email);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_status ON public.staff_invitations(invitation_status);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_invited_by ON public.staff_invitations(invited_by);

-- ----------------------------------------------------------------------------
-- 9. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    notification_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    title               VARCHAR(255) NOT NULL,
    message             TEXT NOT NULL,
    notification_type   VARCHAR(100) NOT NULL,
    is_read             BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. notification_preferences
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
    preference_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    notification_type   VARCHAR(100) NOT NULL,
    email_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_notification_prefs_user_type UNIQUE (user_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_notification_preferences_user_id ON public.notification_preferences(user_id);

-- ----------------------------------------------------------------------------
-- 11. audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    audit_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    action          VARCHAR(150) NOT NULL,
    entity_name     VARCHAR(150) NOT NULL,
    entity_id       UUID,
    details         JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_name, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
