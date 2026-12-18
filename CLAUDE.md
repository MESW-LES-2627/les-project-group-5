# CLAUDE.md

Guidance for AI coding assistants in this repository. Product scope: `docs/iterations/0/vision.md` and `docs/iterations/0/mvp.md`.

## Way of working

- The team rebuilds the code **step by step**, each person doing some steps. **Do only the step you were asked for.** Don't implement later steps or someone else's step.
- The team has little coding experience: keep code simple and readable, with small classes, clear names and comments that explain *why*.
- Don't add libraries, folders or packages without asking. Don't edit `CLAIM.md` or `retro.md` unless asked.
- Code, comments, commits and docs in English. Run `npm run check` before every commit.

## Stack

- TypeScript everywhere, in an npm workspaces monorepo: `packages/domain`, `packages/web`, and later `packages/server`.
- **Web:** Vite + plain TypeScript (no React or other UI framework), MediaPipe (`@mediapipe/tasks-vision`) for hand tracking, Web Audio API for sound.
- **Server:** Fastify only in the HTTP layer. Postgres hosted on Supabase, reached with `pg` (node-postgres) and hand-written SQL. **No ORM or query builder. Don't use `@supabase/supabase-js` or Supabase Auth** (project limitation). Manual dependency injection through constructors. `DATABASE_URL` lives in `packages/server/.env` (never committed).
- **Tools:** Vitest for tests, ESLint with `typescript-eslint` for lint and architecture rules.

## Architecture rules

1. `domain` never imports outside libraries (MediaPipe, Fastify, the database) and never uses browser APIs. ESLint (`no-restricted-imports`, `no-restricted-globals`) and the domain `tsconfig` (no `DOM` lib) enforce this.
2. MediaPipe sits behind the `HandTracker` and `FaceTracker` interfaces. Only their adapters import MediaPipe.
3. Audio sits behind a `Synth` interface. Only its adapter uses the Web Audio API.
4. `web` and `server` depend on `domain`. `domain` depends on nothing.
5. Server: one folder per feature in `packages/server/src/features/<feature>/`, with `controller → service → repository` inside it. Services depend on repository interfaces. Features don't import each other; shared code goes in `shared/`. Only `Postgres*.ts` files and `shared/database/` import `pg`; only `*Controller.ts` and `app.ts` import Fastify (ESLint enforces both).
6. The browser talks to the server only through `ApiClient`.
7. Use a design pattern only where it has a real reason in the code.
8. Server routes with a user's own data (settings, game progress...) use `requireUser` (`app.ts`) as `preHandler`, and take the user with `userOf(request)` (`shared/auth/`). Never take a user id from the URL or the body: the user always comes from the session (US-E2-05).
