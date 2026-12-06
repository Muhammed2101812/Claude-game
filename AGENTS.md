# AGENTS.md

Shared instructions for every AI coding agent working in this repository (Gemini, Claude Code, others). `CLAUDE.md` and `GEMINI.md` point here; keep project rules in this file only.

## Project status

"Gelgit" (working title) is a mobile-first browser puzzle game: the player drags the **Moon** around a tiny ocean planet to control tides (float ships to harbors, expose sand paths for villagers, avoid flooding villages).

**Phases 1–4 (MVP, 18 levels):** all tasks are done (briefs F1.1–F4.3 closed). Every acceptance criterion that needs a human is still pending with the user: real-device FPS (mid- and low-end), the Go/No-Go and Phase 2–3 playtests, 4G load time, and PWA install on iOS/Android. Don't open Phase 5 until the user confirms these.

The design docs are the source of truth. They are written in **Turkish**, with English technical terms kept. Write player-facing text and docs in Turkish too.

- `docs/01-oyun-tasarimi.md`: game design (mechanics, controls, scoring, visual/audio direction)
- `docs/02-teknik-mimari.md`: technical architecture. Read it before writing any code.
- `docs/03-bolum-tasarimi.md`: chapter/level design and the level JSON schema
- `docs/04-yol-haritasi.md`: phases with task checklists and acceptance criteria
- `docs/gorevler/`: task briefs (see Workflow)

## Workflow and roles

- **Claude Code is the lead.** It decides scope, writes the task briefs in `docs/gorevler/` and reviews the finished work.
- **The implementing agent (e.g. Gemini) executes the brief:**
  1. Work only on briefs whose header says `Durum: Açık`. Do the tasks in the brief and nothing outside its scope. Report unrelated problems you notice in the brief's "Notlar" section instead of fixing them.
  2. Every task has acceptance criteria. Satisfy them and add the tests the brief asks for.
  3. Before handing off, run all checks (see Commands); every one must pass.
  4. When done, set the brief's header to `Durum: İncelemede`, and briefly note in "Notlar" what changed and any deviation from the brief.
  5. Commit in logical steps. Commit messages are in Turkish and start with the brief code (e.g. `F1.1-G1: ...`).
- Tick roadmap checkboxes in `docs/04-yol-haritasi.md` only for **tasks**. Never mark an **acceptance criterion** as met when it needs a real device, a playtest or the user's judgment; only the user can confirm those.
- If something in the brief conflicts with the design docs or this file, don't guess. Write the question in "Notlar" and stop that task.

## Commands

Node.js 22+ is required (`.node-version`).

- `npm run dev`: start the local Vite dev server (`http://localhost:5173`)
- `npm run dev:host`: expose the dev server on the LAN for phone testing
- `npm run build`: typecheck (`tsc --noEmit`) and build the production bundle into `dist/`
- `npm run preview` / `npm run preview:host`: serve the built `dist/` locally or on the LAN
- `npm run typecheck`, `npm run lint` (`lint:fix`), `npm run format` (`format:check`)
- `npm test`: run all Vitest tests once. `npm run test:watch` runs them in watch mode.
- Run a single test file with `npx vitest run tests/tide.test.ts`. Add `-t "name"` to run one test case.

Full check before any hand-off, the same as CI (`.github/workflows/ci.yml`):

```bash
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
```

The deployed build is at https://claude-game.muhammedz191101.workers.dev/ (Cloudflare, built from the repo). Append `?debug` to the URL (locally or deployed) to show the FPS badge and load the `lil-gui` tuning panel on a phone.

## Stack

- Rendering: Three.js (WebGL2 `WebGLRenderer`, not WebGPU) with pmndrs `postprocessing` for bloom.
- Language and tools: TypeScript strict, Vite, Vitest. Playwright arrives in Phase 4.
- UI: vanilla-TS DOM/CSS overlay. No UI is drawn in the canvas.
- Dev-only tuning: lil-gui.
- Dependency versions are exact (`.npmrc` sets `save-exact=true`; never use `^`).

## Architecture invariants

These span several modules and are easy to break:

- **`src/sim/` must not import three.js**, nor `render/`, `ui/` or `editor/`. ESLint enforces this, along with a ban on `Math.random()` in sim. The sim is pure TypeScript so it runs in Node (tests, a future headless level solver) and stays deterministic. Rendering reads sim state; sim never reads render state.
- **Fixed-timestep simulation**: `core/loop.ts` runs a 1/60 s accumulator with frame dt clamped, and rendering is interpolated. The same input sequence must produce the same world state. Use the seeded `core/rng.ts`, and never read the wall clock inside sim.
- **The tide formula exists twice and must stay in sync.**
  - CPU copy: `src/sim/tide.ts`. GPU copy: `src/shaders/common/tide.glsl`.
  - The model, per body: `h += amp * 0.5 * (3c² − 1)` with `c = dot(p, bodyDir)` (Legendre P2). This gives bulges both toward and opposite the moon.
  - Gradient and dh/dt are computed analytically.
  - `dirToEquirectUV` is also duplicated, in `sim/vec3.ts` and the GLSL. Change both copies together.
- **GLSL includes**: shaders contain `// @include tide`. The mesh module replaces it with `tide.glsl` via `?raw` import (see `render/ocean/oceanMesh.ts`). There is no other shader preprocessor.
- **Lagged water vs. direct moon visual**: the moon mesh follows the player's *target* direction directly. The water, ships and everything else gameplay-related use the *lagged* direction from the critically damped spring in `sim/bodies.ts`. The only gameplay-side exception is the water-level preview contour, which deliberately uses the target direction (`uTargetBodies`).
- **Height units**: terrain and tide heights are in units of tide amplitude relative to sea level. Rendering multiplies both by the same `tideScale`; the land mesh and ocean uniform must always be updated together.
- **Terrain has a single source**: `terrainHeight(p)` (`sim/terrain.ts`), built from level stamps. It is baked into the land mesh vertices and into an equirectangular `R16F` HalfFloat texture that the ocean shader samples for depth. Don't switch to 32-bit float: linear filtering of 32-bit float textures isn't guaranteed on mobile.
- **Levels** (from Phase 2) are JSON in `src/levels/data/`. Positions are `[lat, lon]` in degrees, and files are validated against `src/levels/schema.ts`. `src/levels/dev/` holds dev/test levels (e.g. `dev-koy`): reachable with `?level=<id>`, but not part of the player-facing level order.
- `src/editor/` is dev-only (`?editor`, `npm run dev`) and must not end up in the production bundle. `main.ts` loads it with a dynamic import behind `import.meta.env.DEV`; `npm run smoke` greps `dist/` for editor strings. The game only exposes the small `GameHost` interface to it.

## Mobile constraints

- **Targets**: portrait phones first. 60 fps on mid-range, at least 30 fps on low-end.
- **Performance budget**: under 100 draw calls and under 200k triangles. Use `InstancedMesh` for repeated objects, and don't allocate in the frame loop or in pointer handlers.
- **Quality tiers** (`core/quality.ts`) are part of the design. Every new visual feature needs a decision for low, medium and high.
- **Input**: Pointer Events only, `touch-action: none` on the canvas, `100dvh` rather than `100vh`.
- **iOS**: resume audio on the first user tap. Fullscreen comes from PWA standalone mode, because the Fullscreen API doesn't work on iPhone.
- **Robustness**: handle WebGL context loss, and wrap every `localStorage` access in try/catch.
