import { Route, Routes } from 'react-router-dom';
import Landing from './components/Landing';
import StoryPage from './components/StoryPage';

export default function App() {
  return (
    <div className="min-h-screen bg-[#0a0a0f] text-zinc-100">
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/u/:username" element={<StoryPage />} />
        <Route path="*" element={<Landing />} />
      </Routes>
      <footer className="border-t border-zinc-800/80 px-6 py-8 text-center text-xs text-zinc-500">
        <p>
          ShipYear · your 2026 as a story · built from public GitHub data only —
          private activity isn’t visible to us, and we never invent numbers.
        </p>
        <p className="mt-1">Netlify Unwrapped, Track 2 entry.</p>
      </footer>
    </div>
  );
}
