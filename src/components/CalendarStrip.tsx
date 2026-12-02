import type { ReviewStats } from '../../netlify/functions/_shared/types';

function levelColor(count: number): string {
  if (count === 0) return 'bg-zinc-800/80';
  if (count <= 5) return 'bg-amber-900';
  if (count <= 15) return 'bg-amber-700';
  if (count <= 30) return 'bg-amber-500';
  return 'bg-amber-300';
}

/**
 * GitHub-style contribution heatmap. Weeks run Sunday → Saturday; the
 * first week is padded so 1 Jan lands on its real weekday.
 */
export default function CalendarStrip({ stats }: { stats: ReviewStats }) {
  const days = stats.daily;
  if (days.length === 0) return null;

  const firstWeekday = days[0].weekday; // 0 = Sunday
  const cells: ({ date: string; count: number } | null)[] = Array.from(
    { length: firstWeekday },
    () => null,
  );
  for (const d of days) cells.push({ date: d.date, count: d.count });
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return (
    <div className="scroll-thin overflow-x-auto pb-2">
      <div className="flex min-w-[640px] gap-[3px]">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-1 flex-col gap-[3px]">
            {week.map((cell, di) =>
              cell === null ? (
                <div key={di} className="aspect-square w-full rounded-[2px] bg-transparent" />
              ) : (
                <div
                  key={di}
                  title={`${cell.date}: ${cell.count} contribution${cell.count === 1 ? '' : 's'}`}
                  className={`aspect-square w-full rounded-[2px] ${levelColor(cell.count)}`}
                />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
        <span>Jan 2026</span>
        <span className="flex items-center gap-1.5">
          Less
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-zinc-800" />
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-900" />
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-700" />
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-500" />
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-300" />
          More
        </span>
        <span>Dec 2026</span>
      </div>
    </div>
  );
}
