// Shared Review JSON shape — produced by netlify/functions/review.ts,
// rendered by the React story page. Slice 1: template narrative only
// (narrativeFallback: true); AI Gateway narrative lands in Slice 2.

export const REVIEW_YEAR = 2026;

export interface WeekdayBucket {
  weekday: number; // 0 = Sunday … 6 = Saturday (GitHub's convention)
  label: string;
  count: number;
  share: number; // 0..1 of total contributions
}

export interface HourBucket {
  hour: number; // 0..23 UTC
  count: number;
}

export interface LanguageShare {
  language: string;
  bytes: number;
  share: number; // 0..1 of counted bytes
}

export interface DefiningProject {
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  stars: number;
  commits2026: number;
  language: string | null;
}

export interface ReviewStats {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  profileUrl: string;
  bio: string | null;
  accountCreatedAt: string;
  accountAgeYears: number;
  publicRepos: number;
  year: number;
  totals: {
    contributions: number;
    commits: number;
    pullRequests: number;
    issues: number;
    reviews: number;
    reposCreated: number;
  };
  activeDays: number;
  totalDays: number;
  longestStreak: { days: number; start: string; end: string } | null;
  longestSilence: { days: number; start: string; end: string };
  busiestDay: { date: string; count: number; weekdayLabel: string };
  peakMonth: { month: string; label: string; count: number };
  monthlyTotals: { month: string; label: string; count: number }[];
  weekdayDistribution: WeekdayBucket[];
  weekendShare: number; // 0..1
  hourDistribution: HourBucket[];
  peakHour: { hour: number; count: number; label: string };
  /** Commits sampled for the hour distribution (search API, max 300). */
  hourSampleSize: number;
  hourSampleTotal: number;
  languages: LanguageShare[];
  languagesAvailable: boolean;
  primaryLanguage: string | null;
  definingProject: DefiningProject | null;
  /** Daily series for the calendar strip. */
  daily: { date: string; count: number; weekday: number }[];
}

export interface Archetype {
  id: string;
  label: string;
  tagline: string;
  reasons: string[];
}

export interface Achievement {
  id: string;
  label: string;
  description: string;
  value: string;
  rarity: 'Common' | 'Rare' | 'Epic';
}

export interface Scene {
  title: string;
  body: string;
}

export interface Review {
  username: string;
  year: number;
  stats: ReviewStats;
  archetype: Archetype | null;
  achievements: Achievement[];
  scenes: Scene[];
  letter: string;
  cached: boolean;
  narrativeFallback: boolean;
  generatedAt: string;
}
