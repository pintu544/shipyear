// Pure stats computation for ShipYear Slice 1.
//
// Input is raw public GitHub data (GraphQL contributionsCollection +
// REST profile/repos/languages + commit-search hours). Output is the
// ReviewStats + deterministic archetype + achievements + template
// narrative. No network, no AI — every number is traceable to the input,
// which is what makes the numbers verifiable against `gh api`.
//
// Honest-data policy (SPEC req 9): anything we cannot see is reported as
// unavailable, never as 0 and never invented. In particular:
// - a user with zero public contributions gets an honest empty year;
// - language shares only cover non-fork repos pushed in 2026;
// - the hour distribution is a sample (search API, max 300 commits) and
//   its sample size is always reported next to it.

import {
  REVIEW_YEAR,
  type Achievement,
  type Archetype,
  type DefiningProject,
  type ReviewStats,
  type Scene,
} from './types';

export interface RawContributions {
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  totalIssueContributions: number;
  totalPullRequestReviewContributions: number;
  totalRepositoryContributions: number;
  contributionCalendar: {
    totalContributions: number;
    weeks: {
      contributionDays: {
        date: string;
        contributionCount: number;
        weekday: number;
      }[];
    }[];
  };
}

export interface RawRepo {
  name: string;
  full_name: string;
  fork: boolean;
  stargazers_count: number;
  pushed_at: string | null;
  language: string | null;
  description: string | null;
  html_url: string;
}

export interface RawProfile {
  login: string;
  name: string | null;
  avatar_url: string | null;
  html_url: string;
  bio: string | null;
  created_at: string;
  public_repos: number;
}

export interface StatsInput {
  profile: RawProfile;
  contributions: RawContributions;
  repos: RawRepo[];
  /** full_name -> { language -> bytes } (REST /languages per repo). */
  languagesByRepo: Record<string, Record<string, number>>;
  /** UTC hours (0-23) of sampled 2026 commits, from search/commits. */
  commitHours: number[];
  /** Total matching commits the search API reports (sample may be smaller). */
  commitSearchTotal: number;
  /** Defining-project candidates with their 2026 commit counts. */
  definingCandidates: { repo: RawRepo; commits2026: number }[];
}

const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const YEAR_START = `${REVIEW_YEAR}-01-01`;

function parseDate(s: string): Date {
  // Parse as UTC midnight to avoid local-timezone drift.
  return new Date(`${s}T00:00:00Z`);
}

function formatHourUTC(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour < 12 ? 'AM' : 'PM';
  return `${h12} ${ampm} UTC`;
}

const calendarDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

