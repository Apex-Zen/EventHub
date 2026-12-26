-- Migration 014: server-only Vendor image operations. Requires 001, 002, 009, 013.
-- Apply as the trusted migration owner. Only the backend may supply the
-- verified Auth UUID. Each operation checks the current active Vendor link.
-- No table grants, policy changes or Storage provisioning.
BEGIN;

CREATE FUNCTION public.vendor_add_photo(p_auth uuid, p_vendor uuid, p_id uuid, p_key text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.vendor_portfolio (portfolio_id, vendor_id, image_url)
    SELECT p_id, v.vendor_id, p_key
    FROM public.vendors v
    JOIN public.users u ON u.user_id = v.user_id
    JOIN public.user_roles ur ON ur.user_id = u.user_id
    JOIN public.roles r ON r.role_id = ur.role_id
    WHERE u.auth_user_id = p_auth AND u.account_status = 'active'
      AND v.vendor_id = p_vendor AND r.role_name = 'vendor'
      AND p_key ~ ('^' || v.vendor_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]webp$');
    RETURN FOUND;
END;
$$;

CREATE FUNCTION public.vendor_delete_photo(p_auth uuid, p_vendor uuid, p_id uuid, p_key text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.vendor_portfolio AS photo
    USING public.vendors v
    JOIN public.users u ON u.user_id = v.user_id
    JOIN public.user_roles ur ON ur.user_id = u.user_id
    JOIN public.roles r ON r.role_id = ur.role_id
    WHERE u.auth_user_id = p_auth AND u.account_status = 'active'
      AND v.vendor_id = p_vendor AND r.role_name = 'vendor'
      AND photo.vendor_id = v.vendor_id AND photo.portfolio_id = p_id
      AND photo.image_url = p_key
      AND p_key ~ ('^' || v.vendor_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]webp$')
      AND NOT EXISTS (
          SELECT 1 FROM public.vendor_portfolio other
          WHERE other.image_url = p_key AND other.portfolio_id <> p_id
      );
    RETURN FOUND;
END;
$$;

CREATE FUNCTION public.vendor_replace_avatar(p_auth uuid, p_vendor uuid, p_previous text, p_key text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    -- Compare the previous key, including NULL, under the UPDATE row lock.
    UPDATE public.users AS u SET profile_image = p_key
    FROM public.vendors v
    JOIN public.user_roles ur ON ur.user_id = v.user_id
    JOIN public.roles r ON r.role_id = ur.role_id
    WHERE u.auth_user_id = p_auth AND u.account_status = 'active'
      AND u.user_id = v.user_id AND v.vendor_id = p_vendor AND r.role_name = 'vendor'
      AND u.profile_image IS NOT DISTINCT FROM p_previous
      AND p_key IS DISTINCT FROM p_previous
      AND p_key ~ ('^' || u.user_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]webp$');
    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION
    public.vendor_add_photo(uuid, uuid, uuid, text),
    public.vendor_delete_photo(uuid, uuid, uuid, text),
    public.vendor_replace_avatar(uuid, uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.vendor_add_photo(uuid, uuid, uuid, text),
    public.vendor_delete_photo(uuid, uuid, uuid, text),
    public.vendor_replace_avatar(uuid, uuid, text, text)
TO service_role;

-- Abort if default privileges or inherited grants defeat the boundary.
DO $$
DECLARE
    target regprocedure;
BEGIN
    FOREACH target IN ARRAY ARRAY[
        'public.vendor_add_photo(uuid,uuid,uuid,text)'::regprocedure,
        'public.vendor_delete_photo(uuid,uuid,uuid,text)'::regprocedure,
        'public.vendor_replace_avatar(uuid,uuid,text,text)'::regprocedure
    ] LOOP
        IF has_function_privilege('anon', target, 'EXECUTE')
           OR has_function_privilege('authenticated', target, 'EXECUTE')
           OR NOT has_function_privilege('service_role', target, 'EXECUTE')
           OR EXISTS (
               SELECT 1 FROM pg_proc p
               CROSS JOIN LATERAL aclexplode(p.proacl) acl
               WHERE p.oid = target AND acl.privilege_type = 'EXECUTE'
                 AND acl.grantee NOT IN (p.proowner, 'service_role'::regrole)
           ) THEN
            RAISE EXCEPTION 'Unexpected image RPC access on %', target;
        END IF;
    END LOOP;
END;
$$;

COMMIT;
