import { describe, expect, it, vi } from 'vitest';
import { aiNarrative, buildPrompt, parseNarrative, resolveModels } from '../netlify/functions/_shared/narrative';
import type { Achievement, Archetype, ReviewStats } from '../netlify/functions/_shared/types';

const providers = {
  anthropic: {
    models: {
      'claude-sonnet-5-9': {},
      'claude-sonnet-5-10': {},
      'claude-sonnet-4-20': {},
      'claude-sonnet-9-1-preview': {},
      'claude-opus-9-1': {},
    },
  },
  gemini: {
    models: {
      'gemini-3.9-flash': {},
      'gemini-3.10-flash': {},
      'gemini-2.20-flash': {},
      'gemini-9.1-flash-image': {},
      'gemini-9.1-flash-lite': {},
      'gemini-9.1-flash-preview': {},
    },
  },
};
const models = { anthropicModel: 'claude-sonnet-5-10', geminiModel: 'gemini-3.10-flash' };

const stats: ReviewStats = {
  username: 'octodev',
  displayName: 'Octo Dev',
  avatarUrl: 'https://example.test/avatar.png',
  profileUrl: 'https://example.test/octodev',
  bio: 'Private biography marker',
  accountCreatedAt: '2020-01-01',
  accountAgeYears: 6,
  publicRepos: 2,
  year: 2026,
  totals: { contributions: 42, commits: 42, pullRequests: 0, issues: 0, reviews: 0, reposCreated: 2 },
  activeDays: 12,
  totalDays: 365,
  longestStreak: { days: 3, start: '2026-02-01', end: '2026-02-03' },
  longestSilence: { days: 20, start: '2026-03-01', end: '2026-03-20' },
  busiestDay: { date: '2026-02-01', count: 12, weekdayLabel: 'Sunday' },
  peakMonth: { month: '2026-02', label: 'February', count: 30 },
  monthlyTotals: [{ month: '2026-02', label: 'February', count: 30 }],
  weekdayDistribution: [{ weekday: 0, label: 'Sunday', count: 21, share: 0.5 }],
  weekendShare: 0.5,
  hourDistribution: [{ hour: 14, count: 7 }],
  peakHour: { hour: 14, count: 7, label: '14:00 UTC' },
  hourSampleSize: 42,
  hourSampleTotal: 42,
  languages: [{ language: 'TypeScript', bytes: 125, share: 1 }],
  languagesAvailable: true,
  primaryLanguage: 'TypeScript',
  definingProject: {
    name: 'calendar',
    fullName: 'octodev/calendar',
    url: 'https://example.test/octodev/calendar',
    description: null,
    stars: 5,
    commits2026: 34,
    language: 'TypeScript',
  },
  daily: [{ date: '2026-02-02', count: 4, weekday: 1 }],
};
const archetype: Archetype = {
  id: 'builder', label: 'Builder', tagline: 'Make things', reasons: ['34 commits to calendar'],
};
const achievements: Achievement[] = [
  { id: 'steady', label: 'Steady', description: 'Made time to ship', value: '12 days', rarity: 'Common' },
];
const narrative = {
  scenes: ['Year', 'Rhythm', 'Streak', 'Stack', 'Project'].map((title) => ({
    title, body: 'You made 42 commits across 12 days.',
  })),
  letter: 'Dear Octo Dev,\n\nYou made time to build.\n\n— ShipYear',
};
const validJson = JSON.stringify(narrative);

describe('resolveModels', () => {
  it('selects the newest numeric Sonnet and Flash models and skips variants', async () => {
    const fetchCatalogue = vi.fn(async () => Response.json({ providers }));
    await expect(resolveModels(fetchCatalogue)).resolves.toEqual(models);
  });
});

describe('buildPrompt', () => {
  it('includes only the intended aggregate facts and attribution', () => {
    const prompt = buildPrompt(stats, archetype, achievements);
    const facts = JSON.parse(prompt.split('\n').at(-1)!);

    expect(facts).toEqual({
      name: 'Octo Dev',
      year: 2026,
      totals: stats.totals,
      activeDays: 12,
      longestStreak: stats.longestStreak,
      longestSilence: stats.longestSilence,
      busiestDay: stats.busiestDay,
      peakMonth: stats.peakMonth,
      weekendShare: 0.5,
      peakHour: stats.peakHour,
      languages: [{ language: 'TypeScript', share: 1 }],
      definingProject: { name: 'calendar', commits: 34, stars: 5, language: 'TypeScript' },
      archetype: { label: 'Builder', reasons: ['34 commits to calendar'] },
      achievements: [{ label: 'Steady', value: '12 days', rarity: 'Common' }],
    });
    expect(prompt).not.toContain(stats.daily[0].date);
    expect(prompt).not.toContain(stats.bio);
    expect(prompt).not.toContain('https://example.test');
  });
});

