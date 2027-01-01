-- Transactional client submission, Manager approval, and vendor response flow.
-- Applies after the package, payment, RLS, vendor-request, and onboarding migrations.
-- Review and test against a backed-up staging database before any deployment.
BEGIN;

CREATE FUNCTION public.client_submit_package_request(
    p_event_id uuid,
    p_vendor_ids uuid[],
    p_service_ids uuid[],
    p_quantities integer[],
    p_prices numeric[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    actor_id uuid := public.current_user_id();
    client_id uuid := public.current_client_id();
    manager_access boolean := false;
    target_event public.events%ROWTYPE;
    created_package public.packages%ROWTYPE;
    item_index integer;
    item_count integer;
    total_amount numeric(12, 2) := 0;
    response_deadline timestamptz := clock_timestamp() + interval '48 hours';
    requests jsonb;
BEGIN
    IF auth.uid() IS NULL OR actor_id IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
    END IF;

    manager_access := public.has_role('event_manager') IS TRUE
        AND public.has_permission('packages.review') IS TRUE;
    IF NOT manager_access AND (
        public.has_role('client') IS NOT TRUE OR client_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Active Client or authorized Event Manager required'
            USING ERRCODE = '42501';
    END IF;
    IF p_event_id IS NULL
       OR coalesce(array_ndims(p_vendor_ids), 0) <> 1
       OR coalesce(array_ndims(p_service_ids), 0) <> 1
       OR coalesce(array_ndims(p_quantities), 0) <> 1
       OR coalesce(array_ndims(p_prices), 0) <> 1
       OR coalesce(cardinality(p_vendor_ids), 0) = 0
       OR cardinality(p_vendor_ids) > 100
       OR cardinality(p_vendor_ids) <> cardinality(p_service_ids)
       OR cardinality(p_vendor_ids) <> cardinality(p_quantities)
       OR cardinality(p_vendor_ids) <> cardinality(p_prices) THEN
        RAISE EXCEPTION 'Invalid package request items' USING ERRCODE = '22023';
    END IF;

    SELECT e.* INTO target_event
    FROM public.events e
    WHERE e.event_id = p_event_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Event not found' USING ERRCODE = 'PT404';
    END IF;
    IF NOT manager_access AND target_event.client_id <> client_id THEN
        RAISE EXCEPTION 'Event access denied' USING ERRCODE = '42501';
    END IF;
    IF target_event.event_status NOT IN ('submitted', 'planning', 'confirmed')
       OR NOT isfinite(target_event.event_date)
       OR target_event.event_date < (clock_timestamp() AT TIME ZONE 'Asia/Colombo')::date THEN
        RAISE EXCEPTION 'Event is not accepting package requests' USING ERRCODE = 'PT409';
    END IF;

    item_count := cardinality(p_vendor_ids);
    FOR item_index IN 1..item_count LOOP
        IF p_vendor_ids[item_index] IS NULL
           OR p_service_ids[item_index] IS NULL
           OR p_quantities[item_index] IS NULL
           OR p_quantities[item_index] <= 0
           OR p_prices[item_index] IS NULL
           OR p_prices[item_index] < 0
           OR p_prices[item_index]::text IN ('NaN', 'Infinity', '-Infinity')
           OR NOT EXISTS (
               SELECT 1
               FROM public.vendor_services s
               JOIN public.vendors v ON v.vendor_id = s.vendor_id
               WHERE s.service_id = p_service_ids[item_index]
                 AND s.vendor_id = p_vendor_ids[item_index]
                 AND s.is_active
                 AND v.verification_status = 'verified'
           ) THEN
            RAISE EXCEPTION 'Invalid vendor service or package item'
                USING ERRCODE = '22023';
        END IF;
        total_amount := total_amount
            + p_quantities[item_index]::numeric * p_prices[item_index];
    END LOOP;

    INSERT INTO public.packages (
        event_id, created_by, package_name, total_amount, package_status
    )
    VALUES (
        target_event.event_id,
        actor_id,
        left(target_event.event_name || ' Package', 255),
        total_amount,
        'pending_review'
    )
    RETURNING * INTO created_package;

    FOR item_index IN 1..item_count LOOP
        INSERT INTO public.package_items (
            package_id, vendor_id, service_id, quantity, agreed_price
        )
        VALUES (
            created_package.package_id,
            p_vendor_ids[item_index],
            p_service_ids[item_index],
            p_quantities[item_index],
            p_prices[item_index]
        );
    END LOOP;

    INSERT INTO public.package_requests (
        package_id, vendor_id, request_status, response_deadline
    )
    SELECT created_package.package_id, selected.vendor_id, 'pending', response_deadline
    FROM (
        SELECT DISTINCT unnest(p_vendor_ids) AS vendor_id
    ) selected;

    INSERT INTO public.package_review_actions (
        package_id, reviewer_id, action, remarks
    )
    VALUES (created_package.package_id, actor_id, 'submitted', NULL);

    INSERT INTO public.notifications (user_id, title, message, notification_type)
    SELECT DISTINCT u.user_id,
        'Package request awaiting review',
        'A client package request is ready for Manager review.',
        'package_submitted'
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.user_id
    JOIN public.roles r ON r.role_id = ur.role_id AND r.role_name = 'event_manager'
    JOIN public.role_permissions rp ON rp.role_id = r.role_id
    JOIN public.permissions perm ON perm.permission_id = rp.permission_id
      AND perm.permission_name = 'packages.review'
    WHERE u.account_status = 'active';

    INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details)
    VALUES (
        actor_id,
        'package_submitted',
        'packages',
        created_package.package_id,
        jsonb_build_object(
            'event_id', target_event.event_id,
            'vendor_count', (
                SELECT count(DISTINCT selected.vendor_id)
                FROM unnest(p_vendor_ids) AS selected(vendor_id)
            )
        )
    );

    SELECT coalesce(
        jsonb_agg(jsonb_build_object(
            'request_id', pr.request_id,
            'package_id', pr.package_id,
            'vendor_id', pr.vendor_id,
            'request_status', pr.request_status,
            'response_deadline', pr.response_deadline,
            'responded_at', pr.responded_at
        ) ORDER BY pr.vendor_id),
        '[]'::jsonb
    )
    INTO requests
    FROM public.package_requests pr
    WHERE pr.package_id = created_package.package_id;

    RETURN jsonb_build_object(
        'package', jsonb_build_object(
            'package_id', created_package.package_id,
            'event_id', created_package.event_id,
            'package_name', created_package.package_name,
            'total_amount', created_package.total_amount,
            'package_status', created_package.package_status,
            'created_at', created_package.created_at
        ),
        'packageRequests', requests,
        'responseDeadline', response_deadline
    );
END;
$$;

CREATE FUNCTION public.client_add_package_request(
    p_package_id uuid,
    p_vendor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    actor_id uuid := public.current_user_id();
    client_id uuid := public.current_client_id();
    manager_access boolean := false;
    target public.packages%ROWTYPE;
    request_row public.package_requests%ROWTYPE;
    response_deadline timestamptz := clock_timestamp() + interval '48 hours';
BEGIN
    IF auth.uid() IS NULL OR actor_id IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
    END IF;
    manager_access := public.has_role('event_manager') IS TRUE
        AND public.has_permission('packages.review') IS TRUE;
    IF NOT manager_access AND (
        public.has_role('client') IS NOT TRUE OR client_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Active Client or authorized Event Manager required'
            USING ERRCODE = '42501';
    END IF;
    IF p_package_id IS NULL OR p_vendor_id IS NULL THEN
        RAISE EXCEPTION 'Package and vendor are required' USING ERRCODE = '22023';
    END IF;

    SELECT p.* INTO target
    FROM public.packages p
    WHERE p.package_id = p_package_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Package not found' USING ERRCODE = 'PT404';
    END IF;
    IF target.package_status <> 'pending_review' THEN
        RAISE EXCEPTION 'Package is no longer editable' USING ERRCODE = 'PT409';
    END IF;
    IF NOT manager_access AND NOT EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.event_id = target.event_id AND e.client_id = client_id
    ) THEN
        RAISE EXCEPTION 'Package access denied' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.package_items item
        JOIN public.vendors vendor ON vendor.vendor_id = item.vendor_id
        JOIN public.vendor_services service ON service.service_id = item.service_id
        WHERE item.package_id = target.package_id
          AND item.vendor_id = p_vendor_id
          AND vendor.verification_status = 'verified'
          AND service.is_active
    ) THEN
        RAISE EXCEPTION 'Vendor must have an active item in the package'
            USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.package_requests request
        WHERE request.package_id = target.package_id AND request.vendor_id = p_vendor_id
    ) THEN
        RAISE EXCEPTION 'Vendor request already exists' USING ERRCODE = 'PT409';
    END IF;

    INSERT INTO public.package_requests (
        package_id, vendor_id, request_status, response_deadline
    )
    VALUES (target.package_id, p_vendor_id, 'pending', response_deadline)
    RETURNING * INTO request_row;

    INSERT INTO public.package_review_actions (package_id, reviewer_id, action)
    VALUES (target.package_id, actor_id, 'submitted');

    INSERT INTO public.notifications (user_id, title, message, notification_type)
    SELECT DISTINCT u.user_id,
        'Package request updated',
        'A package request is ready for Manager review.',
        'package_submitted'
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.user_id
    JOIN public.roles r ON r.role_id = ur.role_id AND r.role_name = 'event_manager'
    JOIN public.role_permissions rp ON rp.role_id = r.role_id
    JOIN public.permissions perm ON perm.permission_id = rp.permission_id
      AND perm.permission_name = 'packages.review'
    WHERE u.account_status = 'active';

    INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details)
    VALUES (
        actor_id,
        'package_vendor_added',
        'packages',
        target.package_id,
        jsonb_build_object('vendor_id', p_vendor_id, 'request_id', request_row.request_id)
    );

    RETURN jsonb_build_object(
        'request_id', request_row.request_id,
        'package_id', request_row.package_id,
        'vendor_id', request_row.vendor_id,
        'request_status', request_row.request_status,
        'response_deadline', request_row.response_deadline,
        'responded_at', request_row.responded_at
    );
