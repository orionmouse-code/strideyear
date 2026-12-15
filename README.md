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

## Deploy to Vercel + Neon / Supabase (Recommended)

This repo is pre-configured for **PostgreSQL** (`prisma/schema.prisma`) and includes [`vercel.json`](./vercel.json), which automatically generates Prisma Client and syncs your database tables on every deploy.

1. Import this GitHub repository into [Vercel](https://vercel.com/new).
2. Add a free **Neon** or **Supabase** PostgreSQL database (via Vercel's **Storage** tab or directly in Neon/Supabase) to get your `DATABASE_URL`.
3. In Vercel → **Project Settings → Environment Variables**, set:
   - `DATABASE_URL`: your PostgreSQL connection string (e.g. `postgresql://...`)
   - `SESSION_SECRET`: any random 32+ character string (e.g. from `openssl rand -hex 32`)
4. Click **Deploy** — Vercel builds the app and automatically creates the PostgreSQL tables.
5. Open your live site, create your group, click **Share Link**, and text the link + passcode to your friends!

## Local Development

### With PostgreSQL (default)
```bash
npm install
cp .env.example .env   # set DATABASE_URL to your Postgres instance
npm run db:push
npm run db:seed        # optional: seeds /g/demo-crew (passcode: steps2026)
npm run dev
```

### With local SQLite (no Postgres needed)
```bash
cp prisma/schema.sqlite.prisma prisma/schema.prisma
echo 'DATABASE_URL="file:./dev.db"' > .env
npm run db:push && npm run db:seed && npm run dev
```

## Deploy with Docker / Railway / Fly.io / Render

The included `Dockerfile` builds a standalone Next.js image and runs `prisma db push` automatically on startup.

```bash
docker build -t strideyear .
docker run -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:pass@host:5432/strideyear?sslmode=require" \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  strideyear
```

Health check endpoint: `GET /api/health`.
