# Vendor and client accounts

This branch uses the Next.js API and Supabase architecture from origin/develop. Run commands in the EventHub-mithara-backend checkout. No Express server is required. Continue with Google uses Supabase. The email/password forms and role dashboards also use Supabase. Both dashboards require an active session.

## Migration order on this branch

Two independent pairs use the same numeric prefixes. Identify scripts by full filename. For a fresh database, after 001–009 and the seed, apply these once in order.

1. `010_document_shared_select_grants.sql` grants shared reads.
2. `011_align_vendor_profile_and_services.sql` checks existing privileges and duplicate active names, adds service duration and grants editing rights.
3. `010_account_onboarding.sql` adds account enrollment, login lookup and identity guards.
4. `011_account_dashboards.sql` adds the dashboard function.

On an existing database, compare the applied scripts with this list first. Do not replay the account pair if it was already applied. The vendor alignment script is not repeatable. If its checks fail, review the specific grants and records with the database owner. Do not remove the safeguards. Before adopting automation keyed by numeric versions, coordinate unique versions and reconcile the recorded migration history with the team.

## Local configuration

1. Use a development Supabase project. For a new database apply database/migrations/001 through 009 in numeric order, then database/seeds/001_initial_data.sql. If the team has already applied these files, skip this step. Use the full filenames and order above in the Supabase SQL editor. Use one migration path and avoid replaying the complete schema over an existing project.
2. Create .env.local at the checkout root using the project URL and keys from Supabase. Generate the encryption key once with the command below, store it privately and back it up. Changing it without migrating existing vendor evidence makes that evidence unreadable.

~~~powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
~~~

~~~dotenv
APP_ORIGIN=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_server_secret
VENDOR_EVIDENCE_KEY=your_64_hex_characters
~~~

Keep the secret and evidence key on the server. Never commit .env.local. SUPABASE_SERVICE_ROLE_KEY can replace SUPABASE_SECRET_KEY. Configure HTTPS for deployment, update the origin and allow only the exact callback URL for each environment.

3. Enable Email and Confirm email in Supabase Auth. Keep the default email links. Under Authentication → URL Configuration, add the app origin followed by /api/auth/callback and /api/auth/recovery to Redirect URLs. Keep existing team entries. Coordinate the production Site URL and SMTP with the project owner at deployment.
4. In Google Cloud configure consent, add test users if in testing mode, and create a Web application OAuth client. Add http://localhost:3000 as the authorized JavaScript origin. For the authorized redirect URI copy the exact URL shown by the Supabase Google provider, typically https://PROJECT_REF.supabase.co/auth/v1/callback. Enable Google in Supabase and enter the Google client ID and secret there. Under Supabase Authentication URL Configuration allow http://localhost:3000/api/auth/callback. The Google secret stays in Supabase.
5. Run npm ci on a fresh checkout, then npm run dev. Use port 3000 or update the origin and redirect settings. Run npm test for local tests.

[Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## Try email signup from PowerShell

Use a real test inbox. The same WebRequestSession must be used throughout. Use test data for identity fields.

~~~powershell
$base = 'http://localhost:3000/api'
$session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
function Invoke-EventHubPost($path, $body) {
  Invoke-RestMethod "$base/$path" -Method Post -WebSession $session -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 6)
}
$email = Read-Host 'Test email'
$password = Read-Host 'Test password' -MaskInput
Invoke-EventHubPost 'auth/signup' @{email=$email; password=$password}
# The command below requires a code template. For default email links use the browser for the whole flow.
$code = Read-Host 'Email code'
Invoke-EventHubPost 'auth/verify' @{email=$email; code=$code}
Invoke-EventHubPost 'auth/onboard' @{role='Client';fullName='Test User';phoneNumber='0771234567';acceptedClientTerms=$true}
Invoke-RestMethod "$base/client/dashboard" -WebSession $session
Invoke-EventHubPost 'auth/logout' @{}
Invoke-EventHubPost 'auth/login' @{email=$email; password=$password}
Invoke-RestMethod "$base/auth/me" -WebSession $session
~~~

Use PowerShell 7 for -MaskInput. For a second account, repeat with another inbox and replace the onboarding call with the following. Then use vendor/dashboard.

