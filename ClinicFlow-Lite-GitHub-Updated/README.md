# ClinicFlow Lite — Team IA

A clinic appointment booking, queue tracking and reminder prototype with patient, staff and administrator interfaces.

## Local setup

Install Node.js 22.12+ and Bun. From the repository root:

```bash
bun install --frozen-lockfile
bun run dev
```

Open http://localhost:3000. The server creates its local database from the bundled seed data on startup.

For optional integrations, copy `.env.example` to `.env` and fill in your own credentials. Never commit `.env` or the runtime database. Email, SMS, maps and verification integrations require their respective provider configuration.

## Production build

```bash
bun run build
```

Set `NODE_ENV=production` in your hosting environment and run `bun run start`. The Express server serves the built frontend and API. Use a Node-capable host with persistent storage; GitHub Pages alone cannot run the backend.

## Repository structure

- `src/`: React frontend
- `server.ts` and `server/`: Express API, storage and notifications
- `public/`: static assets
- `data/`: generated local database (excluded from Git)

## Privacy and deployment

This is a prototype with bundled demo accounts. Review seed data, authentication, access controls and notification configuration before public deployment. Do not use real patient information. Keep the repository private unless the team has reviewed the source and assets for publication.

Browser-side Maps keys (including `VITE_GOOGLE_MAPS_API_KEY` if used) are not private secrets: restrict them by allowed websites and APIs in Google Cloud. Keep server credentials separate.
