# Vendor image buckets

Both Supabase Storage buckets have been provisioned for EventHub. Use the setup steps below for a new environment. For an existing environment, start with verification.

| Bucket | Purpose | Access | Maximum bytes per object | Only allowed MIME type |
| --- | --- | --- | ---: | --- |
| `vendor-portfolio` | Gallery photographs associated with a Vendor portfolio entry | Private | `1000000` | `image/webp` |
| `profile-images` | User avatars displayed on Vendor profiles, dashboard cards and the sidebar | Private | `1000000` | `image/webp` |

Neither bucket has direct client access policies at this stage. Keep anonymous and authenticated clients from listing, reading, uploading, replacing or deleting objects directly.

## Relationship to Migration 013

[Migration 013](../migrations/013_align_vendor_portfolio_and_profile_images.sql) adds portfolio creation timestamps and a newest-first index, revokes application-role TRUNCATE privileges and grants authenticated reads of five portfolio columns under existing row-level security (RLS). It leaves `public.users` unchanged.

EventHub provisions Storage buckets separately from SQL migrations. Applying Migration 013 does not create buckets, configure Storage policies or grant access to image files. Verify both layers independently when preparing an environment.

## Manual Supabase Dashboard setup

1. Select the intended Supabase project and open **Storage**. Check whether either bucket already exists. Verify existing buckets in place and report any mismatch before changing them.
2. For each missing bucket, select **New bucket** and enter its exact name from the table.
3. Leave **Public bucket** disabled. Enable the file size restriction and set the limit to exactly `1000000` bytes. One MiB is `1048576` bytes and exceeds this limit.
4. Enable the MIME type restriction and enter only `image/webp`. Save the bucket. If the Dashboard uses rounded units, confirm the stored byte count below before accepting the setup.
5. Review **Storage → Policies**. Leave RLS enabled and add no direct client policies. Check existing policies that could apply across multiple buckets.

See Supabase's [bucket creation guide](https://supabase.com/docs/guides/storage/buckets/creating-buckets) and [private bucket access rules](https://supabase.com/docs/guides/storage/buckets/fundamentals).

## Read-only verification

Run these queries in the intended project's SQL Editor using an authorized role with visibility into Storage metadata. They do not read image contents or change configuration.

```sql
BEGIN TRANSACTION READ ONLY;

-- Expect two rows, both with configuration_valid = true.
WITH expected(bucket_id) AS (
    VALUES ('vendor-portfolio'::text), ('profile-images'::text)
)
SELECT e.bucket_id, b.id IS NOT NULL AS bucket_exists,
       b.public AS is_public, b.file_size_limit, b.allowed_mime_types,
       COALESCE(
           b.id IS NOT NULL AND b.name = e.bucket_id
           AND b.public IS FALSE
           AND b.file_size_limit = 1000000
           AND cardinality(b.allowed_mime_types) = 1
           AND b.allowed_mime_types @> ARRAY['image/webp']::text[],
           false
       ) AS configuration_valid
FROM expected e
LEFT JOIN storage.buckets b ON b.id = e.bucket_id
ORDER BY e.bucket_id;

-- Expect both tables with rls_enabled = true.
SELECT relname AS table_name, relrowsecurity AS rls_enabled
FROM pg_class
WHERE relnamespace = 'storage'::regnamespace
  AND relname IN ('buckets', 'objects')
ORDER BY relname;

-- Include broad policies even when neither bucket is named explicitly.
SELECT tablename, policyname, permissive, roles, cmd,
       qual AS using_expression, with_check AS check_expression
FROM pg_policies
WHERE schemaname = 'storage' AND tablename IN ('buckets', 'objects')
ORDER BY tablename, policyname;

COMMIT;
```

The last query may return policies for other modules. Review the target roles, commands and complete expressions together, including grants through `PUBLIC` or inherited roles. No policy combination should authorize direct client access to either bucket. A private flag alone cannot establish this. Report discrepancies to the project administrator without editing Storage metadata.

## Planned server-mediated image flow

1. The backend authenticates the session, checks the active Vendor role and resolves the owner from the session. Clients cannot choose the owner or object path.
2. The server validates and decodes the image, normalizes it to WebP and checks the final byte count. It uploads to a new server-generated key scoped to the Vendor for portfolio photos or the application user for avatars.
3. The server stores a stable object reference in `public.vendor_portfolio.image_url` or `public.users.profile_image`. Confirm the shared avatar reference convention before implementing profile writes.
4. For display, the backend checks the viewer's access to the requested image before issuing a short-lived signed URL. Anyone holding that URL can use it until expiry. Keep signed URLs out of database fields and logs, and recheck access before renewal.
