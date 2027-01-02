# EventHub Gate Scanner

The scanner is a responsive web app that runs in a phone or laptop browser. Use a URL such as `/scan?event=GFJN` to open a specific event. Camera scanning requires a secure context (HTTPS, or localhost); manual code entry remains available without a camera.

The interface uses the EventHub palette and typography: Primary `#266665`, Pressed `#123B3A`, Tint `#DBECEC`, Ink `#1B2430`, Arrived `#2E9D5B`, Pending `#E0A100`, and Failed `#D64545`, with Poppins for UI text and Playfair Display for headings.

## Run locally

Start the demo backend from `backend`:

```bash
npm ci --prefix frontend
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

## Client and vendor accounts

The sign-in, registration and password recovery forms use Supabase Auth. See [account setup and dashboard guide](docs/mithara-backend.md) for environment variables, Google sign-in, email redirects and tests. The older Nodemailer verification route is separate and is unused by these forms.
