// Handler tests: status contract only, with fetch mocked.
// The happy path replays the real pintu544 fixture through the same
// GitHub client code the function uses in production.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../netlify/functions/review';
import pintu544Raw from './fixtures/pintu544.json';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function mockFetchForFixture(
  additionalCounts: Record<string, number> = {},
  graph = pintu544Raw.user.contributionsCollection,
  searchStatus = 200,
) {
  const counts = new Map(
    pintu544Raw.definingCandidates.map(({ repo, commits2026 }) => [repo.full_name, commits2026]),
  );
  const reposByPage = (page: number) => {
    const start = (page - 1) * 100;
    return pintu544Raw.repos.slice(start, start + 100);
  };
  return vi.fn(async (url: string) => {
    const u = String(url);
    if (u.endsWith('/graphql')) {
      return jsonResponse(200, {
        data: { user: { contributionsCollection: graph } },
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
    const request = new URL(u);
    const repository = request.pathname.match(/^\/repos\/(.+)\/commits$/)?.[1];
    if (repository) {
      const count = additionalCounts[repository] ?? counts.get(repository) ?? 0;
      const page = Number(request.searchParams.get('page'));
      const pageSize = Number(request.searchParams.get('per_page'));
      return jsonResponse(200, Array(Math.max(0, Math.min(pageSize, count - (page - 1) * pageSize))).fill({}));
    }
    if (u.includes('/search/commits')) {
      if (searchStatus !== 200) return jsonResponse(searchStatus, {});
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

  it('ranks the 13th most recently pushed repo first when it has the most 2026 commits', async () => {
    const rankedByPush = pintu544Raw.repos
      .filter((repo) => !repo.fork && repo.pushed_at && repo.pushed_at >= '2026-01-01')
      .sort((a, b) => b.pushed_at!.localeCompare(a.pushed_at!));
    expect(rankedByPush[12].name).toBe('replyforge-hybrid');

    const fetchMock = mockFetchForFixture({ 'pintu544/replyforge-hybrid': 144 });
    vi.stubGlobal('fetch', fetchMock);
    const res = await handler({ queryStringParameters: { u: 'pintu544' } });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).review.stats.definingProject).toMatchObject({
      name: 'replyforge-hybrid',
      commits2026: 144,
    });
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('/search/commits'))).toHaveLength(3);
  });

  it('returns a null archetype and a quiet-year letter when the calendar is empty', async () => {
    vi.stubGlobal('fetch', mockFetchForFixture({}, {
      totalCommitContributions: 0,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      totalRepositoryContributions: 0,
      restrictedContributionsCount: 0,
      contributionCalendar: { totalContributions: 0, weeks: [] },
    }));
    const res = await handler({ queryStringParameters: { u: 'pintu544' } });
    expect(res.statusCode).toBe(200);
    const { review } = JSON.parse(res.body);
    expect(review.archetype).toBeNull();
    expect(review.letter).toContain('No public GitHub contributions');
    expect(JSON.stringify({ letter: review.letter, scenes: review.scenes }))
      .not.toMatch(/biggest month|busiest day|Builder/i);
  });

  it('keeps upstream error details out of the API response', async () => {
    vi.stubGlobal('fetch', mockFetchForFixture({}, undefined, 403));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await handler({ queryStringParameters: { u: 'pintu544' } });
      expect(res.statusCode).toBe(502);
      expect(JSON.parse(res.body)).toEqual({
        error: 'github_unavailable',
        message: 'The review could not be built right now; try again.',
      });
      expect(log).toHaveBeenCalledWith('review function failed', expect.any(Error));
    } finally {
      log.mockRestore();
    }
  });
});
