// Stats tests against REAL captured GitHub data (fixtures built from
// `gh api` on 2 Dec 2026 — see tests/fixtures/*.json). Every expected
// number below was independently computed from the same raw data with a
// Python script, so a passing test means the TypeScript computation
// matches a second implementation, not itself.

import { describe, expect, it } from 'vitest';
import {
  computeStats,
  pickAchievements,
  pickArchetype,
  templateNarrative,
  type StatsInput,
} from '../netlify/functions/_shared/stats';
import pintu544Raw from './fixtures/pintu544.json';
import sindresorhusRaw from './fixtures/sindresorhus.json';

function toInput(raw: typeof pintu544Raw | typeof sindresorhusRaw): StatsInput {
  return {
    profile: raw.profile as unknown as StatsInput['profile'],
    contributions: raw.user
      .contributionsCollection as unknown as StatsInput['contributions'],
    repos: raw.repos as unknown as StatsInput['repos'],
    languagesByRepo: raw.languagesByRepo as unknown as Record<string, Record<string, number>>,
    commitHours: raw.commitHours,
    commitSearchTotal: raw.commitSearchTotal,
    definingCandidates: (raw.definingCandidates as unknown as StatsInput['definingCandidates']) ?? [],
  };
}

describe('pintu544 — real 2026 data', () => {
  const stats = computeStats(toInput(pintu544Raw));

  it('matches the GraphQL totals exactly', () => {
    expect(stats.totals).toEqual({
      contributions: 821,
      commits: 684,
      pullRequests: 40,
      issues: 1,
      reviews: 0,
      reposCreated: 96,
    });
  });

  it('counts active days, streaks and silence', () => {
    expect(stats.activeDays).toBe(68);
    expect(stats.totalDays).toBe(365);
    expect(stats.longestStreak).toEqual({ days: 26, start: '2026-10-10', end: '2026-11-04' });
    expect(stats.longestSilence).toEqual({ days: 105, start: '2026-01-01', end: '2026-04-15' });
  });

  it('finds the busiest day and peak month', () => {
    expect(stats.busiestDay).toEqual({ date: '2026-11-27', count: 58, weekdayLabel: 'Friday' });
    expect(stats.peakMonth).toEqual({ month: '2026-10', label: 'October', count: 459 });
  });

  it('distributes contributions across weekdays (0 = Sunday)', () => {
    expect(stats.weekdayDistribution.map((w) => w.count)).toEqual([
      158, 112, 130, 77, 143, 103, 98,
    ]);
    expect(stats.weekendShare).toBeCloseTo(256 / 821, 5);
  });

  it('shares languages from non-fork repos pushed in 2026', () => {
    expect(stats.languages[0].language).toBe('TypeScript');
    expect(stats.languages[0].share).toBeCloseTo(0.516, 2);
    expect(stats.languages[1].language).toBe('JavaScript');
    expect(stats.languages[1].share).toBeCloseTo(0.172, 2);
    expect(stats.languages[2].language).toBe('Python');
    expect(stats.languages[3].language).toBe('HTML');
    expect(stats.languages.length).toBe(14);
    expect(stats.languages.filter((l) => l.share >= 0.02).length).toBe(6);
    expect(stats.primaryLanguage).toBe('TypeScript');
    expect(stats.languagesAvailable).toBe(true);
  });

  it('picks the defining project by 2026 commits', () => {
    expect(stats.definingProject?.name).toBe('agent-done-checker');
    expect(stats.definingProject?.commits2026).toBe(34);
  });

  it('assigns the Explorer archetype with earned facts', () => {
    const archetype = pickArchetype(stats);
    expect(archetype.id).toBe('explorer');
    expect(archetype.reasons.join(' ')).toContain('6 languages');
  });

  it('awards only achievements whose thresholds were really crossed', () => {
    const ids = pickAchievements(stats).map((a) => a.id);
    expect(ids).toEqual([
      'five-hundred-club',
      'century-month',
      'shipwright',
      'pull-request-pro',
      'polyglot',
    ]);
    const shipwright = pickAchievements(stats).find((a) => a.id === 'shipwright');
    expect(shipwright?.value).toBe('96 repos created');
  });

  it('builds a template narrative that quotes real numbers', () => {
    const { scenes, letter } = templateNarrative(stats, pickArchetype(stats));
    expect(scenes.length).toBeGreaterThanOrEqual(4);
    expect(scenes[0].body).toContain('821 contributions');
    expect(letter).toContain('Explorer');
    expect(letter).toContain('459');
  });

  it('reports the hour sample honestly', () => {
    expect(stats.hourSampleSize).toBe(100);
    expect(stats.hourSampleTotal).toBe(766);
    expect(stats.peakHour.hour).toBe(4);
    expect(stats.peakHour.count).toBe(17);
  });
});

describe('sindresorhus — real 2026 data', () => {
  const stats = computeStats(toInput(sindresorhusRaw));

  it('matches the GraphQL totals exactly', () => {
    expect(stats.totals.contributions).toBe(6333);
    expect(stats.totals.commits).toBe(5210);
    expect(stats.totals.pullRequests).toBe(991);
    expect(stats.totals.issues).toBe(34);
    expect(stats.totals.reviews).toBe(72);
  });

  it('assigns the Open Sourcer archetype', () => {
    expect(pickArchetype(stats).id).toBe('open-sourcer');
  });

  it('reports no defining project when no candidates are supplied', () => {
    expect(stats.definingProject).toBeNull();
  });
});

describe('empty year — honest zero state', () => {
  it('reports zero totals, a full-year silence, and no streak', () => {
    const empty = toInput(pintu544Raw);
    const weeks = empty.contributions.contributionCalendar.weeks.map((w) => ({
      contributionDays: w.contributionDays.map((d) => ({ ...d, contributionCount: 0 })),
    }));
    empty.contributions = {
      ...empty.contributions,
      totalCommitContributions: 0,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      totalRepositoryContributions: 0,
      contributionCalendar: { totalContributions: 0, weeks },
    };
    empty.definingCandidates = [];
    const stats = computeStats(empty);
    expect(stats.totals.contributions).toBe(0);
    expect(stats.activeDays).toBe(0);
    expect(stats.longestStreak).toBeNull();
    expect(stats.longestSilence.days).toBe(365);
    expect(stats.busiestDay.count).toBe(0);
  });
});