END;
$$;

CREATE FUNCTION public.expire_approved_package_requests(
    p_package_id uuid DEFAULT NULL,
    p_vendor_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    expired_package record;
    decision_time timestamptz;
    closed_count integer := 0;
BEGIN
    FOR expired_package IN
        SELECT p.package_id, e.event_date, client_user.user_id AS client_user_id
        FROM public.packages p
        JOIN public.events e ON e.event_id = p.event_id
        JOIN public.clients client ON client.client_id = e.client_id
        JOIN public.users client_user ON client_user.user_id = client.user_id
        WHERE p.package_status = 'approved'
          AND (p_package_id IS NULL OR p.package_id = p_package_id)
          AND (
              p_vendor_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM public.package_requests vendor_request
                  WHERE vendor_request.package_id = p.package_id
                    AND vendor_request.vendor_id = p_vendor_id
              )
          )
          AND EXISTS (
              SELECT 1
              FROM public.package_requests expired_request
              WHERE expired_request.package_id = p.package_id
                AND expired_request.request_status = 'pending'
                AND expired_request.response_deadline <= clock_timestamp()
          )
        ORDER BY p.created_at, p.package_id
        FOR UPDATE OF p SKIP LOCKED
    LOOP
        decision_time := clock_timestamp();

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        SELECT DISTINCT vendor.user_id,
            'Package request closed',
            CASE request.request_status
                WHEN 'accepted' THEN 'A vendor missed the response deadline. The package was closed and your date hold released.'
                ELSE 'A selected vendor missed the response deadline. This package request was cancelled.'
            END,
            'package_request_cancelled',
            decision_time
        FROM public.package_requests request
        JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
        WHERE request.package_id = expired_package.package_id
          AND request.request_status IN ('accepted', 'pending');

        UPDATE public.vendor_availability availability
        SET availability_status = 'available'
        WHERE availability.available_date = expired_package.event_date
          AND availability.availability_status = 'booked'
          AND NOT availability.day_blocked
          AND NOT availability.night_blocked
          AND availability.vendor_id IN (
              SELECT request.vendor_id
              FROM public.package_requests request
              WHERE request.package_id = expired_package.package_id
                AND request.request_status = 'accepted'
          );

        UPDATE public.package_requests request
        SET request_status = 'cancelled',
            responded_at = decision_time
        WHERE request.package_id = expired_package.package_id
          AND request.request_status = 'pending';

        UPDATE public.packages p
        SET package_status = 'rejected'
        WHERE p.package_id = expired_package.package_id
          AND p.package_status = 'approved';

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        VALUES (
            expired_package.client_user_id,
            'Package request expired',
            'A vendor did not respond before the deadline. The package was closed, date holds were released, and you may submit a revised package.',
            'package_vendor_expired',
            decision_time
        );

        INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
        VALUES (
            NULL,
            'package_expired',
            'packages',
            expired_package.package_id,
            jsonb_build_object(
                'reason', 'vendor_response_deadline_expired',
                'expired_request_ids', coalesce((
                    SELECT jsonb_agg(request.request_id)
                    FROM public.package_requests request
                    WHERE request.package_id = expired_package.package_id
                      AND request.request_status = 'cancelled'
                      AND request.response_deadline <= decision_time
                ), '[]'::jsonb)
            ),
            decision_time
        );

        closed_count := closed_count + 1;
    END LOOP;

    RETURN closed_count;
