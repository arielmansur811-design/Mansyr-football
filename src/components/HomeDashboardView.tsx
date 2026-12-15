import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Gem,
  Globe,
  KeyRound,
  Play,
  PlusCircle,
  Radio,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import heroStadiumImg from '../assets/images/hero_stadium_arena_1797335276708.jpg';
import managerAvatarImg from '../assets/images/manager_avatar_pro_1797335278400.jpg';
import tournamentTrophyImg from '../assets/images/tournament_trophy_gold_1797335277858.jpg';
import {
  FriendItem,
  HomeModalTab,
  INITIAL_FIXTURES,
  ManagerProfileState,
  MatchFixtureStatus,
  QuestItem,
  SEASON_RANKINGS,
} from '../data/clubHubData';
import { MatchMode, MatchSettings, Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface HomeDashboardViewProps {
  manager: ManagerProfileState;
  quests: QuestItem[];
  friends: FriendItem[];
  teams: Team[];
  homeTeam: Team;
  awayTeam: Team;
  settings: MatchSettings;
  onlineNotice?: string | null;
  onDismissOnlineNotice?: () => void;
  onClaimQuest: (questId: string) => void;
  onStartMatch: (mode: MatchMode) => void;
  onQuickPlayFixture: (homeId: string, awayId: string) => void;
  onOpenOnlineHub: (mode: 'hub' | 'create' | 'join') => void;
  onInviteFriend: (friend: FriendItem) => void;
  onOpenMatchCenter: () => void;
  onOpenProfile: () => void;
}

export function HomeDashboardView({
  manager,
  quests,
  friends,
  teams,
  homeTeam,
  awayTeam,
  settings,
  onlineNotice,
  onDismissOnlineNotice,
  onClaimQuest,
  onStartMatch,
  onQuickPlayFixture,
  onOpenOnlineHub,
  onInviteFriend,
  onOpenMatchCenter,
  onOpenProfile,
}: HomeDashboardViewProps) {
  const [activeDrawer, setActiveDrawer] = useState<HomeModalTab>(null);
  const [fixtureFilter, setFixtureFilter] = useState<'ALL' | MatchFixtureStatus>('ALL');
  const [playSwitch, setPlaySwitch] = useState<'offline' | 'online'>('offline');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const xpPct = Math.min(100, Math.round((manager.xp / manager.xpMax) * 100));
  const unclaimedCount = quests.filter((q) => !q.claimed && q.progress >= q.target).length;
  const onlineFriendsCount = friends.filter((f) => f.status !== 'OFFLINE').length;

  const filteredFixtures = INITIAL_FIXTURES.filter(
    (fx) => fixtureFilter === 'ALL' || fx.status === fixtureFilter,
  );

  const resolveTeam = (id: string) => teams.find((t) => t.id === id) ?? teams[0];

  return (
    <div className="max-w-6xl mx-auto space-y-6 fl-view-enter">
      {onlineNotice && (
        <div className="px-4 py-3 bg-amber-500/15 border border-amber-400/50 rounded-2xl flex items-center justify-between text-xs text-amber-200 font-medium">
          <span>{onlineNotice}</span>
          {onDismissOnlineNotice && (
            <button
              type="button"
              onClick={onDismissOnlineNotice}
              className="p-1 text-amber-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Hero Dashboard Card: Player Profile, Currency, Level & Mode Launch */}
      <section className="relative rounded-3xl overflow-hidden border border-cyan-400/30 shadow-[0_0_32px_rgba(34,211,238,0.12)]">
        {!heroImgFailed ? (
          <img
            src={heroStadiumImg}
            alt="Night Football Stadium Arena"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0F2147] via-[#091229] to-[#060A15]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#060A15]/95 via-[#070E20]/85 to-[#060A15]/70" />

        <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Manager Identity, Level & Currencies */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex items-center gap-3.5 text-left group cursor-pointer"
              >
                <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.3)] shrink-0">
                  <img
                    src={managerAvatarImg}
                    alt={manager.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-white group-hover:text-cyan-300 transition-colors">
                      {manager.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-cyan-400/15 border border-cyan-400/40 font-mono-tabular text-[11px] font-bold text-cyan-300">
                      LV.{manager.level}
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    {manager.division} · {homeTeam.name}
                  </div>
                </div>
              </button>

              {/* Coins & Gems */}
              <div className="flex items-center gap-2.5">
                <div className="px-3.5 py-2 rounded-xl bg-[#070C1A]/90 border border-amber-400/35 flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <span className="font-mono-tabular text-sm font-extrabold text-amber-300">
                    {manager.coins.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-[#070C1A]/90 border border-cyan-400/35 flex items-center gap-2">
                  <Gem className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono-tabular text-sm font-extrabold text-cyan-300">
                    {manager.gems.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>

            {/* XP Progress */}
            <div className="max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-medium">Season Experience</span>
                <span className="font-mono-tabular font-bold text-cyan-300">
                  {manager.xp} / {manager.xpMax} XP
                </span>
              </div>
              <div className="h-2 bg-[#060A15]/90 border border-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-amber-400 rounded-full transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>

            {/* Play Mode Switch + Action Buttons */}
            <div className="space-y-3">
              <div className="inline-grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#060A15]/90 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPlaySwitch('offline')}
                  className={`px-4 py-2 rounded-lg font-display text-base font-bold tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    playSwitch === 'offline'
                      ? 'bg-cyan-400 text-[#060A15]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>PLAY OFFLINE</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlaySwitch('online')}
                  className={`px-4 py-2 rounded-lg font-display text-base font-bold tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    playSwitch === 'online'
                      ? 'bg-blue-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>PLAY ONLINE</span>
                </button>
              </div>

              {playSwitch === 'offline' ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onStartMatch('kickoff')}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold text-sm flex items-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
                  >
                    <Play className="w-4 h-4 fill-[#060A15]" />
                    <span>KICK OFF 11v11</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartMatch('training')}
                    className="px-4 py-3 rounded-xl bg-[#0B1428]/95 hover:bg-slate-800 border border-sky-400/30 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <Target className="w-4 h-4 text-cyan-400" />
                    <span>TRAINING</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOnlineHub('create')}
                    className="px-4 py-3 rounded-xl bg-[#0B1428]/95 hover:bg-slate-800 border border-cyan-400/30 text-cyan-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>CREATE ROOM</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOnlineHub('join')}
                    className="px-4 py-3 rounded-xl bg-[#0B1428]/95 hover:bg-slate-800 border border-blue-400/35 text-blue-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>JOIN ROOM</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenOnlineHub('create')}
                    className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold text-sm flex items-center gap-2 cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>CREATE ROOM</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOnlineHub('join')}
                    className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>JOIN ROOM</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOnlineHub('hub')}
                    className="px-4 py-3 rounded-xl bg-[#0B1428]/95 hover:bg-slate-800 border border-sky-400/30 text-slate-200 font-bold text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-cyan-400" />
                    <span>MULTIPLAYER HUB</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Active Matchup Spotlight */}
          <div className="lg:col-span-5 bg-[#070C1A]/90 backdrop-blur-md border border-sky-400/25 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-semibold text-cyan-400">NEXT FEATURED MATCH</span>
              <span>
                {settings.durationMinutes}m · {settings.timeOfDay === 'day' ? 'Daylight' : 'Night'}
              </span>
            </div>

            <div className="grid grid-cols-3 items-center gap-2 text-center py-2">
              <div className="flex flex-col items-center">
                <TeamCrest team={homeTeam} size={58} />
                <div className="font-display text-lg font-bold text-white mt-2 truncate max-w-full">
                  {homeTeam.shortName}
                </div>
                <div className="text-[11px] font-mono-tabular text-cyan-400">OVR {homeTeam.overall}</div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-display text-4xl font-extrabold text-amber-300">VS</div>
                <div className="text-[10px] font-mono-tabular text-slate-400 mt-1">11 VS 11</div>
              </div>

              <div className="flex flex-col items-center">
                <TeamCrest team={awayTeam} size={58} />
                <div className="font-display text-lg font-bold text-white mt-2 truncate max-w-full">
                  {awayTeam.shortName}
                </div>
                <div className="text-[11px] font-mono-tabular text-blue-400">OVR {awayTeam.overall}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenMatchCenter}
              className="w-full py-2.5 rounded-xl bg-[#0D162C] hover:bg-slate-800 border border-sky-400/25 text-xs font-bold text-cyan-300 cursor-pointer transition-colors"
            >
              Atur Formasi & Stadion di Match Center
            </button>
          </div>
        </div>
      </section>

      {/* 4 Core Dashboard Feature Tiles: Contest, Quests, Friends, Ranking */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveDrawer('contest')}
          className="fl-surface hover:border-amber-400/50 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <span className="text-[11px] font-mono-tabular font-bold text-amber-300">CUP</span>
          </div>
          <div className="font-display text-2xl font-bold text-white mt-3 group-hover:text-amber-300 transition-colors">
            Contest
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Champions Cup 2026</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer('quests')}
          className="fl-surface hover:border-cyan-400/50 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-cyan-300" />
            </div>
            <span className="text-[11px] font-mono-tabular font-bold text-cyan-300">
              {unclaimedCount > 0 ? `${unclaimedCount} READY` : `${quests.length} TASKS`}
            </span>
          </div>
          <div className="font-display text-2xl font-bold text-white mt-3 group-hover:text-cyan-300 transition-colors">
            Quests
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Klaim koin & XP harian</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer('friends')}
          className="fl-surface hover:border-blue-400/50 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-400/40 flex items-center justify-center">
              <Users className="w-5 h-5 text-blue-300" />
            </div>
            <span className="text-[11px] font-mono-tabular font-bold text-emerald-400">
              {onlineFriendsCount} ONLINE
            </span>
          </div>
          <div className="font-display text-2xl font-bold text-white mt-3 group-hover:text-blue-300 transition-colors">
            Friends
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Undang teman 1 VS 1</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer('ranking')}
          className="fl-surface hover:border-cyan-400/50 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center">
              <Award className="w-5 h-5 text-cyan-300" />
            </div>
            <span className="text-[11px] font-mono-tabular font-bold text-amber-300">#4 DIV II</span>
          </div>
          <div className="font-display text-2xl font-bold text-white mt-3 group-hover:text-cyan-300 transition-colors">
            Ranking
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Klasemen Musim 2026</div>
        </button>
      </section>

      {/* Match Schedule & Results List (LIVE, ENDED, UPCOMING) */}
      <section className="fl-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">DAFTAR PERTANDINGAN</h2>
            <p className="text-xs text-slate-400">
              Pantau skor pertandingan LIVE, hasil ENDED, dan jadwal UPCOMING atau mainkan langsung.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-[#060A15] border border-slate-800 rounded-xl p-1">
            {(['ALL', 'LIVE', 'UPCOMING', 'ENDED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFixtureFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  fixtureFilter === tab
                    ? 'bg-cyan-400 text-[#060A15]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredFixtures.map((fx) => {
            const hTeam = resolveTeam(fx.homeTeamId);
            const aTeam = resolveTeam(fx.awayTeamId);
            return (
              <button
                key={fx.id}
                type="button"
                onClick={() => onQuickPlayFixture(hTeam.id, aTeam.id)}
                className="bg-[#070C1A] hover:bg-[#0B1429] border border-slate-800 hover:border-cyan-400/50 rounded-2xl p-4 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between text-xs mb-3">
                  <span className="text-slate-400 font-medium truncate">{fx.competition}</span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono-tabular font-extrabold text-[11px] px-2.5 py-0.5 rounded-md border ${
                      fx.status === 'LIVE'
                        ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                        : fx.status === 'UPCOMING'
                          ? 'bg-cyan-400/15 border-cyan-400/40 text-cyan-300'
                          : 'bg-slate-800/80 border-slate-700 text-slate-300'
                    }`}
                  >
                    {fx.status === 'LIVE' && <Radio className="w-3 h-3" />}
                    {fx.status} · {fx.minuteOrTime}
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamCrest team={hTeam} size={36} />
                    <span className="font-display text-lg font-bold text-white truncate">
                      {hTeam.shortName}
                    </span>
                  </div>

                  <div className="text-center font-mono-tabular text-xl font-extrabold text-white">
                    {fx.homeScore !== null && fx.awayScore !== null
                      ? `${fx.homeScore} - ${fx.awayScore}`
                      : 'VS'}
                  </div>

                  <div className="flex items-center justify-end gap-2.5 min-w-0">
                    <span className="font-display text-lg font-bold text-white truncate">
                      {aTeam.shortName}
                    </span>
                    <TeamCrest team={aTeam} size={36} />
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{fx.stadiumName}</span>
                  <span className="text-cyan-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                    Mainkan Laga Ini →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Modal for Contest, Quests, Friends, Ranking */}
      {activeDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl fl-surface-glow rounded-2xl overflow-hidden fl-view-enter">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#080E1E]">
              <h3 className="font-display text-2xl font-extrabold text-white tracking-wide">
                {activeDrawer === 'contest' && 'CHAMPIONS CONTEST 2026'}
                {activeDrawer === 'quests' && 'DAILY & SEASON QUESTS'}
                {activeDrawer === 'friends' && 'FRIENDS ONLINE'}
                {activeDrawer === 'ranking' && 'GLOBAL DIVISION RANKING'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 max-h-[75vh] overflow-y-auto space-y-4">
              {activeDrawer === 'contest' && (
                <div className="space-y-5">
                  <div className="relative rounded-2xl overflow-hidden border border-amber-400/40 bg-[#070C1A] grid grid-cols-1 sm:grid-cols-2 items-center">
                    <img
                      src={tournamentTrophyImg}
                      alt="Championship Gold Trophy"
                      referrerPolicy="no-referrer"
                      className="w-full h-48 object-cover"
                    />
                    <div className="p-5 space-y-3">
                      <div className="text-xs font-bold text-amber-300">GRAND PRIZE 25.000 COINS</div>
                      <h4 className="font-display text-3xl font-extrabold text-white">
                        LEGENDS CUP FINALS
                      </h4>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Menangkan turnamen 11 vs 11 atau tantang teman dalam format Online 1 VS 1 untuk menaikkan divisi klub Anda.
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDrawer(null);
                            onStartMatch('kickoff');
                          }}
                          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#060A15] text-xs font-extrabold cursor-pointer"
                        >
                          Masuk Contest Match
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDrawer(null);
                            onOpenOnlineHub('create');
                          }}
                          className="px-4 py-2 rounded-xl bg-cyan-400/15 border border-cyan-400/40 text-cyan-300 text-xs font-bold cursor-pointer"
                        >
                          Buat Room Turnamen
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeDrawer === 'quests' && (
                <div className="space-y-3">
                  {quests.map((q) => {
                    const ready = q.progress >= q.target;
                    return (
                      <div
                        key={q.id}
                        className="bg-[#070C1A] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="font-display text-xl font-bold text-white">{q.title}</div>
                          <div className="text-xs text-slate-400">{q.description}</div>
                          <div className="text-[11px] font-mono-tabular text-amber-300 pt-1">
                            +{q.rewardCoins} Coins · +{q.rewardXp} XP
                          </div>
                        </div>

                        {q.claimed ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            Claimed
                          </span>
                        ) : ready ? (
                          <button
                            type="button"
                            onClick={() => onClaimQuest(q.id)}
                            className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#060A15] text-xs font-extrabold cursor-pointer"
                          >
                            Klaim Hadiah
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDrawer(null);
                              if (q.id === 'q-online-1v1') onOpenOnlineHub('create');
                              else if (q.id === 'q-shooting') onStartMatch('training');
                              else onStartMatch('kickoff');
                            }}
                            className="px-4 py-2 rounded-xl bg-[#0D162C] border border-sky-400/30 text-cyan-300 text-xs font-bold cursor-pointer"
                          >
                            Kerjakan
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeDrawer === 'friends' && (
                <div className="space-y-3">
                  {friends.map((fr) => (
                    <div
                      key={fr.id}
                      className="bg-[#070C1A] border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-xl font-bold text-white">{fr.name}</span>
                          <span
                            className={`text-[10px] font-mono-tabular font-bold ${
                              fr.status === 'ONLINE'
                                ? 'text-emerald-400'
                                : fr.status === 'IN_MATCH'
                                  ? 'text-amber-300'
                                  : 'text-slate-500'
                            }`}
                          >
                            {fr.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {fr.club} · {fr.division} · OVR {fr.overall}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveDrawer(null);
                          onInviteFriend(fr);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Invite Friend</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeDrawer === 'ranking' && (
                <div className="space-y-2.5">
                  {SEASON_RANKINGS.map((row) => (
                    <div
                      key={row.rank}
                      className={`rounded-xl p-3.5 border flex items-center justify-between ${
                        row.isUser
                          ? 'bg-cyan-400/12 border-cyan-400'
                          : 'bg-[#070C1A] border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-tabular text-sm font-extrabold ${
                            row.rank === 1
                              ? 'bg-amber-400 text-[#060A15]'
                              : row.rank <= 3
                                ? 'bg-cyan-400/20 text-cyan-300'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          #{row.rank}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-white">
                            {row.managerName}{' '}
                            {row.isUser && <span className="text-cyan-400 text-xs">(Anda)</span>}
                          </div>
                          <div className="text-xs text-slate-400">
                            {row.clubName} · OVR {row.ovr}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular">
                        <div className="text-sm font-extrabold text-amber-300">{row.points} PTS</div>
                        <div className="text-[11px] text-slate-400">{row.wins} Wins</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
