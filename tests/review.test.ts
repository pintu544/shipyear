// Handler tests: status contract only, with fetch mocked.
// The happy path replays the real pintu544 fixture through the same
// GitHub client code the function uses in production.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../netlify/functions/review';
import pintu544Raw from './fixtures/pintu544.json';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function mockFetchForFixture() {
  const reposByPage = (page: number) => {
    const start = (page - 1) * 100;
    return pintu544Raw.repos.slice(start, start + 100);
  };
  return vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/graphql')) {
      return jsonResponse(200, {
        data: { user: { contributionsCollection: pintu544Raw.user.contributionsCollection } },
      });
    }
    if (u.includes('/users/pintu544/repos')) {
      const page = Number(new URL(u).searchParams.get('page') ?? '1');
      return jsonResponse(200, reposByPage(page));
    }
    if (u.includes('/users/pintu544')) {
      return jsonResponse(200, pintu544Raw.profile);
    }
    if (u.includes('/languages')) {
      const full = u.replace('https://api.github.com/repos/', '').replace('/languages', '');
      const langsByRepo = pintu544Raw.languagesByRepo as Record<string, Record<string, number>>;
      return jsonResponse(200, langsByRepo[full] ?? {});
    }
    if (u.includes('/search/commits')) {
      if (u.includes('repo%3A')) {
        // Defining-project candidate counts (measured 2 Dec 2026).
        const counts: Record<string, number> = {
          'pintu544%2Fshipyear': 0,
          'pintu544%2Fshelfcheck': 17,
          'pintu544%2Fwardwatch-indore': 4,
          'pintu544%2Fmandiboli': 5,
          'pintu544%2Fagent-done-checker': 34,
          'pintu544%2Fclaimcheck': 7,
          'pintu544%2Fpaisaproof': 12,
          'pintu544%2Ffaultline': 26,
          'pintu544%2Ftogglepilot': 19,
          'pintu544%2Fai-builds-my-website': 6,
          'pintu544%2Fspendguard': 5,
          'pintu544%2Fsmart-login-guardian': 4,
        };
        const key = Object.keys(counts).find((k) => u.includes(k)) ?? '';
        return jsonResponse(200, { total_count: counts[key] ?? 0, items: [] });
      }
      return jsonResponse(200, {
        total_count: pintu544Raw.commitSearchTotal,
        items: pintu544Raw.commitHours.map((h) => ({
          commit: { author: { date: `2026-06-15T${String(h).padStart(2, '0')}:00:00Z` } },
        })),
      });
    }
    return jsonResponse(404, { message: 'Not Found' });
  });
}

describe('review handler', () => {
  beforeEach(() => {
    process.env.GITHUB_TOKEN = 'test-token';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GITHUB_TOKEN;
  });

  it('returns 400 for an invalid username', async () => {
    const res = await handler({ queryStringParameters: { u: 'not a user!' } });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('invalid_username');
  });

  it('returns 503 when GITHUB_TOKEN is unset', async () => {
    delete process.env.GITHUB_TOKEN;
    const res = await handler({ queryStringParameters: { u: 'pintu544' } });
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body).error).toBe('github_token_not_configured');
  });

  it('returns 404 for an unknown user', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).endsWith('/graphql')) {
          return jsonResponse(200, { data: { user: null } });
        }
        return jsonResponse(404, { message: 'Not Found' });
      }),
    );
    const res = await handler({ queryStringParameters: { u: 'definitely-not-a-real-user-xyz' } });
    expect(res.statusCode).toBe(404);
    expect(JSON.parse(res.body).error).toBe('user_not_found');
  });

  it('returns a real review for pintu544 from fixture-backed GitHub', async () => {
    vi.stubGlobal('fetch', mockFetchForFixture());
    const res = await handler({ queryStringParameters: { u: 'pintu544' } });
    expect(res.statusCode).toBe(200);
    const { review } = JSON.parse(res.body);
    expect(review.stats.totals.contributions).toBe(821);
    expect(review.stats.totals.commits).toBe(684);
    expect(review.archetype.id).toBe('explorer');
    expect(review.stats.definingProject.name).toBe('agent-done-checker');
    expect(review.stats.definingProject.commits2026).toBe(34);
    expect(review.cached).toBe(false);
    expect(review.narrativeFallback).toBe(true);
    expect(review.achievements.map((a: { id: string }) => a.id)).toEqual([
      'five-hundred-club',
      'century-month',
      'shipwright',
      'pull-request-pro',
      'polyglot',
    ]);
  });
});
