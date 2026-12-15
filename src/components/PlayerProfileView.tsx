import { useState } from 'react';
import { Activity, Edit3, Heart, Play, Shield, Target, Zap } from 'lucide-react';
import starPlayerImg from '../assets/images/star_player_portrait_1797335276838.jpg';
import managerAvatarImg from '../assets/images/manager_avatar_pro_1797335278400.jpg';
import {
  getCountryForCity,
  getPlayerOverall,
  ManagerProfileState,
} from '../data/clubHubData';
import { MatchMode, Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface PlayerProfileViewProps {
  manager: ManagerProfileState;
  homeTeam: Team;
  selectedPlayerIndex: number;
  onSelectPlayerIndex: (index: number) => void;
  onUpdateManagerName: (name: string) => void;
  onStartMatch: (mode: MatchMode) => void;
  onOpenTeamCenter: () => void;
}

export function PlayerProfileView({
  manager,
  homeTeam,
  selectedPlayerIndex,
  onSelectPlayerIndex,
  onUpdateManagerName,
  onStartMatch,
  onOpenTeamCenter,
}: PlayerProfileViewProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(manager.name);
  const [portraitFailed, setPortraitFailed] = useState(false);

  const squad = homeTeam.players;
  const safeIndex = selectedPlayerIndex >= 0 && selectedPlayerIndex < squad.length ? selectedPlayerIndex : 9;
  const player = squad[safeIndex] ?? squad[0];
  const overall = getPlayerOverall(player, homeTeam);
  const country = getCountryForCity(homeTeam.city);

  const attackSkill = Math.min(98, Math.round((player.shooting * 0.6 + player.passing * 0.4 + homeTeam.attack * 0.15) / 1.15));
  const defenseSkill = Math.min(98, player.defending);
  const finishingSkill = Math.min(99, player.role === 'FWD' ? player.shooting + 2 : player.shooting);
  const healthPct = 98 - (safeIndex % 3);
  const staminaPct = 94 - (safeIndex % 5);

  const statRows = [
    { label: 'Speed', value: player.pace, barColor: 'from-cyan-400 to-blue-500' },
    { label: 'Attack Skill', value: attackSkill, barColor: 'from-blue-400 to-cyan-400' },
    { label: 'Defense Skill', value: defenseSkill, barColor: 'from-sky-400 to-indigo-500' },
    { label: 'Dribbling', value: player.dribbling, barColor: 'from-cyan-400 to-emerald-400' },
    { label: 'Finishing', value: finishingSkill, barColor: 'from-amber-400 to-yellow-300' },
    { label: 'Passing', value: player.passing, barColor: 'from-blue-500 to-cyan-300' },
  ];

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) onUpdateManagerName(cleaned);
    setEditingName(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 fl-view-enter">
      {/* Top Manager Career Bar */}
      <div className="fl-surface rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl overflow-hidden border border-cyan-400/50 bg-[#080E1E] shrink-0">
            <img
              src={managerAvatarImg}
              alt={manager.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-2">
                <input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={22}
                  className="bg-[#060A15] border border-cyan-400/60 rounded-lg px-2.5 py-1 text-sm font-bold text-white outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1 bg-cyan-400 text-[#060A15] rounded-lg text-xs font-bold cursor-pointer"
                >
                  Save
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-white">{manager.name}</h1>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(manager.name);
                    setEditingName(true);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800/70 cursor-pointer"
                  title="Edit Manager Name"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span className="text-cyan-400 font-semibold">{manager.division}</span>
              <span aria-hidden="true">·</span>
              <span>Level {manager.level}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {manager.wins}W {manager.draws}D {manager.losses}L
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenTeamCenter}
            className="px-4 py-2.5 rounded-xl bg-[#091022] hover:bg-slate-800 border border-sky-400/25 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
          >
            Match Center
          </button>
          <button
            type="button"
            onClick={() => onStartMatch('training')}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Target className="w-4 h-4" />
            Training Pitch
          </button>
        </div>
      </div>

      {/* Main Player Spotlight Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: 3D Player Hero Portrait & Identity */}
        <div className="lg:col-span-5 fl-surface-glow rounded-2xl overflow-hidden flex flex-col justify-between relative min-h-[420px]">
          <div className="relative flex-1 min-h-[340px] bg-gradient-to-b from-[#102042] to-[#060A15]">
            {!portraitFailed ? (
              <img
                src={starPlayerImg}
                alt={`${player.name} 3D player visual`}
                referrerPolicy="no-referrer"
                onError={() => setPortraitFailed(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6">
                <TeamCrest team={homeTeam} size={96} />
                <span className="font-display text-3xl font-bold text-white">{player.name}</span>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-[#060A15] via-[#060A15]/30 to-transparent" />

            {/* Top Overlay: OVR & Position */}
            <div className="absolute top-4 left-4 right-4 flex items-start justify-between">
              <div className="bg-[#060A15]/85 backdrop-blur-md border border-amber-400/50 rounded-xl px-3.5 py-2 text-center">
                <div className="font-mono-tabular text-3xl font-extrabold text-amber-300 leading-none">
                  {overall}
                </div>
                <div className="text-[11px] font-bold tracking-wider text-cyan-300 mt-1">
                  {player.positionLabel} · #{player.number}
                </div>
              </div>

              <div className="bg-[#060A15]/80 backdrop-blur-md border border-sky-400/30 rounded-xl p-2 flex items-center gap-2">
                <TeamCrest team={homeTeam} size={32} />
                <span className="text-xs font-bold text-white pr-1">{homeTeam.shortName}</span>
              </div>
            </div>

            {/* Bottom Overlay: Player Name & Country */}
            <div className="absolute bottom-4 left-4 right-4">
              <div className="text-xs font-semibold text-cyan-400">
                {country} · {homeTeam.name}
              </div>
              <h2 className="font-display text-4xl font-extrabold text-white tracking-wide leading-none mt-1">
                {player.name.toUpperCase()}
              </h2>
              <div className="text-xs text-slate-300 mt-1.5">
                Peran {player.role} · Formasi Utama 4-3-3
              </div>
            </div>
          </div>

          {/* Health & Stamina Quick Gauges */}
          <div className="p-4 bg-[#080E1E] border-t border-sky-400/15 grid grid-cols-2 gap-3">
            <div className="bg-[#0C1428] border border-emerald-400/25 rounded-xl p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Heart className="w-3.5 h-3.5 text-emerald-400" />
                  Health
                </span>
                <span className="font-mono-tabular font-bold text-emerald-400">{healthPct}%</span>
              </div>
              <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 rounded-full transition-all duration-300"
                  style={{ width: `${healthPct}%` }}
                />
              </div>
            </div>

            <div className="bg-[#0C1428] border border-cyan-400/25 rounded-xl p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Zap className="w-3.5 h-3.5 text-cyan-400" />
                  Stamina
                </span>
                <span className="font-mono-tabular font-bold text-cyan-400">{staminaPct}%</span>
              </div>
              <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${staminaPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Detailed Attribute Stats & Squad Switcher */}
        <div className="lg:col-span-7 fl-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-6">
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <Activity className="w-5 h-5 text-cyan-400" />
                <h3 className="font-display text-2xl font-bold text-white tracking-wide">
                  PLAYER ATTRIBUTES
                </h3>
              </div>
              <span className="text-xs font-mono-tabular font-bold text-amber-300">
                OVR {overall} / 99
              </span>
            </div>

            {/* Detailed Skill Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              {statRows.map((stat) => (
                <div
                  key={stat.label}
                  className="bg-[#070C1A] border border-slate-800/90 rounded-xl p-3.5"
                >
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-200">{stat.label}</span>
                    <span className="font-mono-tabular text-base font-bold text-white">
                      {stat.value}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full bg-gradient-to-r ${stat.barColor} rounded-full transition-all duration-300`}
                      style={{ width: `${stat.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Squad Player Selector (Inspect any of the 11 players) */}
          <div className="pt-4 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-400">
                PILIH PEMAIN SKUAD ({homeTeam.name})
              </span>
              <span className="text-xs text-cyan-400 font-mono-tabular">11 Players</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {squad.map((p, idx) => {
                const active = idx === safeIndex;
                const pOvr = getPlayerOverall(p, homeTeam);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPlayerIndex(idx)}
                    className={`px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-cyan-400/15 border-cyan-400 text-white shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                        : 'bg-[#070C1A] border-slate-800 text-slate-300 hover:border-sky-400/40'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono-tabular font-bold text-cyan-400">
                        {p.positionLabel}
                      </span>
                      <span className="font-mono-tabular font-bold text-amber-300">{pOvr}</span>
                    </div>
                    <div className="text-xs font-bold truncate mt-0.5">{p.name}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Shield className="w-4 h-4 text-cyan-400" />
              <span>Statistik berpengaruh langsung di pertandingan 3D</span>
            </div>
            <button
              type="button"
              onClick={() => onStartMatch('kickoff')}
              className="px-6 py-3 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Play className="w-4 h-4 fill-[#060A15]" />
              <span>PLAY WITH {player.name.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
