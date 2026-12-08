# INKDOM v0.12 — Playtest-Ready Beta (short plan)

Date: 2026-12-08 · From: 0.11.0-alpha (`main` @ 03c45c0) · Branch: `feature/v0.12-playtest-ready` → `dev` → `main`

## Goal
Turn the 0.11 alpha (built and unit-tested, but not deployed or browser-tested) into a build that real players can open from a URL and play online, with data saved, so the first playtest can run.

## Branch workflow
- `main`: released builds only. Merge from `dev` when a milestone passes its checklist.
- `dev`: integration. All feature branches merge here first.
- `feature/*`: one per work item, branched from `dev`, merged back by PR after `npm run typecheck && npm run lint && npm test` pass.

## Work items

| ID | Work | Done when | Est. |
|---|---|---|---|
| P1 | **Go live:** apply the 3 Supabase migrations in order, set env keys, deploy the web app (Vercel) and game server (Render, `render.yaml`) | `/api/health` reports every feature configured; online quick match works between two machines (KNOWN_ISSUES #1, #9, #13, #14) | 1 d |
| P2 | **Browser checks:** run TEST_CHECKLIST T-01…T-18 in Chrome and Edge, plus combat feel and online play; fix S1/S2 bugs | Checklist all pass; bug list filed (#8, #18) | 2 d |
| P3 | **Payments in test mode:** run manual tests M-1…M-8 against Stripe and NOWPayments test accounts | Points credited exactly once; refund path verified (#10) | 1 d |
| P4 | **Online feel:** client-side prediction + reconciliation for your own boss, using the existing seam in `src/game/net` | Own boss responds instantly at 150 ms simulated ping; no desync in a 50-match server soak (#15) | 3 d |
| P5 | **Balance pass:** tune capture/decay/respawn/defender spawns with `npm run balance` | CPU-vs-CPU attacker win rate 45–60% over 500 matches (#2) | 1 d |
| P6 | **Motion polish:** replace the weak lead_hook, overhand and block_high clips | Clips read clearly in-game; `mocap.test.ts` passes (#16) | 1 d |
| P7 | **First real services:** Profile and Leaderboard read real match history from Supabase instead of mocks; set their registry status to `live` | Online match result shows on both players' profiles and the leaderboard (#17) | 2 d |
| P8 | **Abuse safety:** move API rate limits to a shared store (e.g. Upstash) | Limits hold across server instances (#7) | 0.5 d |
| P9 | **Playtest round:** 8–10 players using PLAYTEST_KIT; read `playtest_summary` | Metrics and feedback collected; v0.13 priorities chosen | 2 d |

Order: P1 → P2 → (P3, P4, P5, P6, P8 in parallel) → P7 → P9. Total ≈ 13.5 days.

## Out of scope (later milestones)
Territory persistence, teams/factions, boss editor stats, bot hangar, commander overlay, events/seasons, mobile/touch, rating-based matchmaking.

## Release gate for 0.12.0-beta
All P1–P8 "done when" checks met, `npm test` + 500-match soak green, no open S1/S2 bugs, KNOWN_ISSUES.md and README updated, `dev` merged to `main` and tagged `v0.12.0-beta`.
