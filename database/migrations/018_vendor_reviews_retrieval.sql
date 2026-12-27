-- 018: Vendor review summary and recent reviews. Requires 001-004 and 009.
BEGIN;

REVOKE TRUNCATE ON TABLE public.reviews FROM anon, authenticated;

CREATE FUNCTION public.vendor_reviews()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    result jsonb;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    -- Both parts of the response use the same eligibility filter and snapshot.
    WITH eligible AS (
        SELECT r.review_id, r.rating, r.comment, r.created_at, b.client_id, b.package_id
        FROM public.reviews r
        JOIN public.bookings b ON b.booking_id = r.booking_id AND b.client_id = r.client_id
        WHERE r.vendor_id = owner_id AND b.booking_status = 'completed'
    ), summary AS (
        SELECT count(*) AS total, round(avg(rating), 2) AS average_rating,
               count(*) FILTER (WHERE rating = 1) AS one_star,
               count(*) FILTER (WHERE rating = 2) AS two_star,
               count(*) FILTER (WHERE rating = 3) AS three_star,
               count(*) FILTER (WHERE rating = 4) AS four_star,
               count(*) FILTER (WHERE rating = 5) AS five_star
        FROM eligible
    ), latest AS (
        SELECT * FROM eligible
        ORDER BY created_at DESC, review_id DESC
        LIMIT 20
    ), recent AS (
        SELECT jsonb_agg(jsonb_build_object(
                   'review_id', l.review_id,
                   'rating', l.rating,
                   'comment', l.comment,
                   'created_at', l.created_at,
                   'client_name', u.full_name,
                   'event_name', e.event_name
               ) ORDER BY l.created_at DESC, l.review_id DESC) AS items
        FROM latest l
        JOIN public.clients c ON c.client_id = l.client_id
        JOIN public.users u ON u.user_id = c.user_id
        JOIN public.packages p ON p.package_id = l.package_id
        -- Withhold an unrelated event name if the booking and event clients disagree.
        LEFT JOIN public.events e ON e.event_id = p.event_id AND e.client_id = l.client_id
    )
    SELECT jsonb_build_object(
        'summary', jsonb_build_object(
            'total_reviews', s.total,
            'average_rating', s.average_rating,
            'five_star_count', s.five_star,
            'five_star_percentage', coalesce(round(100.0 * s.five_star / nullif(s.total, 0), 2), 0),
            'rating_counts', jsonb_build_object(
                '1', s.one_star, '2', s.two_star, '3', s.three_star,
                '4', s.four_star, '5', s.five_star
            )
        ),
        'recent_reviews', coalesce(recent.items, '[]'::jsonb)
    ) INTO result
    FROM summary s CROSS JOIN recent;

    RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_reviews() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_reviews() TO authenticated;

COMMIT;
