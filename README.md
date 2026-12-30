# OF Studio Manager

Business & studio management suite for **Organic Finishes LLC** ([organicfinishesllc.org](https://organicfinishesllc.org)) — estimates, invoices, projects, camera receipt capture & Schedule C tax exports, Outreach Hub, Growth Studio, and AI Finish Visualizer.

- **Contact**: `contact@organicfinishesllc.org` · `405-816-0750` · `@organic.finishes`
- **Stack**: React + Vite + TypeScript + Tailwind CSS + standalone **Supabase** (Auth, Postgres, RLS, Private Storage, Edge Functions)

## Local Development

Requires Node.js 20+ and npm.

```sh
git clone https://github.com/sreeder-oss/of-studio-manager.git
cd of-studio-manager
cp .env.example .env   # fill in your standalone Supabase values
npm ci
npm run dev
```

## Supabase Setup

1. Create or select a standalone Supabase project and update `project_id` in `supabase/config.toml`.
2. Push schema migrations from `supabase/migrations/`:
   ```sh
   supabase db push
   ```
3. Configure Google OAuth in **Supabase Dashboard → Authentication → Providers → Google**, adding authorized redirect URLs for `http://localhost:8080/*`, preview deployments, and your production domain (`https://app.organicfinishesllc.org/*`).
4. Set Edge Function secrets via `supabase secrets set` (see `.env.example` for the full list, including `APP_ORIGIN` and `OWNER_EMAIL`).
5. Deploy all 9 Edge Functions:
   ```sh
   supabase functions deploy
   ```
6. Point Stripe webhooks (`/functions/v1/stripe-webhook`) and DocuSign Connect webhooks (`/functions/v1/docusign-webhook`) to the standalone Supabase project URL.

## Verification & Build

```sh
npm test
npm run lint
npm run build
```

Deploy `dist/` to Cloudflare Pages, Vercel, or Netlify with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_APP_URL` set in platform environment variables (`public/_redirects` provides SPA deep-link fallback).
