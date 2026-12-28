-- 021: Vendor-reported arrivals. Requires 001-003 and 009. Run as a trusted owner.
BEGIN;

REVOKE TRUNCATE ON TABLE public.events, public.event_vendor_assignments,
    public.vendor_check_ins FROM anon, authenticated;

-- Only an authorized event configuration process should supply the venue pin.
-- Bounded comparisons also exclude PostgreSQL NaN and both infinities.
ALTER TABLE public.events
    ADD COLUMN venue_latitude double precision,
    ADD COLUMN venue_longitude double precision,
    ADD CONSTRAINT chk_events_venue_pair
        CHECK ((venue_latitude IS NULL) = (venue_longitude IS NULL)),
    ADD CONSTRAINT chk_events_venue_latitude CHECK (venue_latitude BETWEEN -90 AND 90),
    ADD CONSTRAINT chk_events_venue_longitude CHECK (venue_longitude BETWEEN -180 AND 180);

CREATE FUNCTION public.vendor_checkin_assignments()
RETURNS TABLE (
    assignment_id uuid, event_id uuid, event_name text, event_date date, start_time time,
    venue text, district text, venue_latitude double precision, venue_longitude double precision,
    event_status text, assignment_status text, arrival_status text,
    vendor_checkin_id uuid, checkin_time timestamptz, checkin_status text,
    checkin_method text, can_check_in boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.current_user_id();
    owner_id uuid := public.current_vendor_id();
    today date := (pg_catalog.statement_timestamp() AT TIME ZONE 'Asia/Colombo')::date;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor AND u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    -- One row per assignment, including separate services at the same event.
    -- Decisions and staff entries take precedence over self-reports. Never
    -- expose the staff identity or a device location. A method describes only
    -- an unreviewed self-report, not how a manager reached a decision.
    RETURN QUERY
    SELECT a.event_vendor_assignment_id, e.event_id, e.event_name::text, e.event_date,
           e.start_time, e.venue, e.district::text, e.venue_latitude, e.venue_longitude,
           e.event_status::text, a.assignment_status::text, a.arrival_status::text,
           prior.vendor_checkin_id, prior.checkin_time, prior.status::text,
           CASE WHEN prior.self_report THEN
               CASE WHEN prior.latitude IS NULL THEN 'manual' ELSE 'gps' END
           END,
           e.event_date = today AND e.event_status IN ('confirmed', 'in_progress')
           AND a.assignment_status IN ('confirmed', 'in_progress')
           AND a.arrival_status = 'pending'
           AND (prior.vendor_checkin_id IS NULL OR
                (prior.self_report AND prior.latitude IS NULL AND e.venue_latitude IS NOT NULL))
    FROM public.event_vendor_assignments a
    JOIN public.events e ON e.event_id = a.event_id
    LEFT JOIN LATERAL (
        SELECT c.vendor_checkin_id, c.checkin_time, c.status, c.latitude,
               (c.checked_by = actor AND c.status = 'checked_in'
                AND (c.latitude IS NULL) = (c.longitude IS NULL)) AS self_report
        FROM public.vendor_check_ins c
        WHERE c.event_vendor_assignment_id = a.event_vendor_assignment_id
        ORDER BY (c.status IN ('verified', 'rejected')) DESC, self_report ASC,
                 (c.latitude IS NOT NULL) DESC, c.checkin_time DESC, c.vendor_checkin_id DESC
        LIMIT 1
    ) prior ON true
    WHERE a.vendor_id = owner_id
    ORDER BY e.event_date, e.start_time NULLS LAST, a.event_vendor_assignment_id;
END;
$$;

-- Browser GPS is spoofable. The distance check screens reported measurements,
-- not independent evidence of attendance. Neither method verifies or pays a Vendor.
CREATE FUNCTION public.vendor_record_checkin(
    p_assignment_id uuid, p_method text,
    p_latitude double precision DEFAULT NULL, p_longitude double precision DEFAULT NULL,
    p_accuracy_meters double precision DEFAULT NULL, p_measured_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
    assignment_id uuid, vendor_checkin_id uuid, checkin_time timestamptz,
    checkin_status text, checkin_method text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.current_user_id();
    owner_id uuid := public.current_vendor_id();
    target record;
    prior public.vendor_check_ins%ROWTYPE;
    recorded_at timestamptz;
    hav double precision;
    distance_m double precision;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor AND u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    -- Serialize submissions per assignment and keep the event pin/date stable.
    SELECT a.assignment_status, a.arrival_status, e.event_status, e.event_date,
           e.venue_latitude, e.venue_longitude
    INTO target
    FROM public.event_vendor_assignments a
    JOIN public.events e ON e.event_id = a.event_id
    WHERE a.event_vendor_assignment_id = p_assignment_id AND a.vendor_id = owner_id
    FOR UPDATE OF a FOR SHARE OF e;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Assignment unavailable' USING ERRCODE = '42501';
    END IF;

    -- Read after acquiring the assignment lock. Hold existing decisions stable
    -- while deciding whether to append a GPS follow-up. Never update a prior row.
    PERFORM 1 FROM public.vendor_check_ins c
    WHERE c.event_vendor_assignment_id = p_assignment_id FOR SHARE;

    recorded_at := pg_catalog.clock_timestamp();
    IF target.event_date <> (recorded_at AT TIME ZONE 'Asia/Colombo')::date
       OR target.event_status NOT IN ('confirmed', 'in_progress')
       OR target.assignment_status NOT IN ('confirmed', 'in_progress')
       OR target.arrival_status <> 'pending' THEN
        RAISE EXCEPTION 'Check-in unavailable' USING ERRCODE = '22023';
    END IF;

    IF p_method = 'manual' THEN
        IF p_latitude IS NOT NULL OR p_longitude IS NOT NULL
           OR p_accuracy_meters IS NOT NULL OR p_measured_at IS NOT NULL THEN
            RAISE EXCEPTION 'Manual arrival takes no GPS data' USING ERRCODE = '22023';
        END IF;
    ELSIF p_method = 'gps' THEN
        IF target.venue_latitude IS NULL OR target.venue_longitude IS NULL THEN
            RAISE EXCEPTION 'Venue coordinates unavailable' USING ERRCODE = '22023';
        END IF;
        IF p_latitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90
           OR p_longitude IS NULL OR p_longitude NOT BETWEEN -180 AND 180
           OR p_accuracy_meters IS NULL OR p_accuracy_meters <= 0 OR p_accuracy_meters > 50
           OR p_measured_at IS NULL OR p_measured_at > recorded_at
           OR p_measured_at < recorded_at - interval '60 seconds' THEN
            RAISE EXCEPTION 'Invalid or stale GPS measurement' USING ERRCODE = '22023';
        END IF;

        -- Haversine on the unrounded input. Clamp floating-point drift at the antipodes.
        hav := pg_catalog.sin(pg_catalog.radians(p_latitude - target.venue_latitude) / 2) ^ 2
             + pg_catalog.cos(pg_catalog.radians(target.venue_latitude))
             * pg_catalog.cos(pg_catalog.radians(p_latitude))
             * pg_catalog.sin(pg_catalog.radians(p_longitude - target.venue_longitude) / 2) ^ 2;
        distance_m := 2 * 6371000 * pg_catalog.asin(pg_catalog.sqrt(least(1.0, greatest(0.0, hav))));
        IF distance_m + p_accuracy_meters > 200 THEN
            RAISE EXCEPTION 'Outside reliable check-in zone' USING ERRCODE = '22023';
        END IF;
    ELSE
        RAISE EXCEPTION 'Invalid check-in method' USING ERRCODE = '22023';
    END IF;

    -- Any staff entry, review outcome or incomplete coordinate pair blocks writes,
    -- even if a later self-report exists.
    IF EXISTS (
        SELECT 1 FROM public.vendor_check_ins c
        WHERE c.event_vendor_assignment_id = p_assignment_id
          AND (c.checked_by <> actor OR c.status <> 'checked_in'
               OR (c.latitude IS NULL) <> (c.longitude IS NULL))
    ) THEN
        RAISE EXCEPTION 'Check-in already handled' USING ERRCODE = '22023';
    END IF;

    -- GPS supersedes manual for display and retries. Never downgrade or duplicate it.
    SELECT c.* INTO prior FROM public.vendor_check_ins c
    WHERE c.event_vendor_assignment_id = p_assignment_id
    ORDER BY (c.latitude IS NOT NULL) DESC, c.checkin_time DESC, c.vendor_checkin_id DESC
    LIMIT 1;
    IF NOT FOUND OR (p_method = 'gps' AND prior.latitude IS NULL) THEN
        INSERT INTO public.vendor_check_ins AS c
            (event_vendor_assignment_id, checked_by, checkin_time, latitude, longitude, status)
        VALUES (p_assignment_id, actor, recorded_at, p_latitude, p_longitude, 'checked_in')
        RETURNING c.* INTO prior;
    END IF;

    RETURN QUERY SELECT prior.event_vendor_assignment_id, prior.vendor_checkin_id,
        prior.checkin_time, prior.status::text,
        CASE WHEN prior.latitude IS NULL THEN 'manual' ELSE 'gps' END;
END;
$$;

REVOKE ALL ON FUNCTION
    public.vendor_checkin_assignments(),
    public.vendor_record_checkin(uuid, text, double precision, double precision, double precision, timestamptz)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.vendor_checkin_assignments(),
    public.vendor_record_checkin(uuid, text, double precision, double precision, double precision, timestamptz)
TO authenticated;

COMMIT;
