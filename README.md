# StrideYear

A full-stack yearly monthly step tracker for friend groups built with **Next.js (App Router)**, **TypeScript**, **Prisma**, and **Vanilla CSS**.

Friends join via a shared invite link and group passcode (no accounts required), log monthly step counts from any device, and view interactive trend lines, cumulative races, goal pace forecasts, consistency scores, seasonal patterns, and head-to-head matchups.

## Features

- **Multiple friend groups**: Create as many private groups as you want (`/g/<invite-code>`) and switch between unlocked groups from the home hub.
- **Zero-friction passcode access**: Passcodes are salted and hashed with `scrypt`; unlocked groups persist for 90 days via an HMAC-signed `HttpOnly` cookie.
- **Fast monthly step entry**: Quick-log bar (supports shorthand like `285k` or `310,500`) plus an inline-editable full-year matrix grid synced to the database.
- **Interactive SVG charts**: Monthly lines, Cumulative YTD race, and Group Stacked Bars with Goal Pace & Group Average reference lines, friend filter chips, and hover/tap tooltips.
- **Automated Quick Analyses**:
  - Best Single Month, Most Consistent Walker (coefficient of variation), Biggest Monthly Surge, and Tightest Race
  - Linear regression momentum (`Trending up`, `Steady pace`, `Cooling off`) and projected year-end totals
  - Quarterly seasonal breakdown (Q1–Q4)
  - Side-by-side Head-to-Head friend comparator
- **Light & dark mode** + **Miles / Kilometers** toggle + **CSV export**.

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env
npm run db:push
npm run db:seed   # optional: seeds demo group /g/demo-crew (passcode: steps2026)
npm run dev
```

Open `http://localhost:3000`.

## Deployment

### Option A: Vercel + Neon / Supabase (PostgreSQL)

1. Switch Prisma to PostgreSQL:
   ```bash
   npm run db:use-postgres
   ```
2. Provision a PostgreSQL database (Neon, Supabase, or Vercel Postgres) and copy its connection string.
3. Push the schema once from your machine (or add `npx prisma db push` to your deploy build command):
   ```bash
   DATABASE_URL="postgresql://..." npx prisma db push
   ```
4. Deploy to Vercel and set these Environment Variables:
   - `DATABASE_URL`: your PostgreSQL connection string
   - `SESSION_SECRET`: a random 32+ character string (`openssl rand -hex 32`)

### Option B: Docker / Railway / Fly.io / Render

The included `Dockerfile` builds a standalone Next.js image and automatically runs `prisma db push` on startup.

```bash
docker build -t strideyear .
docker run -p 3000:3000 \
  -e DATABASE_URL="file:/data/strideyear.db" \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -v strideyear_data:/data \
  strideyear
```

For Railway/Render/Fly.io with PostgreSQL, run `npm run db:use-postgres` before building and set `DATABASE_URL` to your Postgres URL instead of a SQLite file path. Health check endpoint: `GET /api/health`.
