// GET /api/review?u=<username> — ShipYear Slice 1.
//
// Pipeline: validate username → GitHub GraphQL (contributionsCollection) +
// REST (profile, repos, languages, commit hours) → compute stats,
// archetype, achievements, template narrative → return review JSON.
//
// Slice 1 has no Database cache and no AI Gateway, so every response
// carries `cached: false` and `narrativeFallback: true` (template prose).
// Slice 2 adds the Gateway narrative; Slice 3 adds the cache.
//
// Status contract (DESIGN.md):
//   200 { review }            — real 2026 stats for a public user
//   400 { error: "invalid_username" }
//   404 { error: "user_not_found" }
//   502 { error: "github_unavailable" } — GitHub down / rate-limited / bad token
//   503 { error: "github_token_not_configured" } — GITHUB_TOKEN env var unset
//       (Pintu's step: create a fine-grained PAT, public read-only, and set
//       it as the Netlify env var GITHUB_TOKEN. The function never invents
//       data to cover for a missing token.)

import {
  GitHubUnavailable,
  UserNotFound,
  fetchAllRepos,
  fetchCommitHours,
  fetchContributions,
  fetchDefiningCandidates,
  fetchLanguages,
  fetchProfile,
} from './_shared/github';
import {
  computeStats,
  pickAchievements,
  pickArchetype,
  templateNarrative,
} from './_shared/stats';
import type { Review } from './_shared/types';
import { REVIEW_YEAR } from './_shared/types';

const USERNAME_RE = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,38})$/;

interface NetlifyEvent {
  queryStringParameters?: Record<string, string | undefined> | null;
  httpMethod?: string;
}

function json(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export async function handler(event: NetlifyEvent) {
  const username = (event.queryStringParameters?.u ?? '').trim();

  if (!USERNAME_RE.test(username)) {
    return json(400, {
      error: 'invalid_username',
      message: 'Provide a valid GitHub username as ?u=<username>.',
    });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return json(503, {
      error: 'github_token_not_configured',
      message:
        'GITHUB_TOKEN is not set on this deployment. Set a GitHub fine-grained PAT (public read-only) as the GITHUB_TOKEN env var.',
    });
  }

  // 45s budget — inside Netlify's 60s sync function cap, with room to
  // serialise the response.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  const opts = { token, signal: controller.signal };

  try {
    const [profile, contributions] = await Promise.all([
      fetchProfile(username, opts),
      fetchContributions(username, opts),
    ]);

    const repos = await fetchAllRepos(username, opts);
    const pushed2026 = repos.filter(
      (r) => !r.fork && r.pushed_at && r.pushed_at >= `${REVIEW_YEAR}-01-01`,
    );

    const [languagesByRepo, { hours, total }, definingCandidates] = await Promise.all([
      fetchLanguages(
        pushed2026.map((r) => r.full_name),
        opts,
      ),
      fetchCommitHours(username, opts),
      fetchDefiningCandidates(username, repos, opts),
    ]);

    const stats = computeStats({
      profile,
      contributions,
      repos,
      languagesByRepo,
      commitHours: hours,
      commitSearchTotal: total,
      definingCandidates,
    });
    const archetype = pickArchetype(stats);
    const achievements = pickAchievements(stats);
    const { scenes, letter } = templateNarrative(stats, archetype);

    const review: Review = {
      username: stats.username,
      year: REVIEW_YEAR,
      stats,
      archetype,
      achievements,
      scenes,
      letter,
      cached: false,
      narrativeFallback: true,
      generatedAt: new Date().toISOString(),
    };
    return json(200, { review });
  } catch (err) {
    if (err instanceof UserNotFound) {
      return json(404, {
        error: 'user_not_found',
        message: `No public GitHub user by the name "${username}".`,
      });
    }
    if ((err as Error).name === 'AbortError') {
      return json(502, {
        error: 'github_unavailable',
        message: 'GitHub took too long to answer; try again.',
      });
    }
    if (err instanceof GitHubUnavailable) {
      return json(502, { error: 'github_unavailable', message: err.message });
    }
    console.error('review function unexpected error', err);
    return json(502, {
      error: 'github_unavailable',
      message: 'The review could not be built right now; try again.',
    });
  } finally {
    clearTimeout(timeout);
  }
}
