# Google sign-in and staff operations

Run from the feature worktree. Use a test Supabase project and Google OAuth test accounts before enabling shared access.

1. Create an ignored .env.local next to package.json using .env.example. Set APP_ORIGIN to http://localhost:3000 for local tests and supply the project URL, publishable key, server secret and vendor evidence key. Keep server keys private. Restart npm run dev after editing.
2. In Supabase Auth, enable Google using the web client credentials. Register the Supabase callback URL in Google Cloud. Allow http://localhost:3000/api/auth/callback in Supabase Redirect URLs. Preserve teammates' existing URLs.
3. Check the existing schema and migration history first. The staff RPC comes from 010_staff_operations.sql. Review 024_staff_service_access.sql for server grants. Test it on staging with the final commit replaced by rollback before applying. This migration does not create users or assign roles. Vendor approval rollout is independent.
4. For uploads configure a private staff-media bucket limited to 10 MB and image/jpeg, image/png and video/mp4. Keep client access private.
5. Have a trusted manager provision a test user linked by users.auth_user_id to their Supabase Auth identity, with active account, office_staff role, active staff_profiles row and an event_staff_assignments entry. Public signup cannot assign staff privileges.
6. Sign in with Google using that identity. Check /staff/dashboard, switch events, change a task and reload. Try a second unassigned event and confirm access is denied. Check an inactive profile cannot sign in as staff. Verify ordinary clients and vendors still reach their own dashboards. Only complete a disposable event because completion changes the event for everyone.
7. Staff messages use staff_messages. Client and vendor channels are separate from other chat systems. Guest invitations queue for scripts/deliver-staff-invitations.mjs. Configure STAFF_DELIVERY_URL and STAFF_DELIVERY_SECRET with an approved provider before starting that worker. Do not run it against shared data during tests.

Run npm test for mocked authentication and application tests. With @electric-sql/pglite available via NODE_PATH, run node --test tests/integration/staff-db.test.mjs for an isolated staff-only schema test. It does not validate all project migrations together.