export function computeStats(input: StatsInput, now = new Date()): ReviewStats {
  const { profile, contributions, repos } = input;
  const calendar = contributions.contributionCalendar;

  const today = calendarDate.format(now);
  const daily = calendar.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.date <= today)
    .map((d) => ({ date: d.date, count: d.contributionCount, weekday: d.weekday }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const totalDays = daily.length;
  const activeDays = daily.filter((d) => d.count > 0).length;

  // Longest streak / longest silence: single pass over the sorted days.
  let longestStreak: ReviewStats['longestStreak'] = null;
  // No zero-contribution day at all → silence is genuinely 0 days.
  let longestSilence = { days: 0, start: YEAR_START, end: YEAR_START };
  let runDays = 0;
  let runStart = '';
  let runActive = false;
  let prevDate: Date | null = null;

  const closeRun = (endDate: string) => {
    if (runDays === 0) return;
    if (runActive) {
      if (!longestStreak || runDays > longestStreak.days) {
        longestStreak = { days: runDays, start: runStart, end: endDate };
      }
    } else if (runDays > longestSilence.days) {
      longestSilence = { days: runDays, start: runStart, end: endDate };
    }
  };

  for (const d of daily) {
    const date = parseDate(d.date);
    const active = d.count > 0;
    const contiguous =
      prevDate !== null && date.getTime() - prevDate.getTime() === 24 * 60 * 60 * 1000;
    if (!contiguous || active !== runActive || runDays === 0) {
      if (runDays > 0 && prevDate !== null) {
        closeRun(new Date(prevDate.getTime()).toISOString().slice(0, 10));
      }
      runDays = 1;
      runStart = d.date;
      runActive = active;
    } else {
      runDays += 1;
    }
    prevDate = date;
  }
  if (runDays > 0 && prevDate !== null) {
    closeRun(new Date(prevDate.getTime()).toISOString().slice(0, 10));
  }

  const busiest = daily.reduce(
    (best, d) => (d.count > best.count ? d : best),
    { date: daily[0]?.date ?? YEAR_START, count: 0, weekday: 0 },
  );

  const monthlyTotals = MONTH_LABELS.map((label, i) => {
    const month = `${REVIEW_YEAR}-${String(i + 1).padStart(2, '0')}`;
    const count = daily
      .filter((d) => d.date.startsWith(month))
      .reduce((sum, d) => sum + d.count, 0);
    return { month, label, count };
  });
  const peakMonth = monthlyTotals.reduce((best, m) => (m.count > best.count ? m : best));

  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of daily) weekdayCounts[d.weekday] += d.count;
  const total = calendar.totalContributions;
  const weekdayDistribution = WEEKDAY_LABELS.map((label, weekday) => ({
    weekday,
    label,
    count: weekdayCounts[weekday],
    share: total > 0 ? weekdayCounts[weekday] / total : 0,
  }));
  const weekendShare = total > 0 ? (weekdayCounts[0] + weekdayCounts[6]) / total : 0;

  const hourCounts = new Array<number>(24).fill(0);
  for (const h of input.commitHours) {
    if (h >= 0 && h < 24) hourCounts[h] += 1;
  }
  const hourDistribution = hourCounts.map((count, hour) => ({ hour, count }));
  const peakHourIdx = hourCounts.reduce((best, c, i) => (c > hourCounts[best] ? i : best), 0);
  const peakHour = {
    hour: peakHourIdx,
    count: hourCounts[peakHourIdx],
    label: formatHourUTC(peakHourIdx),
  };

  // Languages: non-fork repos pushed in 2026 only — the year's real work.
  const langBytes = new Map<string, number>();
  let languagesAvailable = false;
  for (const repo of repos) {
    if (repo.fork) continue;
    if (!repo.pushed_at || repo.pushed_at < YEAR_START) continue;
    const langs = input.languagesByRepo[repo.full_name];
    if (!langs) continue;
    languagesAvailable = true;
    for (const [lang, bytes] of Object.entries(langs)) {
      langBytes.set(lang, (langBytes.get(lang) ?? 0) + bytes);
    }
  }
  const totalBytes = [...langBytes.values()].reduce((a, b) => a + b, 0);
  const languages = [...langBytes.entries()]
    .map(([language, bytes]) => ({
      language,
      bytes,
      share: totalBytes > 0 ? bytes / totalBytes : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes);

  // Defining project: most 2026 commits among the candidates, stars break ties.
  let definingProject: DefiningProject | null = null;
  for (const { repo, commits2026 } of input.definingCandidates) {
    if (commits2026 <= 0) continue;
    if (
      definingProject === null ||
      commits2026 > definingProject.commits2026 ||
      (commits2026 === definingProject.commits2026 &&
        repo.stargazers_count > definingProject.stars)
    ) {
      definingProject = {
        name: repo.name,
        fullName: repo.full_name,
        url: repo.html_url,
        description: repo.description,
        stars: repo.stargazers_count,
        commits2026,
        language: repo.language,
      };
    }
  }

  const accountAgeYears =
    (Date.parse(`${REVIEW_YEAR}-12-31T00:00:00Z`) - Date.parse(profile.created_at)) /
    (365.25 * 24 * 60 * 60 * 1000);

  return {
    username: profile.login,
    displayName: profile.name,
    avatarUrl: profile.avatar_url,
    profileUrl: profile.html_url,
    bio: profile.bio,
    accountCreatedAt: profile.created_at,
    accountAgeYears: Math.max(0, Math.floor(accountAgeYears)),
    publicRepos: profile.public_repos,
    year: REVIEW_YEAR,
    totals: {
      contributions: calendar.totalContributions,
      commits: contributions.totalCommitContributions,
      pullRequests: contributions.totalPullRequestContributions,
      issues: contributions.totalIssueContributions,
      reviews: contributions.totalPullRequestReviewContributions,
      reposCreated: contributions.totalRepositoryContributions,
    },
    activeDays,
    totalDays,
    longestStreak,
    longestSilence,
    busiestDay: {
      date: busiest.date,
      count: busiest.count,
      weekdayLabel: WEEKDAY_LABELS[busiest.weekday],
    },
    peakMonth,
    monthlyTotals,
    weekdayDistribution,
    weekendShare,
    hourDistribution,
    peakHour,
    hourSampleSize: input.commitHours.length,
    hourSampleTotal: input.commitSearchTotal,
    languages,
    languagesAvailable,
    primaryLanguage: languages[0]?.language ?? null,
    definingProject,
    daily,
  };
}

// ---------------------------------------------------------------------------
// Archetype: exactly one, by deterministic rules, first match wins.
// The facts that earned it are listed so the page can show its working.
// ---------------------------------------------------------------------------

export function pickArchetype(stats: ReviewStats): Archetype | null {
  const t = stats.totals;
  if (t.contributions === 0) return null;
  const langsOver2 = stats.languages.filter((l) => l.share >= 0.02).length;
  const nightHours = [22, 23, 0, 1, 2, 3, 4, 5];

  // Night Owl needs a real concentration, not a thin plurality: the peak
  // night hour must hold >= 25% of the sampled commits (sample >= 50).
  // A 100-commit sample with a 12% peak (e.g. sindresorhus: 12/100 at
  // 1 AM) is spread-out work, not night work.
  const nightShare =
    stats.hourSampleSize > 0 ? stats.peakHour.count / stats.hourSampleSize : 0;
  if (
    nightHours.includes(stats.peakHour.hour) &&
    stats.hourSampleSize >= 50 &&
    nightShare >= 0.25
  ) {
    return {
      id: 'night-owl',
      label: 'Night Owl',
      tagline: 'Your best work happens after dark.',
      reasons: [
        `Peak commit hour: ${stats.peakHour.label} (${stats.peakHour.count} of ${stats.hourSampleSize} sampled commits)`,
      ],
    };
  }
  if (t.pullRequests >= 25 && t.reviews >= 10) {
    return {
      id: 'open-sourcer',
      label: 'Open Sourcer',
      tagline: 'You build in the open — and review others there too.',
      reasons: [
        `${t.pullRequests} pull requests opened in ${REVIEW_YEAR}`,
        `${t.reviews} pull request reviews given`,
      ],
    };
  }
  if (t.pullRequests >= 20 && (t.reviews >= 5 || t.issues >= 10)) {
    return {
      id: 'collaborator',
      label: 'Collaborator',
      tagline: 'Your year ran on other people’s repos as much as your own.',
      reasons: [
        `${t.pullRequests} pull requests opened in ${REVIEW_YEAR}`,
        `${t.reviews} reviews and ${t.issues} issues filed`,
      ],
    };
  }
  if (langsOver2 >= 6) {
    return {
      id: 'explorer',
      label: 'Explorer',
      tagline: 'Six-plus languages, none of them a side quest.',
      reasons: [
        `${langsOver2} languages each over 2% of your 2026 code`,
        `Primary language: ${stats.primaryLanguage ?? 'unavailable'}`,
      ],
    };
  }
  if ((stats.longestStreak?.days ?? 0) >= 30) {
    return {
      id: 'consistent',
      label: 'Consistent',
      tagline: 'You showed up. Every day. For a month.',
      reasons: [
        `${stats.longestStreak!.days}-day contribution streak (${stats.longestStreak!.start} → ${stats.longestStreak!.end})`,
        `${stats.activeDays} active days in ${REVIEW_YEAR}`,
      ],
    };
  }
  return {
    id: 'builder',
    label: 'Builder',
    tagline: 'You start things. Then you ship them.',
    reasons: [
      `${t.reposCreated} new public repositories created in ${REVIEW_YEAR}`,
      `${t.commits} commits across ${stats.activeDays} active days`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Achievements: awarded only when a real number crosses a threshold.
// The number is printed on the card (SPEC req 5).
// ---------------------------------------------------------------------------

interface AchievementRule {
  id: string;
  label: string;
  description: string;
  rarity: Achievement['rarity'];
  test: (s: ReviewStats) => string | null; // value to print, or null = not earned
}

const ACHIEVEMENT_RULES: AchievementRule[] = [
  {
    id: 'five-hundred-club',
    label: '500 Club',
    description: 'Half a thousand contributions in one year.',
    rarity: 'Rare',
    test: (s) => (s.totals.contributions >= 500 ? `${s.totals.contributions} contributions` : null),
  },
  {
    id: 'century-month',
    label: 'Century Month',
    description: 'One month with a hundred or more contributions.',
    rarity: 'Rare',
    test: (s) =>
      s.peakMonth.count >= 100 ? `${s.peakMonth.count} in ${s.peakMonth.label}` : null,
  },
  {
    id: 'shipwright',
    label: 'Shipwright',
    description: 'Twenty-five or more new public repos in a year.',
    rarity: 'Epic',
    test: (s) => (s.totals.reposCreated >= 25 ? `${s.totals.reposCreated} repos created` : null),
  },
  {
    id: 'pull-request-pro',
    label: 'Pull Request Pro',
    description: 'Twenty-five or more pull requests opened.',
    rarity: 'Common',
    test: (s) => (s.totals.pullRequests >= 25 ? `${s.totals.pullRequests} PRs opened` : null),
  },
  {
    id: 'marathon',
    label: 'Marathon',
    description: 'A contribution streak of thirty days or more.',
    rarity: 'Epic',
    test: (s) =>
      (s.longestStreak?.days ?? 0) >= 30 ? `${s.longestStreak!.days}-day streak` : null,
  },
  {
    id: 'polyglot',
    label: 'Polyglot',
    description: 'Five or more languages, each over 2% of your code.',
    rarity: 'Rare',
    test: (s) => {
      const n = s.languages.filter((l) => l.share >= 0.02).length;
      return n >= 5 ? `${n} languages over 2%` : null;
    },
  },
  {
    id: 'weekend-warrior',
    label: 'Weekend Warrior',
    description: 'Weekends carried at least 35% of your contributions.',
    rarity: 'Common',
    test: (s) =>
      s.weekendShare >= 0.35 ? `${Math.round(s.weekendShare * 100)}% on weekends` : null,
  },
  {
    id: 'reviewer',
    label: 'Reviewer',
    description: 'Twenty-five or more pull request reviews given.',
    rarity: 'Rare',
    test: (s) => (s.totals.reviews >= 25 ? `${s.totals.reviews} reviews` : null),
  },
];

export function pickAchievements(stats: ReviewStats): Achievement[] {
  return ACHIEVEMENT_RULES.flatMap((rule) => {
    const value = rule.test(stats);
    if (value === null) return [];
    return [
      { id: rule.id, label: rule.label, description: rule.description, value, rarity: rule.rarity },
    ];
  });
}

// ---------------------------------------------------------------------------
// Template narrative (Slice 1). Slice 2 replaces this with AI Gateway prose;
// the shape stays identical so the page never changes.
// ---------------------------------------------------------------------------

export function templateNarrative(
  stats: ReviewStats,
  archetype: Archetype | null,
): { scenes: Scene[]; letter: string } {
  const t = stats.totals;
  const name = stats.displayName ?? stats.username;
  if (!archetype) {
    const body = `No public GitHub contributions were recorded in ${REVIEW_YEAR}.`;
    return {
      scenes: [{ title: 'Quiet Year', body }],
      letter: `Dear ${name},\n\n${body}\n\n— ShipYear`,
    };
  }

  const busiest = stats.busiestDay;
  const streak = stats.longestStreak;

  const scenes: Scene[] = [
    {
      title: 'The year in one number',
      body: `${name} made ${t.contributions} contributions in ${REVIEW_YEAR} — ${t.commits} commits, ${t.pullRequests} pull requests, ${t.issues} issues and ${t.reviews} reviews — across ${stats.activeDays} active days.`,
    },
    {
      title: 'The rhythm',
      body: `The busiest weekday was ${stats.weekdayDistribution.reduce((a, b) => (b.count > a.count ? b : a)).label}, and the peak commit hour was ${stats.peakHour.label}. Weekends carried ${Math.round(stats.weekendShare * 100)}% of the year's work.`,
    },
    {
      title: 'The run',
      body: [
        streak
          ? `The longest streak ran ${streak.days} days, ${streak.start} to ${streak.end}.`
          : 'No contribution streak this year.',
        `The longest quiet stretch was ${stats.longestSilence.days} days.`,
        busiest.count > 0
          ? `The single busiest day was ${busiest.weekdayLabel}, ${busiest.date} — ${busiest.count} contributions.`
          : '',
      ].filter(Boolean).join(' '),
    },
    {
      title: 'The stack',
      body: stats.primaryLanguage
        ? `${stats.primaryLanguage} led the year at ${Math.round(stats.languages[0].share * 100)}% of counted code, followed by ${stats.languages
            .slice(1, 3)
            .map((l) => l.language)
            .join(' and ') || 'nothing else measured'}.`
        : `No language data was available for ${REVIEW_YEAR} — the year's code was spread across repos we couldn't measure, or none was public.`,
    },
  ];

  const project = stats.definingProject;
  if (project) {
    scenes.push({
      title: 'The defining project',
      body: `${project.name} was the year's defining project — ${project.commits2026} commits in ${REVIEW_YEAR}${project.stars > 0 ? ` and ${project.stars} stars` : ''}.`,
    });
  }

  const articles: Record<string, string> = {
    'night-owl': 'a',
    'open-sourcer': 'an',
    collaborator: 'a',
    explorer: 'an',
    consistent: 'a',
    builder: 'a',
  };
  const peakMonth = stats.peakMonth.count > 0
    ? ` Your biggest month, ${stats.peakMonth.label}, carried ${stats.peakMonth.count} contributions on its own.`
    : '';
  const letter =
    `Dear ${name},\n\n` +
    `${REVIEW_YEAR} was the year you became ${articles[archetype.id]} ${archetype.label} — ${archetype.tagline} ` +
    `You shipped ${t.reposCreated} new repositories and kept ${stats.activeDays} days active.${peakMonth} ` +
    `That's not a quiet year. That's a year with a shape.\n\n` +
    `Keep the shape. — ShipYear`;

  return { scenes, letter };
}
