// Server-side GitHub fetching for the review function (Slice 1).
// All calls are authenticated with GITHUB_TOKEN (a fine-grained PAT with
// public read-only scope, set as a Netlify env var by the maintainer). Unauthenticated
// server calls are NOT an option: every visitor would share 60 req/hr.
//
// Defining-project counts use repository history, leaving the search
// quota for the existing commit-hour sample.

import type { RawContributions, RawProfile, RawRepo } from './stats';

const API = 'https://api.github.com';
const YEAR = 2026;

export class GitHubUnavailable extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}
export class UserNotFound extends Error {}

interface FetchOpts {
  token: string;
  signal?: AbortSignal;
}

async function gh<T>(path: string, { token, signal }: FetchOpts): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'shipyear',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new GitHubUnavailable(`GitHub request failed: ${(err as Error).message}`);
  }
  if (res.status === 404 && path.startsWith('/users/')) throw new UserNotFound(path);
  if (!res.ok) {
    throw new GitHubUnavailable(`GitHub ${path} returned HTTP ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}

const CONTRIBUTIONS_QUERY = `
  query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalPullRequestReviewContributions
        totalRepositoryContributions
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount weekday } }
        }
      }
    }
  }
`;

export async function fetchContributions(
  login: string,
  opts: FetchOpts,
): Promise<RawContributions> {
  let res: Response;
  try {
    res = await fetch(`${API}/graphql`, {
      method: 'POST',
      signal: opts.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${opts.token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'shipyear',
        // GitHub buckets contribution days in the requested timezone.
        // Without this header it buckets in UTC, which shifts near-midnight
        // contributions a day and disagrees with `gh api` (which sends the
        // system timezone) and with the contribution graph as seen from IST.
        // ShipYear's primary user is in IST; bucket there.
        'Time-Zone': 'Asia/Kolkata',
      },
      body: JSON.stringify({
        query: CONTRIBUTIONS_QUERY,
        variables: {
          login,
          from: `${YEAR}-01-01T00:00:00Z`,
          to: `${YEAR}-12-31T23:59:59Z`,
        },
      }),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new GitHubUnavailable(`GitHub GraphQL failed: ${(err as Error).message}`);
  }
  if (!res.ok) {
    throw new GitHubUnavailable(`GitHub GraphQL returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    data?: { user?: { contributionsCollection?: RawContributions } | null };
    errors?: { message: string }[];
  };
  const cc = json.data?.user?.contributionsCollection;
  if (!cc) {
    // A null user here means the login does not exist.
    throw new UserNotFound(`user ${login}`);
  }
  return cc;
}

export async function fetchProfile(login: string, opts: FetchOpts): Promise<RawProfile> {
  return gh<RawProfile>(`/users/${encodeURIComponent(login)}`, opts);
}

export async function fetchAllRepos(login: string, opts: FetchOpts): Promise<RawRepo[]> {
  const repos: RawRepo[] = [];
  // Cap at 5 pages (500 repos) — enough for any realistic profile.
  for (let page = 1; page <= 5; page++) {
    const batch = await gh<RawRepo[]>(
      `/users/${encodeURIComponent(login)}/repos?per_page=100&type=owner&sort=updated&page=${page}`,
      opts,
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}

export async function fetchLanguages(
  fullNames: string[],
  opts: FetchOpts,
): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  const CONCURRENCY = 8;
  for (let i = 0; i < fullNames.length; i += CONCURRENCY) {
    const chunk = fullNames.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (full) => {
        try {
          const langs = await gh<Record<string, number>>(
            `/repos/${full}/languages`,
            opts,
          );
          return [full, langs] as const;
        } catch {
          // One repo's languages failing must not sink the review.
          return [full, {}] as const;
        }
      }),
    );
    for (const [full, langs] of results) out[full] = langs;
  }
  return out;
}

export interface CommitHoursResult {
  hours: number[];
  total: number;
}

export async function fetchCommitHours(login: string, opts: FetchOpts): Promise<CommitHoursResult> {
  // Search API: up to 1,000 results; we sample the first 3 pages (300).
  // Hours are UTC; the page labels them as such.
  const hours: number[] = [];
  let total = 0;
  for (let page = 1; page <= 3; page++) {
    const res = await gh<{
      total_count: number;
      items: { commit: { author: { date: string } } }[];
    }>(
      `/search/commits?q=${encodeURIComponent(`author:${login} committer-date:${YEAR}-01-01..${YEAR}-12-31`)}&per_page=100&page=${page}`,
      opts,
    );
    total = res.total_count;
    for (const item of res.items) {
      hours.push(new Date(item.commit.author.date).getUTCHours());
    }
    if (res.items.length < 100) break;
  }
  return { hours, total };
}

export async function fetchDefiningCandidates(
  login: string,
  repos: RawRepo[],
  opts: FetchOpts,
): Promise<{ repo: RawRepo; commits2026: number }[]> {
  // Count the author's commits on every candidate's default branch.
  // Repository history uses the core quota, not the 30/min search quota.
  const candidates = repos.filter(
    (repo) => !repo.fork && repo.pushed_at && repo.pushed_at >= `${YEAR}-01-01`,
  );
  const out: { repo: RawRepo; commits2026: number }[] = [];
  const batchSize = 8;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = await Promise.all(
      candidates.slice(i, i + batchSize).map(async (repo) => {
        let commits2026 = 0;
        const query = new URLSearchParams({
          author: login,
          since: `${YEAR}-01-01T00:00:00Z`,
          until: `${YEAR}-12-31T23:59:59Z`,
          per_page: '100',
        });

        for (let page = 1; ; page++) {
          query.set('page', String(page));
          try {
            const commits = await gh<unknown[]>(`/repos/${repo.full_name}/commits?${query}`, opts);
            commits2026 += commits.length;
            if (commits.length < 100) break;
          } catch (error) {
            // GitHub returns 409 when the repository has no commit history.
            if (page === 1 && error instanceof GitHubUnavailable && error.status === 409) break;
            throw error;
          }
        }
        return { repo, commits2026 };
      }),
    );
    out.push(...batch);
  }
  return out;
}
