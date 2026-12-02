# ShipYear — your 2026 as a story

Type a GitHub username, get the year back as a story: real numbers, an
archetype you earned, achievements with the numbers printed on them, and a
letter about the work. No login, no invented stats.

Netlify Unwrapped, Track 2 (work tools / year in review) entry. Vite +
React + TypeScript + Tailwind, with Netlify Functions doing all server work.

## Status — Slice 1 (submittable core)

- [x] **T-1.1** Scaffold: Vite + React + TS + Tailwind, public repo.
- [x] **T-1.2** `netlify/functions/review.ts` — `GET /api/review?u=<username>`
      returns real 2026 stats from GitHub GraphQL (`contributionsCollection`)
      + REST (profile, repos, languages, commit hours).
- [x] **T-1.3** Stats: totals, active days, streaks/silence, busiest day,
      peak month, weekday + hour distribution, language shares (forks
      excluded, non-fork repos pushed in 2026), defining project, PR/issue/
      review counts. Every number verified against `gh api` (see Tests).
- [x] **T-1.4** Story page: hero → calendar strip → rhythm → streaks →
      languages → defining project → archetype + achievements → letter →
      share card (PNG download via html-to-image + copyable link `/u/:username`).
      Template narrative in this slice — the AI Gateway narrative lands in
      Slice 2. Empty-year and not-found states render honestly.
- [ ] **T-1.5** Slice QA + Pintu confirmation in the browser.

## Setup (required before the live site works)

1. **GitHub token — Pintu's step.** Create a fine-grained PAT
   (public read-only) and set it as the Netlify env var `GITHUB_TOKEN`.
   The function reads it from the environment and never stores it.
   Without it, `GET /api/review` returns
   `503 { "error": "github_token_not_configured" }` — it never invents data
   to cover for a missing token.
2. **Netlify site — Pintu's step.** New site on a credit-based team,
   connected to this repo. First production deploy also activates the
   AI Gateway for Slice 2.

## API contract

`GET /api/review?u=<username>`

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | `{ review }` | Real 2026 stats; `review.cached` is `false` in Slice 1 (no Database cache yet), `review.narrativeFallback` is `true` (template prose; AI narrative lands in Slice 2). |
| 400 | `{ error: "invalid_username" }` | Bad username format. |
| 404 | `{ error: "user_not_found" }` | No public GitHub user by that name. |
| 502 | `{ error: "github_unavailable" }` | GitHub down, rate-limited, or unreachable. |
| 503 | `{ error: "github_token_not_configured" }` | `GITHUB_TOKEN` env var unset. |

## How the numbers are computed

- **Totals / calendar / streaks** — one GraphQL `contributionsCollection`
  query for 2026-01-01 → 2026-12-31. The calendar is the source of truth
  for active days, longest streak, longest silence, busiest day and peak month.
  The query sends a `Time-Zone: Asia/Kolkata` header: GitHub buckets
  contribution days in the requested timezone, and without it the numbers
  disagree with `gh api` (which sends the system timezone) and with the
  contribution graph as seen from IST. **Day-boundary caveat (verified
  2 Dec 2026):** identical GraphQL calls can return active-day counts
  differing by ±1 (observed 68 vs 67 active days, busiest day 58 vs 57,
  about 1 call in 6) as near-midnight contributions flip days between
  GitHub backend replicas. Totals are stable; ShipYear reports exactly
  what GitHub returns for that call.
- **Languages** — REST `/languages` per non-fork repo pushed in 2026,
  summed by byte count. Forks and stale repos are excluded.
- **Hour distribution** — a sample of up to 300 of the year's commits via
  search (`author:<user> committer-date:2026-01-01..2026-12-31`); the page
  always prints the sample size next to the peak hour. Hours are true UTC —
  commit timestamps carry offsets (e.g. `+05:30`) and are converted, never
  sliced as wall-clock.
- **Defining project** — the 12 most recently pushed non-fork repos of 2026,
  ranked by their 2026 commit counts (search per repo); stars break ties.
- **Archetype** — deterministic rules, first match wins: Night Owl (peak
  night hour holds ≥25% of sampled commits), Open Sourcer (≥25 PRs and ≥10
  reviews), Collaborator (≥20 PRs and ≥5 reviews or ≥10 issues), Explorer
  (≥6 languages over 2% each), Consistent (≥30-day streak), Builder
  (fallback). The facts that earned it are listed on the page.
- **Achievements** — awarded only when a real number crosses a threshold;
  the number is printed on the card.

## Honest-data policy

Unavailable data is shown as unavailable — never 0, never invented. A user
with zero public contributions gets “A quiet year on public GitHub” with the
profile facts that do exist (account age, public repo count). Private
activity is invisible to the GitHub API and the page says so where relevant.

## Develop

```sh
npm install
npm run dev        # Vite dev server (the /api proxy needs `netlify dev` on the live site; locally use the invoke script)
npm test           # vitest — stats + handler tests against real captured fixtures
npm run build      # typecheck + production build
```

Local live check of the function (needs a token in the environment only):

```sh
GITHUB_TOKEN=<token> npm run invoke-review -- pintu544
```

## License

MIT
