# TensiKu backend

NestJS API for the TensiKu MVP. The API prefix is `/api/v1`.

## Setup

1. Install Node.js 20+ and a PostgreSQL database (Neon is supported).
2. From this directory, install dependencies and create your local environment:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

3. Edit `.env` and set:
   - `DATABASE_URL` to your PostgreSQL connection string. For Neon migrations, use the direct (non-pooled) connection URL supplied by Neon and include `?sslmode=require`.
   - `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to two distinct, randomly generated secrets (at least 32 characters). The example placeholders intentionally fail startup validation until replaced. Never commit `.env` or share these secrets.
   - `CORS_ORIGINS` to a comma-separated allowlist of exact browser origins. Local mobile development defaults to `http://127.0.0.1:5173`; add another local origin only if needed. For production, set this explicitly to the deployed app's HTTPS origin(s), without wildcards.

4. Generate the Prisma client and apply the checked-in migrations:

   ```powershell
   npm run db:generate
   npm run db:deploy
   ```

   For local schema iteration, use `npm run db:migrate -- --name add_profile_field`.
   The initial SQL migration was generated offline from `prisma/schema.prisma`.
   It has not been applied to a live Neon database; applying it requires a valid
   `DATABASE_URL` in `backend/.env`.

5. Start the API:

   ```powershell
   npm run start:dev
   ```

The API listens on port `3000` by default. Local browser requests are limited by
CORS to the configured origins. Deploy behind HTTPS and configure production
origins explicitly; do not use a wildcard CORS origin.
Browser sign-in uses an HttpOnly refresh-token cookie. The **Simpan login di
perangkat ini** option controls whether that cookie persists, with a 30-day
inactivity expiry renewed when the session is refreshed; without it, the cookie
is a browser-session cookie. In production, the backend marks it `Secure` and
`SameSite=None`, so use HTTPS and include the exact frontend origin in
`CORS_ORIGINS`.

## Validation

```powershell
npm test
npm run build
```
