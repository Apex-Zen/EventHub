-- 019: Vendor access to the shared application-user inbox (001, 002, 009).
-- 42501: active linked Vendor required. PT404: notification not found for this user.
BEGIN;

REVOKE TRUNCATE ON TABLE public.notifications FROM anon, authenticated;

CREATE FUNCTION public.vendor_notifications()
RETURNS TABLE (
    notification_id uuid, title text, message text, notification_type text,
    is_read boolean, created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_user_id();
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.current_vendor_id() IS NULL
       OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = owner_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT n.notification_id, n.title::text, n.message, n.notification_type::text,
           n.is_read, n.created_at
    FROM public.notifications n
    WHERE n.user_id = owner_id
    ORDER BY n.created_at DESC, n.notification_id DESC;
END;
$$;

CREATE FUNCTION public.vendor_mark_notification_read(p_notification_id uuid)
RETURNS TABLE (notification_id uuid, is_read boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_user_id();
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.current_vendor_id() IS NULL
       OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = owner_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    -- Lock only the owned row. A concurrent or repeated call can reuse its read state.
    SELECT n.notification_id, n.is_read INTO notification_id, is_read
    FROM public.notifications n
    WHERE n.user_id = owner_id AND n.notification_id = p_notification_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Notification not found' USING ERRCODE = 'PT404';
    END IF;

    IF NOT is_read THEN
        UPDATE public.notifications AS n
        SET is_read = true
        WHERE n.user_id = owner_id AND n.notification_id = p_notification_id
        RETURNING n.notification_id, n.is_read INTO STRICT notification_id, is_read;
    END IF;
    RETURN NEXT;
END;
$$;

CREATE FUNCTION public.vendor_mark_all_notifications_read()
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_user_id();
    updated_count bigint;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.current_vendor_id() IS NULL
       OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = owner_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    UPDATE public.notifications AS n
    SET is_read = true
    WHERE n.user_id = owner_id AND n.is_read = false;

    GET DIAGNOSTICS updated_count = ROW_COUNT;
    RETURN updated_count;
END;
$$;

REVOKE ALL ON FUNCTION
    public.vendor_notifications(),
    public.vendor_mark_notification_read(uuid),
    public.vendor_mark_all_notifications_read()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.vendor_notifications(),
    public.vendor_mark_notification_read(uuid),
    public.vendor_mark_all_notifications_read()
TO authenticated;

COMMIT;