END;
$$;

CREATE FUNCTION public.manager_package_queue()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    actor_id uuid := public.current_user_id();
    result jsonb;
BEGIN
    IF auth.uid() IS NULL OR actor_id IS NULL
       OR public.has_role('event_manager') IS NOT TRUE
       OR public.has_permission('packages.review') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Event Manager with package review permission required'
            USING ERRCODE = '42501';
    END IF;

    PERFORM public.expire_approved_package_requests();

    SELECT coalesce(jsonb_agg(queue_row.package_data ORDER BY queue_row.created_at DESC), '[]'::jsonb)
    INTO result
    FROM (
        SELECT p.created_at,
            jsonb_build_object(
                'package_id', p.package_id,
                'package_name', p.package_name,
                'total_amount', p.total_amount,
                'package_status', p.package_status,
                'created_at', p.created_at,
                'event', jsonb_build_object(
                    'event_id', e.event_id,
                    'event_name', e.event_name,
                    'event_date', e.event_date,
                    'venue', e.venue
                ),
                'client_name', client_user.full_name,
                'items', coalesce((
                    SELECT jsonb_agg(jsonb_build_object(
                        'vendor_id', item.vendor_id,
                        'vendor_name', vendor.business_name,
                        'service_name', service.service_name,
                        'quantity', item.quantity,
                        'agreed_price', item.agreed_price
                    ) ORDER BY item.package_item_id)
                    FROM public.package_items item
                    JOIN public.vendors vendor ON vendor.vendor_id = item.vendor_id
                    JOIN public.vendor_services service ON service.service_id = item.service_id
                    WHERE item.package_id = p.package_id
                ), '[]'::jsonb),
                'requests', coalesce((
                    SELECT jsonb_agg(jsonb_build_object(
                        'request_id', request.request_id,
                        'vendor_id', request.vendor_id,
                        'vendor_name', vendor.business_name,
                        'request_status', request.request_status,
                        'response_deadline', request.response_deadline,
                        'responded_at', request.responded_at
                    ) ORDER BY vendor.business_name)
                    FROM public.package_requests request
                    JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
                    WHERE request.package_id = p.package_id
                ), '[]'::jsonb),
                'review_history', coalesce((
                    SELECT jsonb_agg(jsonb_build_object(
                        'action', history.action,
                        'remarks', history.remarks,
                        'created_at', history.created_at
                    ) ORDER BY history.created_at DESC)
                    FROM (
                        SELECT review.action, review.remarks, review.created_at
                        FROM public.package_review_actions review
                        WHERE review.package_id = p.package_id
                        UNION ALL
                        SELECT 'expired', 'Closed automatically after vendor response deadline.',
                               audit.created_at
                        FROM public.audit_logs audit
                        WHERE audit.entity_name = 'packages'
                          AND audit.entity_id = p.package_id
                          AND audit.action = 'package_expired'
                    ) history
                ), '[]'::jsonb)
            ) AS package_data
        FROM public.packages p
        JOIN public.events e ON e.event_id = p.event_id
        JOIN public.clients client ON client.client_id = e.client_id
        JOIN public.users client_user ON client_user.user_id = client.user_id
        WHERE p.package_status IN ('pending_review', 'approved', 'rejected', 'booked')
        ORDER BY p.created_at DESC
        LIMIT 200
    ) queue_row;

    RETURN coalesce(result, '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.client_package_status(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    actor_id uuid := public.current_user_id();
    client_id uuid := public.current_client_id();
    manager_access boolean := false;
    target_event public.events%ROWTYPE;
    target_package public.packages%ROWTYPE;
    response_deadline timestamptz;
    result jsonb;
BEGIN
    IF auth.uid() IS NULL OR actor_id IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
    END IF;
    manager_access := public.has_role('event_manager') IS TRUE
        AND public.has_permission('packages.review') IS TRUE;
    IF NOT manager_access AND (
        public.has_role('client') IS NOT TRUE OR client_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Active Client or authorized Event Manager required'
            USING ERRCODE = '42501';
    END IF;
    IF p_event_id IS NULL THEN
        RAISE EXCEPTION 'Event is required' USING ERRCODE = '22023';
    END IF;

    SELECT e.* INTO target_event
    FROM public.events e
    WHERE e.event_id = p_event_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Event not found' USING ERRCODE = 'PT404';
    END IF;
    IF NOT manager_access AND target_event.client_id <> client_id THEN
        RAISE EXCEPTION 'Event access denied' USING ERRCODE = '42501';
    END IF;

    result := jsonb_build_object(
        'event', jsonb_build_object(
            'event_id', target_event.event_id,
            'event_name', target_event.event_name,
            'event_type', target_event.event_type,
            'event_date', target_event.event_date,
            'district', target_event.district,
            'expected_attendees', target_event.expected_attendees
        ),
        'package', NULL,
        'requests', '[]'::jsonb,
        'review_history', '[]'::jsonb,
        'booking', NULL,
        'response_deadline', NULL
    );
    SELECT p.* INTO target_package
    FROM public.packages p
    WHERE p.event_id = p_event_id
    ORDER BY p.created_at DESC, p.package_id DESC
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN result;
    END IF;

    PERFORM public.expire_approved_package_requests(target_package.package_id);
    SELECT p.* INTO target_package
    FROM public.packages p
    WHERE p.package_id = target_package.package_id;

    SELECT min(request.response_deadline) INTO response_deadline
    FROM public.package_requests request
    WHERE request.package_id = target_package.package_id
      AND request.request_status = 'pending'
      AND target_package.package_status = 'approved'
      AND request.response_deadline > statement_timestamp();

    SELECT jsonb_build_object(
        'package_id', target_package.package_id,
        'package_name', target_package.package_name,
        'package_status', target_package.package_status,
        'total_amount', target_package.total_amount,
        'created_at', target_package.created_at
    )
    INTO result;
    result := jsonb_build_object(
        'event', jsonb_build_object(
            'event_id', target_event.event_id,
            'event_name', target_event.event_name,
            'event_type', target_event.event_type,
            'event_date', target_event.event_date,
            'district', target_event.district,
            'expected_attendees', target_event.expected_attendees
        ),
        'package', result,
        'requests', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'request_id', request.request_id,
                'vendor_id', request.vendor_id,
                'vendor_name', vendor.business_name,
                'category_name', category.category_name,
                'request_status', CASE
                    WHEN request.request_status = 'pending'
                     AND request.response_deadline <= statement_timestamp()
                    THEN 'expired'
                    ELSE request.request_status
                END,
                'response_deadline', request.response_deadline,
                'responded_at', request.responded_at,
                'vendor_total', coalesce(total.vendor_total, 0)
            ) ORDER BY vendor.business_name)
            FROM public.package_requests request
            JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
            JOIN public.service_categories category ON category.category_id = vendor.category_id
            LEFT JOIN LATERAL (
                SELECT sum(item.quantity * item.agreed_price) AS vendor_total
                FROM public.package_items item
                WHERE item.package_id = request.package_id
                  AND item.vendor_id = request.vendor_id
            ) total ON true
            WHERE request.package_id = target_package.package_id
        ), '[]'::jsonb),
        'review_history', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'action', history.action,
                'remarks', history.remarks,
                'created_at', history.created_at
            ) ORDER BY history.created_at DESC)
            FROM (
                SELECT review.action, review.remarks, review.created_at
                FROM public.package_review_actions review
                WHERE review.package_id = target_package.package_id
                UNION ALL
                SELECT 'expired', 'Closed automatically after vendor response deadline.',
                       audit.created_at
                FROM public.audit_logs audit
                WHERE audit.entity_name = 'packages'
                  AND audit.entity_id = target_package.package_id
                  AND audit.action = 'package_expired'
            ) history
        ), '[]'::jsonb),
        'booking', (
            SELECT jsonb_build_object(
                'booking_id', booking.booking_id,
                'booking_number', booking.booking_number,
                'booking_status', booking.booking_status,
                'confirmed_at', booking.confirmed_at
            )
            FROM public.bookings booking
            WHERE booking.package_id = target_package.package_id
        ),
        'response_deadline', response_deadline
    );
    RETURN result;
