import { useState } from 'react';
import {
  ArrowLeft,
  Globe,
  KeyRound,
  Play,
  Plus,
  PlusCircle,
  Settings,
  Shield,
  Smartphone,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { STADIUMS } from '../data/stadiums';
import { createCustomTeam } from '../data/teams';
import { ConnectionStatus } from '../hooks/useHostSocket';
import {
  ConnectedControllerInfo,
  DifficultyLevel,
  KitConfig,
  MatchMode,
  MatchSettings,
  Team,
} from '../types/game';
import { TeamCrest } from './TeamCrest';

type MenuTab = 'home' | 'teams' | 'settings';
type PlayModeTab = 'offline' | 'online';

interface MainMenuProps {
  teams: Team[];
  homeTeam: Team;
  awayTeam: Team;
  settings: MatchSettings;
  roomCode: string;
  connectionStatus: ConnectionStatus;
  controllers: ConnectedControllerInfo[];
  onlineNotice?: string | null;
  onDismissOnlineNotice?: () => void;
  onSelectHomeTeam: (team: Team) => void;
  onSelectAwayTeam: (team: Team) => void;
  onAddTeam: (team: Team) => void;
  onUpdateSettings: (settings: MatchSettings) => void;
  onStartMatch: (mode: MatchMode) => void;
  onOpenCreateRoom: () => void;
  onOpenJoinRoom: () => void;
  onOpenControllerModal: () => void;
}

export function MainMenu({
  teams,
  homeTeam,
  awayTeam,
  settings,
  roomCode,
  connectionStatus,
  controllers,
  onlineNotice,
  onDismissOnlineNotice,
  onSelectHomeTeam,
  onSelectAwayTeam,
  onAddTeam,
  onUpdateSettings,
  onStartMatch,
  onOpenCreateRoom,
  onOpenJoinRoom,
  onOpenControllerModal,
}: MainMenuProps) {
  const [tab, setTab] = useState<MenuTab>('home');
  const [playMode, setPlayMode] = useState<PlayModeTab>('offline');
  const [selectingSide, setSelectingSide] = useState<'home' | 'away'>('home');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newShort, setNewShort] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newPrimary, setNewPrimary] = useState('#10B981');
  const [newSecondary, setNewSecondary] = useState('#0F172A');
  const [newPattern, setNewPattern] = useState<KitConfig['pattern']>('stripes');
  const [newRating, setNewRating] = useState(85);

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
    if (selectingSide === 'home') onSelectHomeTeam(created);
    else onSelectAwayTeam(created);
    setNewName('');
    setNewShort('');
    setNewCity('');
    setShowCreateForm(false);
  };

  return (
    <div className="relative w-full h-full bg-[#080B12] text-slate-100 flex flex-col overflow-hidden">
      {/* Subtle architectural stadium grid background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 75% 22%, rgba(16, 185, 129, 0.22), transparent 48%), radial-gradient(circle at 18% 82%, rgba(56, 189, 248, 0.14), transparent 45%)',
        }}
      />

      {/* Top Bar Contract: 3 clean zones */}
      <header className="relative z-10 flex items-center justify-between gap-8 px-8 py-5 border-b border-slate-800/80">
        <button
          onClick={() => setTab('home')}
          className="font-display text-2xl font-extrabold tracking-wider text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          FOOTBALL LEGENDS <span className="text-emerald-400">2026</span>
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
          <button
            onClick={() => setTab('home')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === 'home' ? 'text-white underline underline-offset-8 decoration-emerald-400' : 'hover:text-white'
            }`}
          >
            Main Menu
          </button>
          <button
            onClick={() => {
              setTab('home');
              setPlayMode('online');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === 'home' && playMode === 'online' ? 'text-emerald-400' : 'hover:text-white'
            }`}
          >
            Online 1v1
          </button>
          <button
            onClick={() => setTab('teams')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === 'teams' ? 'text-white underline underline-offset-8 decoration-emerald-400' : 'hover:text-white'
            }`}
          >
            Team Select
          </button>
          <button
            onClick={() => setTab('settings')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === 'settings' ? 'text-white underline underline-offset-8 decoration-emerald-400' : 'hover:text-white'
            }`}
          >
            Settings
          </button>
          <button
            onClick={onOpenControllerModal}
            className="whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer"
          >
            Controller ({controllers.length})
          </button>
        </nav>

        <button
          onClick={() => onStartMatch('kickoff')}
          className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kick Off
        </button>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto px-6 md:px-10 py-8">
        <div className="max-w-6xl mx-auto">
          {onlineNotice && (
            <div className="mb-6 px-4 py-3 bg-amber-500/15 border border-amber-500/40 rounded-xl flex items-center justify-between text-xs text-amber-200 font-medium">
              <span>{onlineNotice}</span>
              {onDismissOnlineNotice && (
                <button
                  onClick={onDismissOnlineNotice}
                  className="p-1 text-amber-300 hover:text-white cursor-pointer"
                  aria-label="Tutup notifikasi"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {tab === 'home' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Left Column: Play Mode Switcher + Official Main Menu Actions */}
              <div className="lg:col-span-5 flex flex-col justify-between space-y-5">
                <div>
                  <p className="text-xs font-semibold tracking-widest text-emerald-400 mb-2">
                    NEXT-GEN 3D FOOTBALL SIMULATION
                  </p>
                  <h1 className="font-display text-5xl md:text-6xl font-extrabold tracking-tight text-white leading-[0.95] text-balance">
                    MATCHDAY STARTS NOW
                  </h1>
                  <p className="mt-3 text-sm text-slate-400 leading-relaxed max-w-md">
                    Pertandingan 11 vs 11 dengan fisika bola realistis, mode Offline vs AI maupun Online 1 VS 1 via Room Code, serta dukungan joystick HP.
                  </p>
                </div>

                {/* PLAY OFFLINE / PLAY ONLINE Mode Switcher */}
                <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#0E1422] border border-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPlayMode('offline')}
                    className={`py-2.5 px-3 rounded-lg font-display text-lg font-bold tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      playMode === 'offline'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <Play className="w-4 h-4" />
                    <span>PLAY OFFLINE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayMode('online')}
                    className={`py-2.5 px-3 rounded-lg font-display text-lg font-bold tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      playMode === 'online'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    <span>PLAY ONLINE</span>
                  </button>
                </div>

                {playMode === 'offline' ? (
                  <div className="space-y-2.5">
                    <button
                      onClick={() => onStartMatch('kickoff')}
                      className="w-full flex items-center justify-between px-5 py-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Play className="w-5 h-5 fill-slate-950" />
                        <span className="font-display text-2xl tracking-wide">KICK OFF</span>
                      </div>
                      <span className="text-xs font-semibold">11 vs 11 vs AI</span>
                    </button>

                    <button
                      onClick={() => onStartMatch('training')}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Target className="w-5 h-5 text-sky-400" />
                        <span className="font-display text-xl tracking-wide">TRAINING</span>
                      </div>
                      <span className="text-xs text-slate-400">Free Pitch & Shooting</span>
                    </button>

                    {/* Quick Online Room Shortcuts always accessible */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={onOpenCreateRoom}
                        className="flex items-center justify-between px-4 py-3 bg-[#0E1422] hover:bg-slate-800/80 border border-sky-500/40 text-white rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <PlusCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="font-display text-lg tracking-wide">CREATE ROOM</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenJoinRoom}
                        className="flex items-center justify-between px-4 py-3 bg-[#0E1422] hover:bg-slate-800/80 border border-sky-500/40 text-white rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
                          <span className="font-display text-lg tracking-wide">JOIN ROOM</span>
                        </div>
                      </button>
                    </div>

                    <button
                      onClick={() => setTab('teams')}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Users className="w-5 h-5 text-amber-400" />
                        <span className="font-display text-xl tracking-wide">TEAM SELECT</span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {homeTeam.shortName} vs {awayTeam.shortName}
                      </span>
                    </button>

                    <button
                      onClick={() => setTab('settings')}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Settings className="w-5 h-5 text-slate-300" />
                        <span className="font-display text-xl tracking-wide">SETTINGS</span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {settings.durationMinutes} min · {settings.timeOfDay === 'day' ? 'Siang' : 'Malam'}
                      </span>
                    </button>

                    <button
                      onClick={onOpenControllerModal}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Smartphone className="w-5 h-5 text-emerald-400" />
                        <span className="font-display text-xl tracking-wide">CONTROLLER CONNECTION</span>
                      </div>
                      <span
                        className={`font-mono-tabular text-xs ${
                          connectionStatus === 'CONNECTED' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {connectionStatus} · {roomCode || '------'} · {controllers.length} HP
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={onOpenCreateRoom}
                      className="w-full flex items-center justify-between px-5 py-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <PlusCircle className="w-5 h-5" />
                        <span className="font-display text-2xl tracking-wide">CREATE ROOM</span>
                      </div>
                      <span className="text-xs font-semibold">Host 1 VS 1 · Kode 6 Karakter</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenJoinRoom}
                      className="w-full flex items-center justify-between px-5 py-4 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-xl font-bold transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <KeyRound className="w-5 h-5" />
                        <span className="font-display text-2xl tracking-wide">JOIN ROOM</span>
                      </div>
                      <span className="text-xs font-semibold">Masukkan Kode Room</span>
                    </button>

                    <button
                      onClick={() => setTab('teams')}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Users className="w-5 h-5 text-amber-400" />
                        <span className="font-display text-xl tracking-wide">TEAM SELECT</span>
                      </div>
                      <span className="text-xs text-slate-400">
                        Default: {homeTeam.shortName} vs {awayTeam.shortName}
                      </span>
                    </button>

                    <button
                      onClick={onOpenControllerModal}
                      className="w-full flex items-center justify-between px-5 py-3.5 bg-[#0E1422] hover:bg-slate-800/80 border border-slate-800 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5">
                        <Smartphone className="w-5 h-5 text-emerald-400" />
                        <span className="font-display text-xl tracking-wide">CONTROLLER CONNECTION</span>
                      </div>
                      <span
                        className={`font-mono-tabular text-xs ${
                          connectionStatus === 'CONNECTED' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {connectionStatus} · {controllers.length} HP
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right Column: Matchup Card & Controls Guide */}
              <div className="lg:col-span-7 flex flex-col justify-between bg-[#0E1422] border border-slate-800 rounded-xl p-6 md:p-8">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 pb-4 border-b border-slate-800/80">
                    <span>EXHIBITION MATCHUP</span>
                    <span>
                      {activeStadium.name} · {settings.timeOfDay === 'day' ? 'Daylight' : 'Floodlight Night'}
                    </span>
                  </div>

                  {/* Home vs Away Showcase */}
                  <div className="grid grid-cols-3 items-center gap-4 py-8">
                    <div className="flex flex-col items-center text-center">
                      <TeamCrest team={homeTeam} size={84} />
                      <div className="mt-3 font-display text-2xl font-bold text-white">{homeTeam.name}</div>
                      <div className="text-xs text-sky-400 font-medium">HOME · OVR {homeTeam.overall}</div>
                      <button
                        onClick={() => {
                          setSelectingSide('home');
                          setTab('teams');
                        }}
                        className="mt-3 text-xs text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                      >
                        Change Home
                      </button>
                    </div>

                    <div className="flex flex-col items-center justify-center">
                      <div className="font-display text-5xl font-extrabold text-slate-500">VS</div>
                      <div className="mt-2 font-mono-tabular text-xs text-slate-400">
                        {settings.durationMinutes} MIN · {settings.difficulty.toUpperCase()}
                      </div>
                    </div>

                    <div className="flex flex-col items-center text-center">
                      <TeamCrest team={awayTeam} size={84} />
                      <div className="mt-3 font-display text-2xl font-bold text-white">{awayTeam.name}</div>
                      <div className="text-xs text-rose-400 font-medium">AWAY (AI) · OVR {awayTeam.overall}</div>
                      <button
                        onClick={() => {
                          setSelectingSide('away');
                          setTab('teams');
                        }}
                        className="mt-3 text-xs text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                      >
                        Change Away
                      </button>
                    </div>
                  </div>
                </div>

                {/* Keyboard & Controller Reference */}
                <div className="border-t border-slate-800/80 pt-5">
                  <div className="text-xs font-medium text-slate-400 mb-3">KONTROL LAPTOP (KEYBOARD)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2">
                      <span className="font-mono-tabular font-bold text-white">W A S D</span>
                      <div className="text-slate-400 mt-0.5">Gerak Pemain</div>
                    </div>
                    <div className="bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2">
                      <span className="font-mono-tabular font-bold text-sky-400">J / L</span>
                      <div className="text-slate-400 mt-0.5">Oper / Lambung</div>
                    </div>
                    <div className="bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2">
                      <span className="font-mono-tabular font-bold text-rose-400">K (Hold)</span>
                      <div className="text-slate-400 mt-0.5">Tendang / Power</div>
                    </div>
                    <div className="bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2">
                      <span className="font-mono-tabular font-bold text-amber-400">Shift / Q / Space</span>
                      <div className="text-slate-400 mt-0.5">Sprint / Ganti / Tackle</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'teams' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setTab('home')}
                    className="p-2 rounded-lg bg-[#0E1422] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h2 className="font-display text-3xl font-bold text-white">TEAM SELECTION</h2>
                    <p className="text-xs text-slate-400">Pilih klub untuk Home & Away atau tambahkan tim baru.</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex bg-[#0E1422] border border-slate-800 rounded-lg p-1">
                    <button
                      onClick={() => setSelectingSide('home')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        selectingSide === 'home' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Editing Home ({homeTeam.shortName})
                    </button>
                    <button
                      onClick={() => setSelectingSide('away')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        selectingSide === 'away' ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Editing Away ({awayTeam.shortName})
                    </button>
                  </div>

                  <button
                    onClick={() => setShowCreateForm((v) => !v)}
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add Club
                  </button>
                </div>
              </div>

              {showCreateForm && (
                <form
                  onSubmit={handleCreateClub}
                  className="bg-[#0E1422] border border-emerald-500/40 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-4 items-end"
                >
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Club Name</label>
                    <input
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Bandung FC"
                      className="w-full bg-[#080B12] border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">3-Letter Code</label>
                    <input
                      maxLength={3}
                      value={newShort}
                      onChange={(e) => setNewShort(e.target.value.toUpperCase())}
                      placeholder="BDG"
                      className="w-full bg-[#080B12] border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">City</label>
                    <input
                      value={newCity}
                      onChange={(e) => setNewCity(e.target.value)}
                      placeholder="Bandung"
                      className="w-full bg-[#080B12] border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-xs text-slate-400 mb-1">Primary</label>
                      <input
                        type="color"
                        value={newPrimary}
                        onChange={(e) => setNewPrimary(e.target.value)}
                        className="w-full h-9 bg-[#080B12] border border-slate-700 rounded-lg cursor-pointer"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="block text-xs text-slate-400 mb-1">Accent</label>
                      <input
                        type="color"
                        value={newSecondary}
                        onChange={(e) => setNewSecondary(e.target.value)}
                        className="w-full h-9 bg-[#080B12] border border-slate-700 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Kit Pattern · OVR {newRating}</label>
                    <div className="flex gap-2">
                      <select
                        value={newPattern}
                        onChange={(e) => setNewPattern(e.target.value as KitConfig['pattern'])}
                        className="flex-1 bg-[#080B12] border border-slate-700 rounded-lg px-2 py-2 text-xs text-white"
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
                        className="w-16 bg-[#080B12] border border-slate-700 rounded-lg px-2 py-2 text-xs text-white font-mono-tabular"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm rounded-lg cursor-pointer"
                  >
                    Save Club
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {teams.map((team) => {
                  const isHomeSelected = homeTeam.id === team.id;
                  const isAwaySelected = awayTeam.id === team.id;
                  return (
                    <button
                      key={team.id}
                      onClick={() =>
                        selectingSide === 'home' ? onSelectHomeTeam(team) : onSelectAwayTeam(team)
                      }
                      className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                        (selectingSide === 'home' && isHomeSelected) ||
                        (selectingSide === 'away' && isAwaySelected)
                          ? 'bg-slate-800/80 border-emerald-400'
                          : 'bg-[#0E1422] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <TeamCrest team={team} size={52} />
                        <span className="font-mono-tabular text-xl font-bold text-white">{team.overall}</span>
                      </div>
                      <div className="mt-4 font-display text-2xl font-bold text-white">{team.name}</div>
                      <div className="text-xs text-slate-400">
                        {team.city} · ATT {team.attack} · MID {team.midfield} · DEF {team.defense}
                      </div>
                      <div className="mt-3 flex items-center gap-3 text-xs font-semibold">
                        {isHomeSelected && <span className="text-sky-400">HOME</span>}
                        {isAwaySelected && <span className="text-rose-400">AWAY</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-6 max-w-4xl mx-auto">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setTab('home')}
                  className="p-2 rounded-lg bg-[#0E1422] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <h2 className="font-display text-3xl font-bold text-white">MATCH & STADIUM SETTINGS</h2>
                  <p className="text-xs text-slate-400">Atur durasi pertandingan, pencahayaan siang/malam, stadion, dan tingkat AI.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-[#0E1422] border border-slate-800 rounded-xl p-6 space-y-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-2">DURASI PERTANDINGAN</label>
                    <div className="grid grid-cols-4 gap-2">
                      {([3, 5, 8, 10] as const).map((min) => (
                        <button
                          key={min}
                          onClick={() => onUpdateSettings({ ...settings, durationMinutes: min })}
                          className={`py-2.5 rounded-lg text-sm font-mono-tabular font-bold border cursor-pointer ${
                            settings.durationMinutes === min
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-[#080B12] text-slate-300 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {min}m
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-2">PENCAHAYAAN STADION</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['day', 'night'] as const).map((tod) => (
                        <button
                          key={tod}
                          onClick={() => onUpdateSettings({ ...settings, timeOfDay: tod })}
                          className={`py-2.5 rounded-lg text-sm font-semibold border cursor-pointer ${
                            settings.timeOfDay === tod
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-[#080B12] text-slate-300 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {tod === 'day' ? 'Siang (Daylight)' : 'Malam (Floodlights)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-2">TINGKAT KESULITAN AI</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['amateur', 'regular', 'professional', 'legend'] as DifficultyLevel[]).map((diff) => (
                        <button
                          key={diff}
                          onClick={() => onUpdateSettings({ ...settings, difficulty: diff })}
                          className={`py-2 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                            settings.difficulty === diff
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-[#080B12] text-slate-300 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {diff}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-[#0E1422] border border-slate-800 rounded-xl p-6 space-y-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-2">PILIH STADION</label>
                    <div className="space-y-2">
                      {STADIUMS.map((st) => (
                        <button
                          key={st.id}
                          onClick={() => onUpdateSettings({ ...settings, stadiumId: st.id })}
                          className={`w-full flex items-center justify-between px-4 py-2.5 rounded-lg border text-left cursor-pointer ${
                            settings.stadiumId === st.id
                              ? 'bg-slate-800 border-emerald-400 text-white'
                              : 'bg-[#080B12] border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-semibold">{st.name}</div>
                            <div className="text-xs text-slate-400">{st.city} · Kapasitas {st.capacity}</div>
                          </div>
                          <Shield className="w-4 h-4 text-emerald-400" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                    <div>
                      <div className="text-sm font-semibold text-white">Efek Suara & Penonton</div>
                      <div className="text-xs text-slate-400">Peluit wasit, tendangan bola, dan sorak stadion</div>
                    </div>
                    <button
                      onClick={() => onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
                      className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                        settings.soundEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {settings.soundEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => onStartMatch('kickoff')}
                  className="px-7 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Trophy className="w-4 h-4" />
                  Launch Match with These Settings
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
