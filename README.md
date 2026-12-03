# TURF IQ — AI-Powered Football Team Management System

TURF IQ is a responsive football team management, dynamic match building, live match tracking, player analytics, team chemistry, and AI tactical coaching web application built for casual turf football clubs whose squad size and match formats change frequently.

## Key Capabilities

- **Dynamic Formats & Squad Sizes**: Supports 5v5, 6v6, 7v7, custom formats, and uneven team sizes (e.g., 6v5) without hardcoded squad or formation limits.
- **Dashboard & Club Hub**: Live squad counts, match records, goal trends, positional balance, spotlight leaders, announcements, and activity feed.
- **Player Management**: Active, inactive, and former player profiles with client-side image compression, search/filter/sort, and snapshot preservation so historical match data remains intact when players leave.
- **Dynamic Match Builder**: Interactive drag-and-drop and tap-to-swap tactical pitch (`@dnd-kit`), format-adaptive and custom formations, balanced team generator, and random splitter.
- **Live Match Center**: Real-time match clock, event timeline (goals, assists, cards, saves, substitutions, notes) with score auto-sync, event editing, attendance & 1–10 ratings, and Man of the Match voting.
- **Player Analytics & Team Chemistry**: Individual performance trends, head-to-head comparison, position breakdowns, and teammate partnership chemistry with explicit sample-size thresholds.
- **AI Tactical Coach**: Grounded tactical reviews, lineup suggestions, and post-match reports via OpenAI, Gemini, or an optional Netlify Function proxy (`netlify/functions/ai-coach.ts`), with a transparent deterministic data summary when no AI key is configured.
- **Availability, Leaderboards, History & Settings**: Pre-match check-ins with format recommendations, monthly/all-time leaderboards, milestone badges, Player of the Month voting, printable match reports, JSON/CSV exports, and configurable scoring rules.

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, Chart.js (`react-chartjs-2`), `@dnd-kit/core`, `lucide-react`, `zod`
- **Backend / Auth / Storage**: Supabase (PostgreSQL, Auth, Row Level Security, Storage) with automatic fallback to a clearly labeled local Demo Mode when Supabase credentials are not set

## Getting Started

```bash
npm install
npm run dev
```

### Environment Variables (Optional for Cloud & AI)

Copy `.env.example` to `.env`:

- `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`: Connect to your Supabase project (run migrations in `supabase/migrations/` in order: `001_initial_schema.sql`, `002_rls_policies.sql`, `003_storage_buckets.sql`).
- `VITE_AI_PROVIDER`, `VITE_AI_API_KEY`, `VITE_AI_API_BASE_URL`, `VITE_AI_MODEL`, or `VITE_AI_PROXY_URL`: Enable live AI Coach briefings.

### Scripts

- `npm run dev` — Start Vite development server
- `npm run typecheck` — Run TypeScript compiler check (`tsc --noEmit`)
- `npm test` — Run Vitest test suite
- `npm run build` — Typecheck and build production bundle (`dist/`)
