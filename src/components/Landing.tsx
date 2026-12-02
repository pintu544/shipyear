import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const SAMPLES = ['pintu544', 'sindresorhus', 'torvalds'];

export default function Landing() {
  const [username, setUsername] = useState('');
  const navigate = useNavigate();

  const go = (name: string) => {
    const clean = name.trim().replace(/^@/, '');
    if (/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,38})$/.test(clean)) {
      navigate(`/u/${clean.toLowerCase()}`);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-120px)] max-w-4xl flex-col justify-center px-6 py-16">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-400">
        Your 2026 · as a story
      </p>
      <h1
        className="mt-4 font-display text-6xl font-black leading-[0.9] tracking-tight sm:text-8xl"
        style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}
      >
        Ship<span className="text-amber-400">Year</span>
      </h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-zinc-300">
        Type a GitHub username. Get the year back as a story — real numbers,
        an archetype you earned, and a letter about the work. No login, no
        invented stats.
      </p>

      <form
        className="mt-10 flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          go(username);
        }}
      >
        <label htmlFor="username" className="sr-only">
          GitHub username
        </label>
        <input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="github username"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="h-14 flex-1 rounded-2xl border border-zinc-700 bg-zinc-900 px-5 text-lg text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="h-14 rounded-2xl bg-amber-400 px-8 text-lg font-bold text-zinc-950 transition hover:bg-amber-300"
        >
          Read my year →
        </button>
      </form>

      <div className="mt-8 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-zinc-500">Try one:</span>
        {SAMPLES.map((s) => (
          <button
            key={s}
            onClick={() => go(s)}
            className="rounded-full border border-zinc-700 px-4 py-1.5 font-semibold text-zinc-200 transition hover:border-amber-400 hover:text-amber-300"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-16 grid grid-cols-3 gap-4 text-center">
        {[
          ['821', 'contributions, pintu544'],
          ['96', 'new repos, pintu544'],
          ['6,333', 'contributions, sindresorhus'],
        ].map(([num, label]) => (
          <div key={label} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 px-3 py-5">
            <div className="font-display text-2xl font-black text-amber-400 sm:text-3xl" style={{ fontFamily: 'Archivo, Inter, system-ui, sans-serif' }}>
              {num}
            </div>
            <div className="mt-1 text-xs leading-snug text-zinc-400">{label}</div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-zinc-500">
        Real numbers from public GitHub data, captured 2 Dec 2026 — your story
        is computed live when you open it.
      </p>
    </main>
  );
}
