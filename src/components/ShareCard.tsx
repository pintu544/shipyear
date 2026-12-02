import { forwardRef } from 'react';
import type { Review } from '../../netlify/functions/_shared/types';

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * The share card — username, archetype, 3 headline numbers, year.
 * Rendered as DOM so the browser can export it to PNG (html-to-image).
 * Kept free of external images/fonts so the export is reliable.
 */
const ShareCard = forwardRef<HTMLDivElement, { review: Review }>(function ShareCard(
  { review },
  ref,
) {
  const { stats, archetype } = review;
  const t = stats.totals;
  return (
    <div
      ref={ref}
      className="w-full max-w-[560px] rounded-3xl bg-amber-400 p-8 text-zinc-950"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em]">ShipYear · 2026</p>
          <p className="mt-3 break-all font-display text-4xl font-black leading-none" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
            {stats.displayName ?? stats.username}
          </p>
          <p className="mt-1 text-sm font-semibold text-zinc-800">@{stats.username}</p>
        </div>
        {stats.avatarUrl ? (
          // Avatar is decorative on the card; a failed load must not break export.
          <img
            src={stats.avatarUrl}
            alt=""
            crossOrigin="anonymous"
            className="h-16 w-16 shrink-0 rounded-2xl border-2 border-zinc-950/20 object-cover"
          />
        ) : null}
      </div>

      {t.contributions > 0 && archetype && (
        <div className="mt-6 rounded-2xl bg-zinc-950 px-5 py-4 text-amber-300">
          <p className="text-[11px] font-bold uppercase tracking-[0.25em]">Archetype</p>
          <p className="mt-1 font-display text-3xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
            {archetype.label}
          </p>
        </div>
      )}

      <div className="mt-5 grid grid-cols-3 gap-3 text-center">
        {[
          [fmt(t.contributions), 'contributions'],
          [fmt(t.commits), 'commits'],
          [fmt(t.pullRequests), 'pull requests'],
        ].map(([num, label]) => (
          <div key={label} className="rounded-2xl bg-zinc-950/10 px-2 py-3">
            <div className="font-display text-2xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              {num}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-800">
              {label}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-6 text-xs font-semibold text-zinc-800">
        shipyear · your 2026 as a story · public GitHub data only
      </p>
    </div>
  );
});

export default ShareCard;
