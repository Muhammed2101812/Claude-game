# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

"Gelgit" (working title) is a mobile-first browser puzzle game: the player drags the **Moon** around a tiny ocean planet to control tides (float ships to harbors, expose sand paths for villagers, avoid flooding villages). **Phase 0** (`docs/04-yol-haritasi.md`) tooling, folder structure, CI, and an empty 60 fps WebGL2 Three.js scene are in place.

The design docs are the source of truth and are written in **Turkish** (English technical terms kept). Write player-facing text and docs in Turkish too.

- `docs/01-oyun-tasarimi.md`: game design (mechanics, controls, scoring, visual/audio direction)
- `docs/02-teknik-mimari.md`: technical architecture (read before writing any code)
- `docs/03-bolum-tasarimi.md`: chapter/level design and the level JSON schema
- `docs/04-yol-haritasi.md`: phases with task checklists and acceptance criteria. Don't start a phase until the previous phase's criteria are met.

## Commands

- `npm run dev` — start local Vite dev server (`http://localhost:5173`)
- `npm run dev:host` — expose Vite dev server on LAN (`vite --host`) for phone testing
- `npm run build` — typecheck (`tsc --noEmit`) and build production bundle into `dist/`
- `npm run preview` / `npm run preview:host` — serve built `dist/` locally (or on LAN)
- `npm run typecheck` — run strict TypeScript typecheck
- `npm run lint` / `npm run lint:fix` — run ESLint (enforces `src/sim/` purity rules)
- `npm run format` / `npm run format:check` — format or check formatting with Prettier
- `npm test` — run all Vitest tests once
- `npm run test:watch` — run Vitest in watch mode
- `npx vitest run tests/rng.test.ts` — run a single Vitest test file (or add `-t "test name"` for a single test case)

## Stack

Three.js (WebGL2 `WebGLRenderer`, not WebGPU), TypeScript strict, Vite, pmndrs `postprocessing` for bloom, vanilla-TS DOM/CSS overlay for UI (no UI drawn in canvas), Vitest + Playwright (Phase 4), PWA on static hosting. Pin dependency versions exactly (`.npmrc` enforces `save-exact=true`, no `^`).

## Architecture invariants

These rules span several modules and are easy to break:

- **`src/sim/` must not import three.js.** The simulation is pure TypeScript so it runs in Node (tests, a headless level solver) and stays deterministic. Rendering reads sim state; sim never reads render state.
- **Fixed-timestep simulation** (1/60 s accumulator loop, frame dt clamped) with interpolated rendering. Determinism matters: same input sequence gives the same world state. "Rewind" and replay tests depend on it, so no `Math.random()` in sim (use the seeded `core/rng.ts`) and no wall-clock reads.
- **The tide formula exists twice and must stay in sync:** `src/sim/tide.ts` (CPU: ship drift, villager walkability, flooding) and `src/shaders/common/tide.glsl` (GPU: ocean displacement, foam, bioluminescence). Model: per body `h += amp * 0.5 * (3c² − 1)` with `c = dot(p, bodyDir)` (Legendre P2, giving bulges both toward and opposite the moon). Gradient and dh/dt are computed analytically (formulas in `docs/02-teknik-mimari.md` §3.3). If you change one copy, change the other.
- **The water follows a lagged body direction**, driven by a critically damped spring (`sim/bodies.ts`). Everything (shader uniforms, ships, previews) uses that lagged direction, not the raw player input. The only exception is the water-level preview contour, which uses the target direction on purpose.
- **Terrain has a single source**: `terrainHeight(p)` built from level-JSON stamps. It is baked into land mesh vertices and into an equirectangular `R16F` texture that the ocean shader samples for depth. Use half-float, not 32-bit float, because 32-bit float linear filtering isn't guaranteed on mobile.
- **Levels** are JSON in `src/levels/data/`, positions in `[lat, lon]` degrees, heights in units of tide amplitude relative to sea level. They are validated against `src/levels/schema.ts`.
- `src/editor/` is dev-only (`?editor`) and must not end up in the production bundle.

## Mobile constraints

- The primary target is portrait phones: 60 fps on mid-range and at least 30 fps on low-end.
- Performance budget: draw calls under 100 and fewer than 200k triangles. Use `InstancedMesh` for repeated objects and don't allocate in the frame loop.
- Quality tiers (`core/quality.ts`) are part of the design, not an afterthought.
- Input is Pointer Events only, with `touch-action: none` on the canvas and `100dvh` instead of `100vh`.
- iOS: resume audio on the first user tap, and use PWA standalone mode for fullscreen (the Fullscreen API doesn't work on iPhone).
- Handle WebGL context loss.
- Wrap `localStorage` access in try/catch.
