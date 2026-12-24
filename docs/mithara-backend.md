# Vendor and client accounts

This branch uses the Next.js API and Supabase architecture from origin/develop. Run commands in the EventHub-mithara-backend checkout. No Express server is required. The existing UI still uses browser storage. None of its buttons or dashboard components call these new endpoints yet.

## Local configuration

1. Use a development Supabase project. For a new database apply database/migrations/001 through 009 in numeric order, then database/seeds/001_initial_data.sql. If the team has already applied these files, skip this step. Run 010_account_onboarding.sql and 011_account_dashboards.sql in order with the Supabase SQL editor. Use one migration path and avoid replaying the complete schema over an existing project.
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

3. Enable Email and Confirm email in Supabase Auth. Include {{ .Token }} in the Confirm signup and Reset password email templates. Use six digits for compatibility with the existing form. Configure a sending domain and SMTP in Supabase for delivery outside your test team. The separate legacy /api/auth/email-verification endpoint cannot authenticate these users.
4. In Google Cloud configure consent, add test users if in testing mode, and create a Web application OAuth client. Add http://localhost:3000 as the authorized JavaScript origin. For the authorized redirect URI copy the exact URL shown by the Supabase Google provider, typically https://PROJECT_REF.supabase.co/auth/v1/callback. Enable Google in Supabase and enter the Google client ID and secret there. Under Supabase Authentication URL Configuration set Site URL to http://localhost:3000 and allow http://localhost:3000/api/auth/callback. The Google secret stays in Supabase.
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

Navigate to http://localhost:3000/api/auth/google in the browser. Use the same browser and host through the return from Google. Supabase handles the OAuth exchange and Next.js stores the session cookies. An enrolled user returns to the appropriate dashboard. A first-time user returns to /signup?onboarding=1. Until the frontend is integrated, complete the profile using a same-origin request in that browser, for example from the browser developer console on localhost.

~~~js
const response = await fetch('/api/auth/onboard', {
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({role:'Client',fullName:'Test User',phoneNumber:'0771234567',acceptedClientTerms:true})
});
console.log(await response.json());
~~~

Open /api/auth/me and /api/client/dashboard to verify the data. A request to /api/vendor/dashboard with the client session should return 403. Sign out using POST /api/auth/logout with JSON {}. The existing UI sign-out only clears its local demo state.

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
| auth/reset | POST | email, code, password, optional confirmPassword. Sign in again after resetting. |
| auth/logout | POST | Empty JSON object |
| client/dashboard | GET | Own events grouped by tabCategory and booking counts |
| vendor/dashboard | GET | Profile, services, portfolio, availability, assignments, ten newest reviews, pending requests and payout totals. Totals assume gross amount less commission and Sri Lanka calendar months. |
| client/profile | GET, PATCH | Read profile or update district and address |
| vendor/profile | GET, PATCH | Read profile or update business_name, district and description |

For deployment, configure ingress rate limits on authentication requests, body limits compatible with base64 uploads, email delivery limits, and private logging that excludes credentials, codes, identity data and OAuth query strings. Existing local-storage demo accounts must register with Supabase. The desktop UI, SMS, payment execution and approval workflows are outside these routes.
