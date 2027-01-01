-- Manager-only vendor review with transactional history, notification, and audit.
-- Apply only after reviewing against a backed-up staging database.
BEGIN;

CREATE FUNCTION public.manager_review_vendor(
    p_vendor_id uuid,
    p_action text,
    p_remarks text DEFAULT NULL
)
RETURNS TABLE (
    vendor_id uuid,
    verification_status text,
    review_action_id uuid,
    reviewed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    reviewer_id uuid := public.current_user_id();
    target public.vendors%ROWTYPE;
    next_status text;
    action_name text;
    action_id uuid;
    decision_time timestamptz := clock_timestamp();
    notice_title text;
    notice_message text;
BEGIN
    IF auth.uid() IS NULL OR reviewer_id IS NULL
       OR public.has_role('event_manager') IS NOT TRUE
       OR public.has_permission('vendors.review') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = reviewer_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Event Manager with vendor review permission required'
            USING ERRCODE = '42501';
    END IF;

    IF p_vendor_id IS NULL OR p_action IS NULL
       OR p_action NOT IN ('approve', 'reject', 'request_changes')
       OR (p_action IN ('reject', 'request_changes')
           AND nullif(btrim(p_remarks), '') IS NULL)
       OR length(coalesce(p_remarks, '')) > 2000 THEN
        RAISE EXCEPTION 'Invalid vendor review decision'
            USING ERRCODE = '22023';
    END IF;

    SELECT v.* INTO target
    FROM public.vendors v
    WHERE v.vendor_id = p_vendor_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Vendor not found' USING ERRCODE = 'PT404';
    END IF;
    IF target.verification_status NOT IN ('pending', 'under_review') THEN
        RAISE EXCEPTION 'Vendor is no longer awaiting review' USING ERRCODE = 'PT409';
    END IF;

    next_status := CASE p_action
        WHEN 'approve' THEN 'verified'
        WHEN 'reject' THEN 'rejected'
        ELSE 'under_review'
    END;
    action_name := CASE p_action
        WHEN 'approve' THEN 'approved'
        WHEN 'reject' THEN 'rejected'
        ELSE 'changes_requested'
    END;
    notice_title := CASE p_action
        WHEN 'approve' THEN 'Vendor registration approved'
        WHEN 'reject' THEN 'Vendor registration rejected'
        ELSE 'Changes requested for vendor registration'
    END;
    notice_message := CASE p_action
        WHEN 'approve' THEN 'Your vendor registration has been approved.'
        WHEN 'reject' THEN 'Your vendor registration was rejected: ' || btrim(p_remarks)
        ELSE 'Please update your vendor registration: ' || btrim(p_remarks)
    END;

    UPDATE public.vendors v
    SET verification_status = next_status
    WHERE v.vendor_id = target.vendor_id;

    INSERT INTO public.vendor_review_actions
        (vendor_id, reviewer_id, action, remarks, created_at)
    VALUES (target.vendor_id, reviewer_id, action_name, nullif(btrim(p_remarks), ''), decision_time)
    RETURNING vendor_review_actions.review_action_id INTO action_id;

    INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
    VALUES (target.user_id, notice_title, notice_message, 'vendor_registration_' || p_action, decision_time);

    INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
    VALUES (
        reviewer_id,
        'vendor_registration_' || p_action,
        'vendors',
        target.vendor_id,
        jsonb_build_object(
            'previous_status', target.verification_status,
            'verification_status', next_status,
            'remarks', nullif(btrim(p_remarks), '')
        ),
        decision_time
    );

    RETURN QUERY SELECT target.vendor_id, next_status, action_id, decision_time;
END;
$$;

REVOKE ALL ON FUNCTION public.manager_review_vendor(uuid, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manager_review_vendor(uuid, text, text)
    TO authenticated;

COMMIT;
