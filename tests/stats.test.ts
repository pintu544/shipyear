// Stats tests against REAL captured GitHub data (fixtures built from
// 2 Dec 2026 — see tests/fixtures/*.json). The pintu544 contribution
// calendar comes from the function's IST GitHub client capture.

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
  const stats = computeStats(toInput(pintu544Raw), new Date('2026-12-02T04:00:00Z'));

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
    expect(stats.activeDays).toBe(67);
    expect(stats.totalDays).toBe(336);
    expect(stats.daily.at(-1)?.date).toBe('2026-12-02');
    expect(stats.longestStreak).toEqual({ days: 26, start: '2026-10-10', end: '2026-11-04' });
    expect(stats.longestSilence).toEqual({ days: 105, start: '2026-01-01', end: '2026-04-15' });
  });

  it('finds the busiest day and peak month', () => {
    expect(stats.busiestDay).toEqual({ date: '2026-11-27', count: 57, weekdayLabel: 'Friday' });
    expect(stats.peakMonth).toEqual({ month: '2026-10', label: 'October', count: 459 });
  });

  it('distributes contributions across weekdays (0 = Sunday)', () => {
    expect(stats.weekdayDistribution.map((w) => w.count)).toEqual([
      155, 115, 128, 78, 145, 101, 99,
    ]);
    expect(stats.weekendShare).toBeCloseTo(254 / 821, 5);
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
    expect(archetype?.id).toBe('explorer');
    expect(archetype?.reasons.join(' ')).toContain('6 languages');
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
    expect(letter).toContain('became an Explorer');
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
    expect(pickArchetype(stats)?.id).toBe('open-sourcer');
    expect(templateNarrative(stats, pickArchetype(stats)).letter).toContain('became an Open Sourcer');
  });

  it('reports no defining project when no candidates are supplied', () => {
    expect(stats.definingProject).toBeNull();
  });
});

describe('empty year — honest zero state', () => {
  it('reports elapsed silence and omits the archetype and zero-count peaks', () => {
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
    const stats = computeStats(empty, new Date('2026-12-01T20:00:00Z'));
    expect(stats.totals.contributions).toBe(0);
    expect(stats.activeDays).toBe(0);
    expect(stats.longestStreak).toBeNull();
    expect(stats.longestSilence).toEqual({ days: 336, start: '2026-01-01', end: '2026-12-02' });
    expect(pickArchetype(stats)).toBeNull();
    const { scenes, letter } = templateNarrative(stats, pickArchetype(stats));
    expect(scenes.map((scene) => scene.title)).toEqual(['Quiet Year']);
    expect(letter).toContain('No public GitHub contributions');
    expect(JSON.stringify({ scenes, letter })).not.toMatch(/biggest month|busiest day|Builder/i);
    expect(stats.busiestDay.count).toBe(0);
  });
});