~~~powershell
Invoke-EventHubPost 'auth/onboard' @{
  role='Vendor'; fullName='Test Vendor'; phoneNumber='0771234567'; acceptedVendorTerms=$true
  businessName='Demo Studio'; serviceCategory='Photography'
  businessRegistrationNumber='DEMO-123'; nicNumber='DEMO-NIC'
}
~~~

A vendor starts pending. Membership does not imply approval. Vendor registration numbers and identity evidence are stored encrypted in account_enrollment, outside the public profile. The encoding is base64 IV, tag and ciphertext separated by dots, using AES-256-GCM. Only collect real documents after arranging an authorized review and retention process. This module does not approve vendors.

## Try Google

Choose Continue with Google on /login or /signup. Use the same browser and host through the return from Google. Returning users go to their dashboard. First-time users confirm their name, phone, role and terms on the profile setup page. Vendors also supply business details.

Open /api/auth/me and /api/client/dashboard to verify the data. A request to /api/vendor/dashboard with the client session should return 403. Sign out using POST /api/auth/logout with JSON {}. The dashboard logout control ends the Supabase session.

## API contract

Send same-origin JSON requests and keep cookies. Success responses contain success and data. Errors contain error.code and error.message. Never supply user IDs, vendor IDs, role assignments or account status. The server derives ownership from the verified session.

| Route under /api | Method | Request or result |
|---|---|---|
| auth/signup | POST | email, password, optional confirmPassword. Wait for verification before sending profile data. |
| auth/resend | POST | email |
| auth/verify | POST | email, code as a string. May also include onboarding fields. If onboarding fails after verification, retry auth/onboard with the same session. |
| auth/onboard | POST | Client or Vendor as above. Optional username of 3–24 letters, digits, dots, underscores or hyphens. firstName and lastName can replace fullName. Vendor fields can be nested in vendorProfile. An identityDocument with dataBase64 for a JPEG, PNG or PDF up to 5 MiB may replace nicNumber. |
| auth/login | POST | identifier or email, password. Read needsProfile and redirectTo. |
| auth/me | GET | Current enrolled account and destination |
| auth/google and auth/callback | GET | Start via browser navigation. Callback is reserved for the provider. |
| auth/forgot | POST | email |
| auth/recovery | GET | Supabase password recovery callback. |
| auth/reset | POST | fromLink true with recovery cookie, or email and code. Include password and optional confirmPassword. Sign in again after resetting. |
| auth/logout | POST | Empty JSON object |
| client/dashboard | GET | Own events grouped by tabCategory and booking counts |
| vendor/dashboard | GET | Profile, services, portfolio, availability, assignments, ten newest reviews, pending requests and payout totals. Totals assume gross amount less commission and Sri Lanka calendar months. |
| client/profile | GET, PATCH | Read profile or update district and address |
| vendor/profile | GET, PATCH | Owner profile fields are returned directly. Update full_name separately from business_name, category_id, district and description |

For deployment, configure ingress rate limits on authentication requests, body limits compatible with base64 uploads, email delivery limits, and private logging that excludes credentials, codes, identity data and OAuth query strings. Existing local-storage demo accounts must register with Supabase. Payment execution and approval workflows are outside these routes.

## Password recovery

Open /forgot-password or choose Forgot password on /login. Open the newest email link in the same browser that requested it. The link redirects through /api/auth/recovery to /reset-password?link=1. Submit a new password within ten minutes of opening the link. If it fails, request another email. Recovery credentials are separate from dashboard sessions.

If custom templates later include {{ .Token }}, the code form also works. Use six digits for signup. After a refresh, /reset-password also accepts the email and code directly. An invalid or expired code leaves the form open. Request another reset returns to the address form without automatically sending another message. Successful resets request global sign-out. Existing access tokens can remain valid until expiry.

SMS recovery is disabled by default. It requires a Supabase SMS provider, phone authentication, an existing confirmed phone in Supabase Auth and SMS_RECOVERY_ENABLED=true on the server. A profile contact number alone does not qualify. Enable SMS rate limits before deployment. Both endpoints accept method "sms" and phone in international format instead of email. No schema changes are needed.