END;
$$;

CREATE FUNCTION public.manager_review_package(
    p_package_id uuid,
    p_action text,
    p_remarks text DEFAULT NULL
)
RETURNS TABLE (
    package_id uuid,
    package_status text,
    review_action_id uuid,
    reviewed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    actor_id uuid := public.current_user_id();
    target public.packages%ROWTYPE;
    owner_user_id uuid;
    action_id uuid;
    next_status text;
    decision_time timestamptz := clock_timestamp();
BEGIN
    IF auth.uid() IS NULL OR actor_id IS NULL
       OR public.has_role('event_manager') IS NOT TRUE
       OR public.has_permission('packages.review') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Event Manager with package review permission required'
            USING ERRCODE = '42501';
    END IF;
    IF p_package_id IS NULL OR p_action IS NULL
       OR p_action NOT IN ('approve', 'reject')
       OR (p_action = 'reject' AND nullif(btrim(p_remarks), '') IS NULL)
       OR length(coalesce(p_remarks, '')) > 2000 THEN
        RAISE EXCEPTION 'Invalid package review decision' USING ERRCODE = '22023';
    END IF;

    SELECT p.* INTO target
    FROM public.packages p
    WHERE p.package_id = p_package_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Package not found' USING ERRCODE = 'PT404';
    END IF;
    IF target.package_status <> 'pending_review'
       OR NOT EXISTS (
           SELECT 1 FROM public.package_requests request
           WHERE request.package_id = target.package_id
             AND request.request_status = 'pending'
       ) THEN
        RAISE EXCEPTION 'Package is no longer awaiting review' USING ERRCODE = 'PT409';
    END IF;

    next_status := CASE p_action WHEN 'approve' THEN 'approved' ELSE 'rejected' END;
    UPDATE public.packages p
    SET package_status = next_status
    WHERE p.package_id = target.package_id;

    INSERT INTO public.package_review_actions (
        package_id, reviewer_id, action, remarks, created_at
    )
    VALUES (
        target.package_id,
        actor_id,
        CASE p_action WHEN 'approve' THEN 'approved' ELSE 'rejected' END,
        nullif(btrim(p_remarks), ''),
        decision_time
    )
    RETURNING package_review_actions.review_action_id INTO action_id;

    SELECT client_user.user_id INTO owner_user_id
    FROM public.events e
    JOIN public.clients client ON client.client_id = e.client_id
    JOIN public.users client_user ON client_user.user_id = client.user_id
    WHERE e.event_id = target.event_id;
    IF owner_user_id IS NULL THEN
        RAISE EXCEPTION 'Package client not found' USING ERRCODE = 'PT404';
    END IF;

    IF p_action = 'approve' THEN
        UPDATE public.package_requests request
        SET response_deadline = decision_time + interval '48 hours'
        WHERE request.package_id = target.package_id
          AND request.request_status = 'pending';

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        SELECT DISTINCT vendor.user_id,
            'Package request approved',
            'A Manager approved the package. Please review your vendor request.',
            'package_manager_approved',
            decision_time
        FROM public.package_requests request
        JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
        WHERE request.package_id = target.package_id
          AND request.request_status = 'pending';

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        VALUES (
            owner_user_id,
            'Package request approved',
            'Your package request was approved and sent to the selected vendors.',
            'package_approved',
            decision_time
        );
    ELSE
        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        SELECT DISTINCT vendor.user_id,
            'Package request closed',
            'The Event Manager rejected the package. No vendor response is needed.',
            'package_request_cancelled',
            decision_time
        FROM public.package_requests request
        JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
        WHERE request.package_id = target.package_id
          AND request.request_status = 'pending';

        UPDATE public.package_requests request
        SET request_status = 'cancelled',
            responded_at = decision_time
        WHERE request.package_id = target.package_id
          AND request.request_status = 'pending';

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        VALUES (
            owner_user_id,
            'Package request needs revision',
            'Your package request was rejected: ' || btrim(p_remarks),
            'package_rejected',
            decision_time
        );
    END IF;

    INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
    VALUES (
        actor_id,
        'package_' || p_action,
        'packages',
        target.package_id,
        jsonb_build_object(
            'previous_status', target.package_status,
            'package_status', next_status,
            'remarks', nullif(btrim(p_remarks), '')
        ),
        decision_time
    );

    RETURN QUERY SELECT target.package_id, next_status, action_id, decision_time;
END;
$$;

CREATE OR REPLACE FUNCTION public.vendor_package_requests(p_request_id uuid DEFAULT NULL)
RETURNS TABLE (
    request_id uuid, request_status text, response_deadline timestamptz, responded_at timestamptz,
    package_name text, event_name text, event_date date, start_time time, end_time time,
    district text, venue text, expected_attendees integer, client_name text,
    items jsonb, vendor_total numeric
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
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

    PERFORM public.expire_approved_package_requests(NULL, owner_id);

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
    WHERE r.vendor_id = owner_id
      AND p.package_status IN ('approved', 'booked')
      AND (p_request_id IS NULL OR r.request_id = p_request_id)
    ORDER BY r.response_deadline NULLS LAST, r.request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.vendor_respond_package_request(p_request_id uuid, p_action text)
RETURNS TABLE (request_id uuid, request_status text, responded_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    owner_user_id uuid := public.current_user_id();
    target public.package_requests%ROWTYPE;
    target_package public.packages%ROWTYPE;
    event_date date;
    client_user_id uuid;
    client_name text;
    decision_time timestamptz;
    booking_number text;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = owner_user_id AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;
    IF p_request_id IS NULL OR p_action IS NULL OR p_action NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'Request ID and accept or reject required' USING ERRCODE = '22023';
    END IF;

    SELECT r.* INTO target
    FROM public.package_requests r
    WHERE r.request_id = p_request_id AND r.vendor_id = owner_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found' USING ERRCODE = 'PT404';
    END IF;
    PERFORM public.expire_approved_package_requests(target.package_id);

    SELECT p.* INTO target_package
    FROM public.packages p
    WHERE p.package_id = target.package_id
    FOR UPDATE;
    IF NOT FOUND OR target_package.package_status <> 'approved' THEN
        RAISE EXCEPTION 'Package is not approved for vendor response' USING ERRCODE = 'PT409';
    END IF;

    SELECT r.* INTO target
    FROM public.package_requests r
    WHERE r.request_id = p_request_id AND r.vendor_id = owner_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found' USING ERRCODE = 'PT404';
    END IF;
    IF target.request_status <> 'pending'
       OR (target.response_deadline IS NOT NULL AND target.response_deadline <= clock_timestamp()) THEN
        RAISE EXCEPTION 'Request no longer pending or expired' USING ERRCODE = 'PT409';
    END IF;

    SELECT e.event_date, client_user.user_id, client_user.full_name
    INTO event_date, client_user_id, client_name
    FROM public.events e
    JOIN public.clients c ON c.client_id = e.client_id
    JOIN public.users client_user ON client_user.user_id = c.user_id
    WHERE e.event_id = target_package.event_id
    FOR SHARE OF e;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Package event not found' USING ERRCODE = 'PT404';
    END IF;

    IF p_action = 'accept' THEN
        PERFORM 1
        FROM public.packages p
        JOIN public.events e ON e.event_id = p.event_id
        JOIN public.package_items i ON i.package_id = p.package_id
        JOIN public.vendor_services s ON s.service_id = i.service_id AND s.vendor_id = i.vendor_id
        WHERE p.package_id = target.package_id
          AND p.package_status = 'approved'
          AND e.event_status IN ('submitted', 'planning', 'confirmed')
          AND isfinite(e.event_date)
          AND i.vendor_id = owner_id AND s.is_active
          AND i.quantity > 0 AND i.agreed_price >= 0 AND i.agreed_price <> 'NaN'::numeric
        ORDER BY i.package_item_id LIMIT 1
        FOR SHARE OF i, s;
        IF NOT FOUND OR event_date < (clock_timestamp() AT TIME ZONE 'Asia/Colombo')::date THEN
            RAISE EXCEPTION 'Package, event or service ineligible' USING ERRCODE = 'PT409';
        END IF;

        INSERT INTO public.vendor_availability AS availability (
            vendor_id, available_date, availability_status
        )
        VALUES (owner_id, event_date, 'booked')
        ON CONFLICT ON CONSTRAINT uq_vendor_availability_date DO UPDATE
        SET availability_status = 'booked'
        WHERE availability.availability_status = 'available'
          AND NOT availability.day_blocked
          AND NOT availability.night_blocked;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Diary date unavailable' USING ERRCODE = 'PT409';
        END IF;
    END IF;

    decision_time := clock_timestamp();
    UPDATE public.package_requests r
    SET request_status = CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'rejected' END,
        responded_at = decision_time
    WHERE r.request_id = p_request_id AND r.vendor_id = owner_id
      AND r.request_status = 'pending'
      AND (r.response_deadline IS NULL OR r.response_deadline > decision_time)
    RETURNING r.* INTO target;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request no longer eligible' USING ERRCODE = 'PT409';
    END IF;

    IF p_action = 'reject' THEN
        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        SELECT DISTINCT vendor.user_id,
            'Package request closed',
            'The client package was closed after a vendor declined; your date hold was released.',
            'package_request_cancelled',
            decision_time
        FROM public.package_requests request
        JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
        WHERE request.package_id = target.package_id
          AND request.request_status = 'accepted';

        UPDATE public.vendor_availability availability
        SET availability_status = 'available'
        WHERE availability.available_date = event_date
          AND availability.availability_status = 'booked'
          AND NOT availability.day_blocked
          AND NOT availability.night_blocked
          AND availability.vendor_id IN (
              SELECT request.vendor_id
              FROM public.package_requests request
              WHERE request.package_id = target.package_id
                AND request.request_status = 'accepted'
          );

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        SELECT DISTINCT vendor.user_id,
            'Package request cancelled',
            'A selected vendor declined the package. This request is cancelled; no response is needed.',
            'package_request_cancelled',
            decision_time
        FROM public.package_requests request
        JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
        WHERE request.package_id = target.package_id
          AND request.request_id <> target.request_id
          AND request.request_status = 'pending';

        UPDATE public.package_requests request
        SET request_status = 'cancelled', responded_at = decision_time
        WHERE request.package_id = target.package_id
          AND request.request_id <> target.request_id
          AND request.request_status = 'pending';

        UPDATE public.packages p
        SET package_status = 'rejected'
        WHERE p.package_id = target.package_id
          AND p.package_status = 'approved';

        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        VALUES (
            client_user_id,
            'Vendor declined your package request',
            'A selected vendor declined. The package was closed; submit a revised package to continue.',
            'package_vendor_rejected',
            decision_time
        );
        INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
        VALUES (
            owner_user_id,
            'Vendor response recorded',
            'Your decline was recorded and the client was notified.',
            'package_vendor_response',
            decision_time
        );
        INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
        VALUES (
            owner_user_id,
            'vendor_rejected_package_request',
            'package_requests',
            target.request_id,
            jsonb_build_object(
                'package_id', target.package_id,
                'package_status', 'rejected',
                'request_status', target.request_status
            ),
            decision_time
        );
    ELSE
        IF NOT EXISTS (
            SELECT 1
            FROM public.package_requests request
            WHERE request.package_id = target.package_id
              AND request.request_status <> 'accepted'
        ) THEN
            booking_number := 'EH-' || upper(replace(gen_random_uuid()::text, '-', ''));
            INSERT INTO public.bookings (
                package_id, client_id, booking_number, booking_status, confirmed_at
            )
            SELECT target.package_id, e.client_id, booking_number, 'confirmed', decision_time
            FROM public.events e
            WHERE e.event_id = target_package.event_id;
            UPDATE public.packages p
            SET package_status = 'booked'
            WHERE p.package_id = target.package_id
              AND p.package_status = 'approved';
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Package no longer eligible for confirmation'
                    USING ERRCODE = 'PT409';
            END IF;

            INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
            SELECT DISTINCT vendor.user_id,
                'Booking confirmed',
                'All selected vendors accepted. Booking ' || booking_number || ' is confirmed.',
                'package_booking_confirmed',
                decision_time
            FROM public.package_requests request
            JOIN public.vendors vendor ON vendor.vendor_id = request.vendor_id
            WHERE request.package_id = target.package_id
              AND request.request_status = 'accepted';

            INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
            VALUES (
                client_user_id,
                'Booking confirmed',
                'All selected vendors accepted. Booking ' || booking_number || ' is confirmed.',
                'package_booking_confirmed',
                decision_time
            );
            INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
            SELECT owner_user_id, 'package_booking_confirmed', 'bookings', b.booking_id,
                jsonb_build_object(
                    'package_id', target.package_id,
                    'booking_number', b.booking_number
                ),
                decision_time
            FROM public.bookings b
            WHERE b.package_id = target.package_id;
        ELSE
            INSERT INTO public.notifications (user_id, title, message, notification_type, created_at)
            VALUES (
                client_user_id,
                'Vendor accepted your package request',
                'A selected vendor accepted. The booking will confirm after all selected vendors respond.',
                'package_vendor_accepted',
                decision_time
            );
            INSERT INTO public.audit_logs (user_id, action, entity_name, entity_id, details, created_at)
            VALUES (
                owner_user_id,
                'vendor_accepted_package_request',
                'package_requests',
                target.request_id,
                jsonb_build_object('package_id', target.package_id, 'request_status', target.request_status),
                decision_time
            );
        END IF;
    END IF;

    RETURN QUERY SELECT target.request_id, target.request_status::text, target.responded_at;
END;
$$;

REVOKE ALL ON FUNCTION public.client_submit_package_request(uuid, uuid[], uuid[], integer[], numeric[])
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.client_submit_package_request(uuid, uuid[], uuid[], integer[], numeric[])
    TO authenticated;
REVOKE ALL ON FUNCTION public.client_add_package_request(uuid, uuid)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.client_add_package_request(uuid, uuid)
    TO authenticated;
REVOKE ALL ON FUNCTION public.manager_package_queue()
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manager_package_queue() TO authenticated;
REVOKE ALL ON FUNCTION public.client_package_status(uuid)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.client_package_status(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.expire_approved_package_requests(uuid, uuid)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.manager_review_package(uuid, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manager_review_package(uuid, text, text)
    TO authenticated;
REVOKE ALL ON FUNCTION public.vendor_package_requests(uuid)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_package_requests(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.vendor_respond_package_request(uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_respond_package_request(uuid, text)
    TO authenticated;

COMMIT;
