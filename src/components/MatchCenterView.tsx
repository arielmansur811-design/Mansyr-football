import { useState } from 'react';
import {
  Play,
  Plus,
  Settings,
  Shield,
  SlidersHorizontal,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { STADIUMS } from '../data/stadiums';
import { getPlayerOverall } from '../data/clubHubData';
import { createCustomTeam } from '../data/teams';
import {
  DifficultyLevel,
  KitConfig,
  MatchMode,
  MatchSettings,
  PlayerProfile,
  Team,
} from '../types/game';
import { TeamCrest } from './TeamCrest';

interface MatchCenterViewProps {
  teams: Team[];
  homeTeam: Team;
  awayTeam: Team;
  settings: MatchSettings;
  onSelectHomeTeam: (team: Team) => void;
  onSelectAwayTeam: (team: Team) => void;
  onAddTeam: (team: Team) => void;
  onUpdateSettings: (settings: MatchSettings) => void;
  onStartMatch: (mode: MatchMode) => void;
  onInspectPlayer?: (playerIndex: number) => void;
}

export function MatchCenterView({
  teams,
  homeTeam,
  awayTeam,
  settings,
  onSelectHomeTeam,
  onSelectAwayTeam,
  onAddTeam,
  onUpdateSettings,
  onStartMatch,
  onInspectPlayer,
}: MatchCenterViewProps) {
  const [pitchSide, setPitchSide] = useState<'home' | 'away'>('home');
  const [editingSide, setEditingSide] = useState<'home' | 'away'>('home');
  const [focusedIndex, setFocusedIndex] = useState<number>(9);
  const [showAddClub, setShowAddClub] = useState(false);

  const [newName, setNewName] = useState('');
  const [newShort, setNewShort] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newPrimary, setNewPrimary] = useState('#06B6D4');
  const [newSecondary, setNewSecondary] = useState('#0F172A');
  const [newPattern, setNewPattern] = useState<KitConfig['pattern']>('stripes');
  const [newRating, setNewRating] = useState(86);

  const activePitchTeam = pitchSide === 'home' ? homeTeam : awayTeam;
  const focusedPlayer: PlayerProfile =
    activePitchTeam.players[focusedIndex] ?? activePitchTeam.players[0];
  const focusedOvr = getPlayerOverall(focusedPlayer, activePitchTeam);
  const activeStadium = STADIUMS.find((s) => s.id === settings.stadiumId) ?? STADIUMS[0];

  const handleCreateClub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = createCustomTeam({
      name: newName,
      shortName: newShort,
      city: newCity,
      primaryColor: newPrimary,
      secondaryColor: newSecondary,
      pattern: newPattern,
      rating: newRating,
    });
    onAddTeam(created);
    if (editingSide === 'home') onSelectHomeTeam(created);
    else onSelectAwayTeam(created);
    setNewName('');
    setNewShort('');
    setNewCity('');
    setShowAddClub(false);
  };

  const statComparisons = [
    { label: 'Overall Rating', h: homeTeam.overall, a: awayTeam.overall },
    { label: 'Attack Power', h: homeTeam.attack, a: awayTeam.attack },
    { label: 'Midfield Control', h: homeTeam.midfield, a: awayTeam.midfield },
    { label: 'Defensive Line', h: homeTeam.defense, a: awayTeam.defense },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6 fl-view-enter">
      {/* Header Banner */}
      <div className="fl-surface-glow rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-cyan-400">MATCH CENTER & TACTICS</div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-0.5">
            {homeTeam.name} <span className="text-cyan-400">VS</span> {awayTeam.name}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {activeStadium.name} · {settings.durationMinutes} Menit ·{' '}
            {settings.timeOfDay === 'day' ? 'Siang' : 'Malam Floodlight'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onStartMatch('training')}
            className="px-4 py-2.5 bg-[#080E1E] hover:bg-slate-800 border border-sky-400/30 text-slate-100 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Target className="w-4 h-4 text-cyan-400" />
            <span>Training</span>
          </button>
          <button
            type="button"
            onClick={() => onStartMatch('kickoff')}
            className="px-6 py-2.5 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] text-sm font-extrabold rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-[#060A15]" />
            <span>PLAY MATCH</span>
          </button>
        </div>
      </div>

      {/* Main Split: Tactical Pitch Formation + Home/Away Match Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Football Pitch Formation */}
        <div className="lg:col-span-7 fl-surface rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                FORMASI 4-3-3 · {activePitchTeam.shortName}
              </h2>
              <p className="text-xs text-slate-400">
                Ketuk pemain di lapangan untuk melihat posisi dan rating overall.
              </p>
            </div>

            <div className="flex bg-[#060A15] border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setPitchSide('home')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  pitchSide === 'home'
                    ? 'bg-cyan-400 text-[#060A15]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Home ({homeTeam.shortName})
              </button>
              <button
                type="button"
                onClick={() => setPitchSide('away')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  pitchSide === 'away'
                    ? 'bg-blue-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Away ({awayTeam.shortName})
              </button>
            </div>
          </div>

          {/* 2D Interactive Football Pitch */}
          <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] rounded-2xl overflow-hidden border border-cyan-400/30 bg-gradient-to-b from-[#0a2f22] via-[#0c3c2b] to-[#08261c] shadow-inner">
            {/* Pitch Stripes & Markings */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <rect x="4" y="4" width="92" height="92" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="0.6" />
              <line x1="4" y1="50" x2="96" y2="50" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
              <circle cx="50" cy="50" r="11" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
              <rect x="26" y="4" width="48" height="14" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
              <rect x="26" y="82" width="48" height="14" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
              <rect x="38" y="4" width="24" height="5" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
              <rect x="38" y="91" width="24" height="5" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.5" />
            </svg>

            {/* 11 Player Formation Nodes */}
            {activePitchTeam.players.map((p, idx) => {
              // anchorX in [-1, 1] -> left 12%..88%; anchorZ in [0, 1] (own goal bottom -> opp goal top)
              const leftPct = 50 + p.anchorX * 38;
              const topPct = 90 - p.anchorZ * 78;
              const isSelected = idx === focusedIndex;
              const pOvr = getPlayerOverall(p, activePitchTeam);
              const kitColor =
                p.role === 'GK'
                  ? activePitchTeam.homeKit.gkPrimary
                  : pitchSide === 'home'
                    ? activePitchTeam.homeKit.primary
                    : activePitchTeam.awayKit.primary;

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setFocusedIndex(idx)}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer focus:outline-none"
                >
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-mono-tabular text-xs font-extrabold border-2 transition-transform ${
                      isSelected
                        ? 'scale-115 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)]'
                        : 'border-white/80 group-hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: kitColor,
                      color: kitColor.toLowerCase() === '#f8fafc' || kitColor.toLowerCase() === '#ffffff' ? '#060A15' : '#FFFFFF',
                    }}
                  >
                    {p.number}
                  </div>
                  <div className="mt-0.5 px-1.5 py-0.5 rounded bg-[#060A15]/90 border border-slate-700/80 text-[10px] leading-none font-semibold text-white whitespace-nowrap flex items-center gap-1">
                    <span className="text-cyan-400 font-mono-tabular">{p.positionLabel}</span>
                    <span>{p.name}</span>
                    <span className="text-amber-300 font-mono-tabular">{pOvr}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Player Tactical Detail Strip */}
          <div className="bg-[#070C1A] border border-sky-400/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/50 flex items-center justify-center font-mono-tabular font-extrabold text-amber-300">
                {focusedOvr}
              </div>
              <div>
                <div className="text-sm font-bold text-white">
                  #{focusedPlayer.number} {focusedPlayer.name} ·{' '}
                  <span className="text-cyan-400">{focusedPlayer.positionLabel}</span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  SPD {focusedPlayer.pace} · SHT {focusedPlayer.shooting} · PAS {focusedPlayer.passing} · DRI {focusedPlayer.dribbling} · DEF {focusedPlayer.defending}
                </div>
              </div>
            </div>
            {pitchSide === 'home' && onInspectPlayer && (
              <button
                type="button"
                onClick={() => onInspectPlayer(focusedIndex)}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-xs font-bold text-cyan-300 cursor-pointer"
              >
                Lihat Profil Penuh
              </button>
            )}
          </div>
        </div>

        {/* Right: Home vs Away Stats & Match Rules */}
        <div className="lg:col-span-5 space-y-5 flex flex-col justify-between">
          <div className="fl-surface rounded-2xl p-5 space-y-5">
            <div className="grid grid-cols-3 items-center gap-2 text-center">
              <div className="flex flex-col items-center">
                <TeamCrest team={homeTeam} size={56} />
                <div className="font-display text-xl font-bold text-white mt-2">{homeTeam.name}</div>
                <div className="text-[11px] font-semibold text-cyan-400">HOME</div>
              </div>
              <div className="font-display text-3xl font-extrabold text-slate-400">VS</div>
              <div className="flex flex-col items-center">
                <TeamCrest team={awayTeam} size={56} />
                <div className="font-display text-xl font-bold text-white mt-2">{awayTeam.name}</div>
                <div className="text-[11px] font-semibold text-blue-400">AWAY</div>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              {statComparisons.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-tabular font-bold text-cyan-400">{row.h}</span>
                    <span className="text-slate-400 font-medium">{row.label}</span>
                    <span className="font-mono-tabular font-bold text-blue-400">{row.a}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 h-1.5">
                    <div className="bg-slate-900 rounded-l-full overflow-hidden flex justify-end">
                      <div
                        className="h-full bg-cyan-400 rounded-l-full"
                        style={{ width: `${row.h}%` }}
                      />
                    </div>
                    <div className="bg-slate-900 rounded-r-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-r-full"
                        style={{ width: `${row.a}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Compact Match & Stadium Settings */}
          <div className="fl-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                <h3 className="font-display text-xl font-bold text-white">PENGATURAN LAGA</h3>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
                className="p-2 rounded-lg bg-[#070C1A] border border-slate-800 text-slate-300 hover:text-cyan-400 cursor-pointer"
                title="Toggle Audio"
              >
                {settings.soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-400 mb-1.5">DURASI</div>
                <div className="grid grid-cols-4 gap-1">
                  {([3, 5, 8, 10] as const).map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, durationMinutes: min })}
                      className={`py-1.5 rounded-lg text-xs font-mono-tabular font-bold border cursor-pointer ${
                        settings.durationMinutes === min
                          ? 'bg-cyan-400 text-[#060A15] border-cyan-300'
                          : 'bg-[#070C1A] text-slate-300 border-slate-800'
                      }`}
                    >
                      {min}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-400 mb-1.5">PENCAHAYAAN</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['day', 'night'] as const).map((tod) => (
                    <button
                      key={tod}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, timeOfDay: tod })}
                      className={`py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        settings.timeOfDay === tod
                          ? 'bg-cyan-400 text-[#060A15] border-cyan-300'
                          : 'bg-[#070C1A] text-slate-300 border-slate-800'
                      }`}
                    >
                      {tod === 'day' ? 'Siang' : 'Malam'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-400 mb-1.5">TINGKAT AI</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['amateur', 'regular', 'professional', 'legend'] as DifficultyLevel[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, difficulty: diff })}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border cursor-pointer ${
                      settings.difficulty === diff
                        ? 'bg-blue-500 text-white border-blue-400'
                        : 'bg-[#070C1A] text-slate-300 border-slate-800'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-400 mb-1.5">STADION</div>
              <div className="grid grid-cols-2 gap-1.5">
                {STADIUMS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, stadiumId: st.id })}
                    className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-1 cursor-pointer ${
                      settings.stadiumId === st.id
                        ? 'bg-cyan-400/15 border-cyan-400 text-white'
                        : 'bg-[#070C1A] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="truncate font-medium">{st.name}</span>
                    <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Club Selection & Add Custom Club */}
      <div className="fl-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="font-display text-2xl font-bold text-white">PILIH KLUB HOME & AWAY</h3>
              <p className="text-xs text-slate-400">Klik klub di bawah untuk mengubah tim Home atau Away.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-[#060A15] border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setEditingSide('home')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                  editingSide === 'home' ? 'bg-cyan-400 text-[#060A15]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Edit Home ({homeTeam.shortName})
              </button>
              <button
                type="button"
                onClick={() => setEditingSide('away')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                  editingSide === 'away' ? 'bg-blue-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Edit Away ({awayTeam.shortName})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAddClub((v) => !v)}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-[#060A15] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Club</span>
            </button>
          </div>
        </div>

        {showAddClub && (
          <form
            onSubmit={handleCreateClub}
            className="bg-[#070C1A] border border-cyan-400/40 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Nama Klub</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Bandung FC"
                className="w-full bg-[#060A15] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Kode 3 Huruf</label>
              <input
                maxLength={3}
                value={newShort}
                onChange={(e) => setNewShort(e.target.value.toUpperCase())}
                placeholder="BDG"
                className="w-full bg-[#060A15] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Kota</label>
              <input
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder="Bandung"
                className="w-full bg-[#060A15] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-[11px] text-slate-400 mb-1">Utama</label>
                <input
                  type="color"
                  value={newPrimary}
                  onChange={(e) => setNewPrimary(e.target.value)}
                  className="w-full h-9 bg-[#060A15] border border-slate-700 rounded-lg cursor-pointer"
                />
              </div>
              <div className="flex-1">
                <label className="block text-[11px] text-slate-400 mb-1">Aksen</label>
                <input
                  type="color"
                  value={newSecondary}
                  onChange={(e) => setNewSecondary(e.target.value)}
                  className="w-full h-9 bg-[#060A15] border border-slate-700 rounded-lg cursor-pointer"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Pola · OVR {newRating}</label>
              <div className="flex gap-1.5">
                <select
                  value={newPattern}
                  onChange={(e) => setNewPattern(e.target.value as KitConfig['pattern'])}
                  className="flex-1 bg-[#060A15] border border-slate-700 rounded-lg px-2 py-2 text-xs text-white"
                >
                  <option value="solid">Solid</option>
                  <option value="stripes">Stripes</option>
                  <option value="sash">Sash</option>
                  <option value="hoops">Hoops</option>
                  <option value="halves">Halves</option>
                </select>
                <input
                  type="number"
                  min={70}
                  max={95}
                  value={newRating}
                  onChange={(e) => setNewRating(Number(e.target.value))}
                  className="w-14 bg-[#060A15] border border-slate-700 rounded-lg px-2 py-2 text-xs text-white font-mono-tabular"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-[#060A15] font-bold text-xs rounded-lg cursor-pointer"
            >
              Simpan Klub
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {teams.map((team) => {
            const isHome = homeTeam.id === team.id;
            const isAway = awayTeam.id === team.id;
            return (
              <button
                key={team.id}
                type="button"
                onClick={() =>
                  editingSide === 'home' ? onSelectHomeTeam(team) : onSelectAwayTeam(team)
                }
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  (editingSide === 'home' && isHome) || (editingSide === 'away' && isAway)
                    ? 'bg-cyan-400/12 border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.12)]'
                    : 'bg-[#070C1A] border-slate-800 hover:border-sky-400/40'
                }`}
              >
                <div className="flex items-start justify-between">
                  <TeamCrest team={team} size={44} />
                  <span className="font-mono-tabular text-lg font-extrabold text-amber-300">
                    {team.overall}
                  </span>
                </div>
                <div className="mt-3 font-display text-xl font-bold text-white truncate">
                  {team.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {team.city} · ATT {team.attack} · DEF {team.defense}
                </div>
                {(isHome || isAway) && (
                  <div className="mt-2 flex items-center gap-2 text-[10px] font-mono-tabular font-bold">
                    {isHome && <span className="text-cyan-400">HOME</span>}
                    {isAway && <span className="text-blue-400">AWAY</span>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
