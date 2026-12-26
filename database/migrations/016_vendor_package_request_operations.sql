-- Requires 002, 003, 004, 009 and the applied Diary migration 015.
-- Expected errors: 42501 authorization, 22023 invalid input, PT404 missing
-- or foreign request, PT409 state, deadline, eligibility or Diary conflict.
BEGIN;

-- Fail before installing the RPCs if the Diary columns are missing.
SELECT day_blocked, night_blocked, block_reason FROM public.vendor_availability WHERE false;
REVOKE TRUNCATE ON TABLE public.package_requests FROM anon, authenticated;

-- NULL lists all owned requests. Missing and foreign IDs both return zero rows.
CREATE FUNCTION public.vendor_package_requests(p_request_id uuid DEFAULT NULL)
RETURNS TABLE (
    request_id uuid, request_status text, response_deadline timestamptz, responded_at timestamptz,
    package_name text, event_name text, event_date date, start_time time, end_time time,
    district text, venue text, expected_attendees integer, client_name text,
    items jsonb, vendor_total numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT r.request_id,
           CASE WHEN r.request_status = 'pending' AND r.response_deadline <= statement_timestamp()
                THEN 'expired' ELSE r.request_status::text END,
           r.response_deadline, r.responded_at, p.package_name::text, e.event_name::text,
           e.event_date, e.start_time, e.end_time, e.district::text, e.venue,
           e.expected_attendees, client_user.full_name::text,
           coalesce(owned.items, '[]'::jsonb), coalesce(owned.total, 0)
    FROM public.package_requests r
    JOIN public.packages p ON p.package_id = r.package_id
    JOIN public.events e ON e.event_id = p.event_id
    JOIN public.clients c ON c.client_id = e.client_id
    JOIN public.users client_user ON client_user.user_id = c.user_id
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
                   'service_name', s.service_name, 'quantity', i.quantity,
                   'agreed_price', i.agreed_price
               ) ORDER BY i.package_item_id) AS items,
               sum(i.quantity * i.agreed_price) AS total
        FROM public.package_items i
        JOIN public.vendor_services s ON s.service_id = i.service_id AND s.vendor_id = i.vendor_id
        WHERE i.package_id = r.package_id AND i.vendor_id = owner_id
    ) owned
    WHERE r.vendor_id = owner_id AND (p_request_id IS NULL OR r.request_id = p_request_id)
    ORDER BY r.response_deadline NULLS LAST, r.request_id;
END;
$$;

CREATE FUNCTION public.vendor_respond_package_request(p_request_id uuid, p_action text)
RETURNS TABLE (request_id uuid, request_status text, responded_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    target public.package_requests%ROWTYPE;
    booking_date date;
    decision_time timestamptz;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;
    IF p_request_id IS NULL OR p_action IS NULL OR p_action NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'Request ID and accept or reject required' USING ERRCODE = '22023';
    END IF;

    SELECT r.* INTO target FROM public.package_requests r
    WHERE r.request_id = p_request_id AND r.vendor_id = owner_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found' USING ERRCODE = 'PT404';
    END IF;
    -- NULL deadline means no expiry.
    IF target.request_status <> 'pending' OR target.response_deadline <= clock_timestamp() THEN
        RAISE EXCEPTION 'Request no longer pending or expired' USING ERRCODE = 'PT409';
    END IF;

    IF p_action = 'accept' THEN
        -- Hold the event, package and one qualifying service/item through the decision.
        SELECT e.event_date INTO booking_date
        FROM public.packages p
        JOIN public.events e ON e.event_id = p.event_id
        JOIN public.package_items i ON i.package_id = p.package_id
        JOIN public.vendor_services s ON s.service_id = i.service_id AND s.vendor_id = i.vendor_id
        WHERE p.package_id = target.package_id
          AND p.package_status IN ('pending_review', 'proposed', 'approved')
          AND e.event_status IN ('submitted', 'planning', 'confirmed')
          AND isfinite(e.event_date)
          AND i.vendor_id = owner_id AND s.is_active
          AND i.quantity > 0 AND i.agreed_price >= 0 AND i.agreed_price <> 'NaN'::numeric
        ORDER BY i.package_item_id LIMIT 1
        FOR SHARE OF p, e, i, s;
        IF NOT FOUND OR booking_date < (clock_timestamp() AT TIME ZONE 'Asia/Colombo')::date THEN
            RAISE EXCEPTION 'Package, event or service ineligible' USING ERRCODE = 'PT409';
        END IF;

        -- Same unique key as 015. Concurrent writers must recheck the locked date.
        INSERT INTO public.vendor_availability AS a (vendor_id, available_date, availability_status)
        VALUES (owner_id, booking_date, 'booked')
        ON CONFLICT ON CONSTRAINT uq_vendor_availability_date DO UPDATE
        SET availability_status = 'booked'
        WHERE a.availability_status = 'available' AND NOT a.day_blocked AND NOT a.night_blocked;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Diary date unavailable' USING ERRCODE = 'PT409';
        END IF;
    END IF;

    -- Recheck after lock waits. Raising here rolls back the Diary write too.
    decision_time := clock_timestamp();
    RETURN QUERY
    UPDATE public.package_requests AS r
    SET request_status = CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'rejected' END,
        responded_at = decision_time
    WHERE r.request_id = p_request_id AND r.vendor_id = owner_id AND r.request_status = 'pending'
      AND (r.response_deadline IS NULL OR r.response_deadline > decision_time)
      AND (booking_date IS NULL OR booking_date >= (decision_time AT TIME ZONE 'Asia/Colombo')::date)
    RETURNING r.request_id, r.request_status::text, r.responded_at;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request no longer eligible' USING ERRCODE = 'PT409';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_package_requests(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_package_requests(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.vendor_respond_package_request(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_respond_package_request(uuid, text) TO authenticated;

COMMIT;
