import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toPng } from 'html-to-image';
import type { Review } from '../../netlify/functions/_shared/types';
import CalendarStrip from './CalendarStrip';
import ShareCard from './ShareCard';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'ok'; review: Review };

const SCENE_ACCENTS = [
  'text-amber-400',
  'text-emerald-400',
  'text-sky-400',
  'text-violet-400',
  'text-rose-400',
];

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function BigNumber({ value, label, accent }: { value: string; label: string; accent: string }) {
  return (
    <div>
      <div
        className={`font-display text-5xl font-black leading-none sm:text-6xl ${accent}`}
        style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}
      >
        {value}
      </div>
      <div className="mt-2 text-xs font-bold uppercase tracking-[0.2em] text-zinc-400">
        {label}
      </div>
    </div>
  );
}

function Scene({
  index,
  kicker,
  children,
}: {
  index: number;
  kicker: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-zinc-800/80 py-12">
      <p className={`text-xs font-bold uppercase tracking-[0.3em] ${SCENE_ACCENTS[index % SCENE_ACCENTS.length]}`}>
        {kicker}
      </p>
      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function StoryPage() {
  const { username } = useParams<{ username: string }>();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    setDownloadError(false);
    fetch(`/api/review?u=${encodeURIComponent(username ?? '')}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setState({
            status: 'error',
            code: (body.error as string) ?? `http_${res.status}`,
          });
          return;
        }
        setState({ status: 'ok', review: body.review as Review });
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            status: 'error',
            code: 'network_error',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  const copyLink = async () => {
    const url = `${window.location.origin}/u/${username}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard API unavailable (non-secure context) — select fallback.
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadCard = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    setDownloadError(false);
    try {
      const dataUrl = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement('a');
      a.download = `shipyear-2026-${username}.png`;
      a.href = dataUrl;
      a.click();
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  };

  if (state.status === 'loading') {
    return (
      <main className="mx-auto max-w-4xl px-6 py-24 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-400">
          Reading {username}’s year…
        </p>
        <p className="mt-4 text-zinc-400">Fetching public GitHub data for 2026.</p>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="mx-auto max-w-2xl px-6 py-24 text-center">
        {state.code === 'user_not_found' ? (
          <>
            <p className="font-display text-5xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              No such user.
            </p>
            <p className="mt-4 text-zinc-300">
              There is no public GitHub user by the name “{username}”. Check the
              spelling — or try a different username.
            </p>
          </>
        ) : state.code === 'invalid_username' ? (
          <>
            <p className="font-display text-5xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              That doesn’t look like a GitHub username.
            </p>
            <p className="mt-4 text-zinc-300">GitHub usernames use letters, numbers and hyphens.</p>
          </>
        ) : (
          <>
            <p className="font-display text-5xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              Your review couldn’t load.
            </p>
            <p className="mt-4 text-zinc-300">
              {state.code === 'network_error'
                ? 'Check your connection and try again.'
                : 'Please try again in a minute.'}
            </p>
          </>
        )}
        <Link
          to="/"
          className="mt-8 inline-block rounded-2xl bg-amber-400 px-6 py-3 font-bold text-zinc-950 hover:bg-amber-300"
        >
          ← Try another username
        </Link>
      </main>
    );
  }

  const { review } = state;
  const { stats, archetype, achievements } = review;
  const t = stats.totals;
  const isEmpty = t.contributions === 0;
  const maxWeekday = Math.max(...stats.weekdayDistribution.map((w) => w.count), 1);
  const maxMonth = Math.max(...stats.monthlyTotals.map((m) => m.count), 1);
  const maxLang = Math.max(...stats.languages.map((l) => l.share), 1);

  return (
    <main className="mx-auto max-w-4xl px-6 pb-16">
      {/* Hero */}
      <header className="py-14 sm:py-20">
        <div className="flex items-center gap-4">
          {stats.avatarUrl ? (
            <img
              src={stats.avatarUrl}
              alt={`${stats.username}'s avatar`}
              className="h-16 w-16 rounded-2xl border border-zinc-700 object-cover"
            />
          ) : null}
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-400">
              ShipYear · 2026
            </p>
            <h1
              className="mt-1 break-all font-display text-4xl font-black leading-none sm:text-5xl"
              style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}
            >
              {stats.displayName ?? stats.username}
            </h1>
            <p className="mt-1 text-zinc-400">
              @{stats.username}
              {stats.bio ? ` · ${stats.bio}` : ''}
            </p>
          </div>
        </div>

        {isEmpty ? (
          <div className="mt-10 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-8">
            <p className="font-display text-3xl font-black sm:text-4xl" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              A quiet year on public GitHub.
            </p>
            <p className="mt-3 max-w-xl leading-relaxed text-zinc-300">
              {stats.displayName ?? stats.username} made no public contributions
              in 2026. That says nothing about private work — it isn’t visible
              to us, and we don’t guess at it.
            </p>
            <p className="mt-4 text-sm text-zinc-400">
              On the record: GitHub member for {stats.accountAgeYears}{' '}
              {stats.accountAgeYears === 1 ? 'year' : 'years'} ·{' '}
              {fmt(stats.publicRepos)} public repositories.
            </p>
          </div>
        ) : (
          <>
            <div
              className="mt-10 font-display text-[22vw] font-black leading-[0.85] text-amber-400 sm:text-[11rem]"
              style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}
            >
              {fmt(t.contributions)}
            </div>
            <p className="mt-3 text-lg text-zinc-300">
              contributions in 2026 — {fmt(t.commits)} commits, {fmt(t.pullRequests)}{' '}
              pull requests, {fmt(t.issues)} {t.issues === 1 ? 'issue' : 'issues'} and{' '}
              {fmt(t.reviews)} reviews, across {fmt(stats.activeDays)} active days.
            </p>
            <p className="mt-2 text-sm text-zinc-500">
              Public activity only — private work isn’t visible to us.
            </p>
          </>
        )}
      </header>

      {!isEmpty && (
        <>
          {/* Calendar */}
          <Scene index={0} kicker="01 · The year, day by day">
            <CalendarStrip stats={stats} />
            <p className="mt-4 text-sm text-zinc-400">
              {fmt(stats.activeDays)} of {stats.totalDays} days had at least one
              public contribution. Days are bucketed in IST.
            </p>
          </Scene>

          {/* Rhythm */}
          <Scene index={1} kicker="02 · The rhythm">
            <div className="grid gap-10 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">
                  By weekday
                </h3>
                <div className="mt-4 space-y-2">
                  {stats.weekdayDistribution.map((w) => (
                    <div key={w.weekday} className="flex items-center gap-3 text-sm">
                      <span className="w-10 shrink-0 text-zinc-400">{w.label.slice(0, 3)}</span>
                      <div className="h-5 flex-1 overflow-hidden rounded bg-zinc-800/60">
                        <div
                          className="h-full rounded bg-emerald-400"
                          style={{ width: `${(w.count / maxWeekday) * 100}%` }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right font-semibold">{fmt(w.count)}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-sm text-zinc-400">
                  Weekends carried {Math.round(stats.weekendShare * 100)}% of the year.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">
                  By hour (UTC)
                </h3>
                {stats.hourSampleSize === 0 ? (
                  <p className="mt-4 text-sm text-zinc-400">
                    Hour data unavailable — no 2026 commits were sampled.
                  </p>
                ) : (
                  <>
                    <div className="mt-4 flex h-28 items-end gap-[3px]">
                      {stats.hourDistribution.map((h) => (
                        <div
                          key={h.hour}
                          title={`${h.hour}:00 UTC — ${h.count} sampled commits`}
                          className="flex-1 rounded-t bg-sky-400"
                          style={{
                            height: `${Math.max(
                              (h.count / Math.max(...stats.hourDistribution.map((x) => x.count), 1)) * 100,
                              h.count > 0 ? 4 : 0,
                            )}%`,
                          }}
                        />
                      ))}
                    </div>
                    <p className="mt-3 text-sm text-zinc-400">
                      Peak hour: {stats.peakHour.label} ({stats.peakHour.count} of{' '}
                      {stats.hourSampleSize} sampled commits; {fmt(stats.hourSampleTotal)}{' '}
                      commits matched in total).
                    </p>
                  </>
                )}
              </div>
            </div>
          </Scene>

          {/* Streaks */}
          <Scene index={2} kicker="03 · Streaks & peaks">
            <div className="grid gap-8 sm:grid-cols-2">
              <BigNumber
                value={stats.longestStreak ? `${stats.longestStreak.days}` : '—'}
                label={
                  stats.longestStreak
                    ? `day streak · ${stats.longestStreak.start} → ${stats.longestStreak.end}`
                    : 'no streak this year'
                }
                accent="text-sky-400"
              />
              <BigNumber
                value={`${stats.longestSilence.days}`}
                label={`longest quiet stretch · ${stats.longestSilence.start} → ${stats.longestSilence.end}`}
                accent="text-violet-400"
              />
              <BigNumber
                value={`${stats.busiestDay.count}`}
                label={`busiest day · ${stats.busiestDay.weekdayLabel}, ${stats.busiestDay.date}`}
                accent="text-rose-400"
              />
              <BigNumber
                value={`${stats.peakMonth.count}`}
                label={`peak month · ${stats.peakMonth.label} 2026`}
                accent="text-amber-400"
              />
            </div>
            <div className="mt-8 space-y-2">
              {stats.monthlyTotals.map((m) => (
                <div key={m.month} className="flex items-center gap-3 text-sm">
                  <span className="w-10 shrink-0 text-zinc-400">{m.label.slice(0, 3)}</span>
                  <div className="h-5 flex-1 overflow-hidden rounded bg-zinc-800/60">
                    <div
                      className="h-full rounded bg-amber-400"
                      style={{ width: `${(m.count / maxMonth) * 100}%` }}
                    />
                  </div>
                  <span className="w-12 shrink-0 text-right font-semibold">{fmt(m.count)}</span>
                </div>
              ))}
            </div>
          </Scene>

          {/* Languages */}
          <Scene index={3} kicker="04 · The stack">
            {stats.languagesAvailable && stats.languages.length > 0 ? (
              <>
                <BigNumber
                  value={stats.primaryLanguage ?? '—'}
                  label={`primary language · ${Math.round(stats.languages[0].share * 100)}% of counted code`}
                  accent="text-emerald-400"
                />
                <div className="mt-6 space-y-2">
                  {stats.languages.slice(0, 8).map((l) => (
                    <div key={l.language} className="flex items-center gap-3 text-sm">
                      <span className="w-24 shrink-0 truncate text-zinc-300">{l.language}</span>
                      <div className="h-5 flex-1 overflow-hidden rounded bg-zinc-800/60">
                        <div
                          className="h-full rounded bg-emerald-400"
                          style={{ width: `${(l.share / maxLang) * 100}%` }}
                        />
                      </div>
                      <span className="w-14 shrink-0 text-right font-semibold">
                        {Math.round(l.share * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-sm text-zinc-400">
                  Counted from non-fork repositories pushed in 2026.
                </p>
              </>
            ) : (
              <p className="text-zinc-300">
                Language data unavailable — the year’s code was spread across
                repositories we couldn’t measure, or none was public.
              </p>
            )}
          </Scene>

          {/* Defining project */}
          {stats.definingProject && (
            <Scene index={4} kicker="05 · The defining project">
              <a
                href={stats.definingProject.url}
                target="_blank"
                rel="noreferrer"
                className="block rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 transition hover:border-rose-400"
              >
                <p className="font-display text-3xl font-black text-rose-400" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
                  {stats.definingProject.name}
                </p>
                {stats.definingProject.description ? (
                  <p className="mt-2 leading-relaxed text-zinc-300">
                    {stats.definingProject.description}
                  </p>
                ) : null}
                <p className="mt-3 text-sm text-zinc-400">
                  {fmt(stats.definingProject.commits2026)} commits in 2026
                  {stats.definingProject.stars > 0
                    ? ` · ${fmt(stats.definingProject.stars)} stars`
                    : ''}
                  {stats.definingProject.language
                    ? ` · ${stats.definingProject.language}`
                    : ''}
                </p>
              </a>
            </Scene>
          )}
        </>
      )}

      {/* Archetype */}
      <Scene index={5} kicker={isEmpty ? '02 · Archetype' : '06 · Archetype'}>
        <p
          className="font-display text-5xl font-black leading-none text-amber-400 sm:text-6xl"
          style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}
        >
          {archetype?.label ?? 'Quiet Year'}
        </p>
        <p className="mt-3 max-w-xl text-lg text-zinc-300">
          {archetype?.tagline ?? 'No public signal to read an archetype from — and we won’t invent one.'}
        </p>
        {archetype && (
          <ul className="mt-5 space-y-2 text-sm text-zinc-300">
            {archetype.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <span className="text-amber-400">✓</span> {r}
              </li>
            ))}
          </ul>
        )}
      </Scene>

      {/* Achievements */}
      {!isEmpty && (
        <Scene index={6} kicker="07 · Achievements">
          {achievements.length === 0 ? (
            <p className="text-zinc-300">
              No achievement thresholds crossed this year — the numbers are the
              story.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-xl font-black" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
                      {a.label}
                    </p>
                    <span className="rounded-full border border-amber-400/50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
                      {a.rarity}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{a.description}</p>
                  <p className="mt-2 font-display text-2xl font-black text-amber-400" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
                    {a.value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Scene>
      )}

      {/* Letter */}
      <Scene index={7} kicker="08 · The letter">
        <p className="max-w-2xl whitespace-pre-line text-lg leading-relaxed text-zinc-200">
          {review.letter}
        </p>
        {review.narrativeFallback && (
          <p className="mt-4 text-xs text-zinc-500">
            Template narrative for now — the AI-written letter arrives with the
            next slice.
          </p>
        )}
      </Scene>

      {/* Share */}
      <Scene index={8} kicker="09 · Share the year">
        <div className="flex flex-col items-start gap-6">
          <ShareCard ref={cardRef} review={review} />
          <div className="flex flex-wrap gap-3">
            <button
              onClick={downloadCard}
              disabled={downloading}
              className="rounded-2xl bg-amber-400 px-6 py-3 font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              {downloading ? 'Rendering…' : 'Download card as PNG'}
            </button>
            <button
              onClick={copyLink}
              className="rounded-2xl border border-zinc-700 px-6 py-3 font-bold text-zinc-100 transition hover:border-amber-400 hover:text-amber-300"
            >
              {copied ? 'Link copied ✓' : 'Copy link to this year'}
            </button>
          </div>
          {downloadError && (
            <p role="alert" className="text-sm text-rose-300">
              Couldn’t render the card — check your connection and try again.
            </p>
          )}
        </div>
      </Scene>

      <p className="mt-4 text-center text-sm">
        <Link to="/" className="font-semibold text-amber-300 hover:text-amber-200">
          ← Read another year
        </Link>
      </p>
    </main>
  );
}
