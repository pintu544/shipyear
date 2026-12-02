// Local live check for the review function — NOT part of the deploy.
// Usage:
//   GITHUB_TOKEN=<token> npx tsx scripts/invoke-review.ts pintu544
//   GITHUB_TOKEN=<token> npx tsx scripts/invoke-review.ts sindresorhus
// Prints the review JSON (stats + archetype + achievements) so it can be
// spot-checked against `gh api`. The token is read from the environment
// only and is never written anywhere by this script.
import { handler } from '../netlify/functions/review';

const username = process.argv[2] ?? 'pintu544';

const res = await handler({ queryStringParameters: { u: username } });
console.log(`HTTP ${res.statusCode}`);
const body = JSON.parse(res.body);
if (res.statusCode !== 200) {
  console.log(JSON.stringify(body, null, 2));
  process.exit(1);
}
const { review } = body;
const s = review.stats;
console.log(`user: ${s.username} (${s.displayName ?? 'no display name'})`);
console.log(
  `totals: contributions=${s.totals.contributions} commits=${s.totals.commits} ` +
    `prs=${s.totals.pullRequests} issues=${s.totals.issues} reviews=${s.totals.reviews} reposCreated=${s.totals.reposCreated}`,
);
console.log(`activeDays=${s.activeDays}/${s.totalDays}`);
console.log(
  `streak=${s.longestStreak ? `${s.longestStreak.days}d ${s.longestStreak.start}->${s.longestStreak.end}` : 'none'} ` +
    `silence=${s.longestSilence.days}d ${s.longestSilence.start}->${s.longestSilence.end}`,
);
console.log(`busiestDay=${s.busiestDay.date} (${s.busiestDay.count}) peakMonth=${s.peakMonth.month} (${s.peakMonth.count})`);
console.log(`peakHour=${s.peakHour.label} (${s.peakHour.count}/${s.hourSampleSize} sampled, ${s.hourSampleTotal} total)`);
console.log(
  `languages: ${s.languages.slice(0, 4).map((l: { language: string; share: number }) => `${l.language} ${Math.round(l.share * 100)}%`).join(', ')}`,
);
console.log(
  `definingProject=${s.definingProject ? `${s.definingProject.name} (${s.definingProject.commits2026} commits, ${s.definingProject.stars} stars)` : 'none'}`,
);
console.log(`archetype=${review.archetype.id} (${review.archetype.label})`);
console.log(`achievements=${review.achievements.map((a: { id: string }) => a.id).join(', ') || 'none'}`);
console.log(`cached=${review.cached} narrativeFallback=${review.narrativeFallback}`);
