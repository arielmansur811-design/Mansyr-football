import { useState } from 'react';
import { ArrowRight, Newspaper, Trophy } from 'lucide-react';
import tournamentTrophyImg from '../assets/images/tournament_trophy_gold_1797335277858.jpg';
import { NewsArticle, SEASON_NEWS } from '../data/clubHubData';

interface NewsViewProps {
  onArticleAction: (action: NewsArticle['actionType']) => void;
}

export function NewsView({ onArticleAction }: NewsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [trophyFailed, setTrophyFailed] = useState(false);

  const categories = ['Semua', 'Tournament', 'Broadcast Camera', 'Tactical Squad', 'Controller'];
  const filtered = SEASON_NEWS.filter(
    (item) => selectedCategory === 'Semua' || item.category === selectedCategory,
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6 fl-view-enter">
      {/* Featured Season Banner */}
      <div className="fl-surface-glow rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-5 relative min-h-[220px] bg-[#070C1A]">
          {!trophyFailed ? (
            <img
              src={tournamentTrophyImg}
              alt="Champions Cup 2026 Trophy"
              referrerPolicy="no-referrer"
              onError={() => setTrophyFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Trophy className="w-16 h-16 text-amber-400" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#060A15] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#0D1528]" />
        </div>

        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
          <div className="text-xs font-semibold text-amber-300">
            FOOTBALL LEGENDS 2026 · SEASON DISPATCH
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
            CHAMPIONS CUP & ONLINE 1 VS 1 SEASON 2026
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Ikuti perkembangan terbaru turnamen 1 VS 1 via Room Code, pembaruan sudut kamera PES Broadcast real-time, serta dukungan stik HP Android dan iPhone.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() => onArticleAction('online')}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <span>Buka Arena Multiplayer</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onArticleAction('match')}
              className="px-4 py-2.5 rounded-xl bg-[#070C1A] hover:bg-slate-800 border border-sky-400/30 text-white text-xs font-bold cursor-pointer"
            >
              Mainkan Kick Off
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Newspaper className="w-5 h-5 text-cyan-400" />
          <h2 className="font-display text-2xl font-bold text-white">BERITA & PANDUAN MUSIM</h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-cyan-400 text-[#060A15]'
                  : 'bg-[#0D1528] border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* News Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((article) => (
          <article
            key={article.id}
            className="fl-surface rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-cyan-400/40 transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="text-cyan-400 font-semibold">{article.category}</span>
                <span>
                  {article.dateLabel} · {article.highlightMetric}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-white leading-snug">
                {article.title}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">{article.summary}</p>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onArticleAction(article.actionType)}
                className="px-4 py-2 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span>{article.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