describe('parseNarrative', () => {
  it.each([validJson, '\`\`\`json\n' + validJson + '\n\`\`\`'])('accepts valid JSON case %#', (text) => {
    expect(parseNarrative(text)).toEqual(narrative);
  });

  it.each([
    ['wrong scene count', { ...narrative, scenes: narrative.scenes.slice(1) }],
    ['missing title', { ...narrative, scenes: [{ body: 'Body' }, ...narrative.scenes.slice(1)] }],
    ['missing body', { ...narrative, scenes: [{ title: 'Title' }, ...narrative.scenes.slice(1)] }],
    ['missing letter', { scenes: narrative.scenes }],
    ['blank letter', { ...narrative, letter: '  ' }],
    ['overlong title', { ...narrative, scenes: [{ ...narrative.scenes[0], title: 'A'.repeat(81) }, ...narrative.scenes.slice(1)] }],
    ['overlong body', { ...narrative, scenes: [{ ...narrative.scenes[0], body: 'A'.repeat(601) }, ...narrative.scenes.slice(1)] }],
    ['overlong letter', { ...narrative, letter: 'A'.repeat(2001) }],
  ])('rejects %s', (_, input) => {
    expect(parseNarrative(JSON.stringify(input))).toBeNull();
  });
});

function fakeClients() {
  const create = vi.fn();
  const generateContent = vi.fn();
  return {
    create,
    generateContent,
    dependencies: {
      models: async () => models,
      anthropic: () => ({ messages: { create } }),
      gemini: () => ({ models: { generateContent } }),
    },
  };
}

function anthropicText(text: string) {
  return { content: [{ type: 'text', text }] };
}

describe('aiNarrative', () => {
  it('uses the fetched catalogue when no model resolver is injected', async () => {
    const { create, dependencies } = fakeClients();
    const fetchCatalogue = vi.fn(async () => Response.json({ providers }));
    create.mockResolvedValueOnce(anthropicText(validJson));
    vi.stubGlobal('fetch', fetchCatalogue);

    try {
      const clients = { anthropic: dependencies.anthropic, gemini: dependencies.gemini };
      await expect(aiNarrative(stats, archetype, achievements, 1000, clients)).resolves.toEqual(narrative);
      expect(fetchCatalogue).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ model: models.anthropicModel }), expect.anything(),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries invalid Anthropic output once on the same model with a JSON reminder', async () => {
    const { create, generateContent, dependencies } = fakeClients();
    create.mockResolvedValueOnce(anthropicText('invalid JSON'))
      .mockResolvedValueOnce(anthropicText(validJson));

    await expect(aiNarrative(stats, archetype, achievements, 1000, dependencies)).resolves.toEqual(narrative);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenNthCalledWith(1, expect.objectContaining({ model: models.anthropicModel }), expect.anything());
    expect(create).toHaveBeenNthCalledWith(2, expect.objectContaining({
      model: models.anthropicModel,
      messages: [{ role: 'user', content: expect.stringContaining('Reminder: return only valid JSON') }],
    }), expect.anything());
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('switches straight to Gemini after an Anthropic error', async () => {
    const { create, generateContent, dependencies } = fakeClients();
    create.mockRejectedValueOnce(new Error('Anthropic unavailable'));
    generateContent.mockResolvedValueOnce({ text: validJson });

    await expect(aiNarrative(stats, archetype, achievements, 1000, dependencies)).resolves.toEqual(narrative);
    expect(create).toHaveBeenCalledTimes(1);
    expect(generateContent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ model: models.geminiModel }));
  });

  it('returns null when both providers fail', async () => {
    const { create, generateContent, dependencies } = fakeClients();
    create.mockResolvedValue(anthropicText('invalid JSON'));
    generateContent.mockRejectedValueOnce(new Error('Gemini unavailable'));

    await expect(aiNarrative(stats, archetype, achievements, 1000, dependencies)).resolves.toBeNull();
    expect(create).toHaveBeenCalledTimes(2);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });
});
