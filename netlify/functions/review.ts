// GET /api/review?u=<username> — ShipYear Slice 2.
//
// Pipeline: validate username → GitHub GraphQL (contributionsCollection) +
// REST (profile, repos, languages, commit hours) → compute stats,
// archetype, achievements → AI Gateway or template narrative → review JSON.
//
// Reviews carry `cached: false` until Slice 3 adds the Database cache.
//
// Status contract (DESIGN.md):
//   200 { review }            — real 2026 stats for a public user
//   400 { error: "invalid_username" }
//   404 { error: "user_not_found" }
//   502 { error: "github_unavailable" } — GitHub down / rate-limited / bad token
//   503 { error: "github_token_not_configured" } — GITHUB_TOKEN env var unset
//       (the maintainer's step: create a fine-grained PAT, public read-only, and set
//       it as the Netlify env var GITHUB_TOKEN. The function never invents
//       data to cover for a missing token.)

import {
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
import { aiNarrative } from './_shared/narrative';
import type { Review } from './_shared/types';
import { REVIEW_YEAR } from './_shared/types';

const USERNAME_RE = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,38})$/;

interface NetlifyEvent {
  queryStringParameters?: Record<string, string | undefined> | null;
  httpMethod?: string;
}

function json(statusCode: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

export async function handler(event: NetlifyEvent) {
  const username = (event.queryStringParameters?.u ?? '').trim();

  if (!USERNAME_RE.test(username)) {
    return json(400, {
      error: 'invalid_username',
      message: 'GitHub usernames use letters, numbers and hyphens.',
    });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.error('review function: GITHUB_TOKEN is not configured');
    return json(503, {
      error: 'github_token_not_configured',
      message: 'ShipYear is temporarily unavailable.',
    });
  }

  // 45s budget — inside Netlify's 60s sync function cap, with room to
  // serialise the response.
  const budgetMs = 45_000;
  const deadline = Date.now() + budgetMs;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), budgetMs);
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
    let narrativeOutcome = 'fallback:unknown';
    const narrative = await aiNarrative(
      stats, archetype, achievements, deadline - Date.now() - 3_000, {},
      (reason) => { narrativeOutcome = reason; },
    );
    console.log('shipyear narrative outcome:', narrativeOutcome);
    const { scenes, letter } = narrative ?? templateNarrative(stats, archetype);

    const review: Review = {
      username: stats.username,
      year: REVIEW_YEAR,
      stats,
      archetype,
      achievements,
      scenes,
      letter,
      cached: false,
      narrativeFallback: narrative === null,
      generatedAt: new Date().toISOString(),
    };
    return json(200, { review }, { 'X-ShipYear-Narrative': narrativeOutcome });
  } catch (err) {
    if (err instanceof UserNotFound) {
      return json(404, {
        error: 'user_not_found',
        message: `No public GitHub user by the name "${username}".`,
      });
    }
    console.error('review function failed', err);
    return json(502, {
      error: 'github_unavailable',
      message: 'The review could not be built right now; try again.',
    });
  } finally {
    clearTimeout(timeout);
  }
}
