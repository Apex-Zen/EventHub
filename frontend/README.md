# EventHub Gate Scanner

The scanner is a responsive web app that runs in a phone or laptop browser. Use a URL such as `/scan?event=GFJN` to open a specific event. Camera scanning requires a secure context (HTTPS, or localhost); manual code entry remains available without a camera.

The interface uses the EventHub palette and typography: Primary `#266665`, Pressed `#123B3A`, Tint `#DBECEC`, Ink `#1B2430`, Arrived `#2E9D5B`, Pending `#E0A100`, and Failed `#D64545`, with Poppins for UI text and Playfair Display for headings.

## Run locally

Start the demo backend from `backend`:

```bash
npm run dev
```

In another terminal, start the scanner from `frontend`:

```bash
npm run dev
```

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to load Playfair Display for headings, Poppins for body text and UI, and Geist Mono for monospaced text.

## Connect to EventHub

The frontend uses the scanner API contract below. Set `NEXT_PUBLIC_EVENTHUB_API_URL` to the API origin when it is hosted separately; for example, `https://api.example.com`. If the site is served over HTTPS and this variable is omitted, requests use the site's origin, which must proxy `/api/scanner` to the EventHub backend. This avoids mixed-content requests on HTTPS sites.

- `GET /api/scanner/events/{eventId}` returns `{ event, demoMode }`.
- `GET /api/scanner/events/{eventId}/stream` sends `stats` server-sent events containing `{ event, demoMode }`.
- `POST /api/scanner/scan` accepts `{ eventId, code }` and returns the scan result shape used in `app/page.tsx`.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Email verification

Email verification runs in the Next.js Node server through /api/auth/email-verification. It uses SMTP through Nodemailer.

1. Copy .env.example to .env.local in the frontend folder.
2. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM using your email provider’s SMTP settings and approved sender address.
3. Restart the frontend server after changing these settings.

Port 465 uses implicit TLS; other ports require STARTTLS. SMTP credentials remain on the server. Never use a NEXT_PUBLIC_ prefix for them, and never commit .env.local.

Without valid SMTP settings, signup reports a delivery error and offers login retry for the saved account. The verification screen opens only after the mail server accepts the message. Enter the emailed six-digit code to verify the account and sign in.

Codes expire after ten minutes, permit five incorrect attempts, and are consumed on successful verification. Sending and checking are rate limited. Tests mock the mail transport; they do not send real emails.

The current application stores accounts in the browser and verification challenges in the running Node process. Restarting that process invalidates pending codes; sign in again to request a new one. Multiple server replicas or serverless deployments require a shared challenge and rate-limit store. Configure a reverse proxy to overwrite X-Forwarded-For if it is used for client rate limits.

Run npm test, npx tsc --noEmit, and npm run lint from the frontend folder.

SMTP provider configuration reference: https://nodemailer.com/smtp
