# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Active Artifact

**`draft-evaluator`** (preview path `/`) — League of Legends Mid-Jungle Duo Evaluator.
- Frontend-only React + Vite app (no backend, no DB).
- Data is fetched directly from Lolalytics' public JSON endpoints (`a1.lolalytics.com/mega/?ep=counter` and `?ep=build-team`), which return permissive CORS headers, plus Riot Data Dragon for champion ID → name resolution.
- Snapshots are cached in `localStorage`; the "Re-scrape" button forces a live re-fetch so the data really is current.
- Allies are hardcoded (mids: Azir, Yasuo, Akali, Viktor; jgs: Volibear, Sejuani, Jax, Dr. Mundo). Enemy dropdowns are the union of every champion appearing in those 8 counter pages.
- Qualitative scores + descriptions for the 16 ally pairs are curated in `src/lib/data.ts` against patch 26.07/26.08 kits.
- Patches supported: `14`, `30`, `16.8`, `16.7`, `16.6` (per spec, rolls forward every 2 weeks).

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
