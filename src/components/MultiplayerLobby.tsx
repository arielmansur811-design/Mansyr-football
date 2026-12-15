import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  LogOut,
  Play,
  Share2,
  Shield,
  Smartphone,
  UserMinus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { STADIUMS } from '../data/stadiums';
import { buildRoomInviteUrl } from '../services/multiplayerClient';
import { ConnectedControllerInfo, Team } from '../types/game';
import { OnlineMatchSettings, OnlineRole, OnlineRoomState } from '../types/multiplayer';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { TeamCrest } from './TeamCrest';

interface MultiplayerLobbyProps {
  room: OnlineRoomState;
  playerId: string;
  role: OnlineRole;
  connectionStatus: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
  opponentConnected: boolean;
  teams: Team[];
  controllers: ConnectedControllerInfo[];
  error: string | null;
  onToggleReady: (ready: boolean) => void;
  onSelectTeam: (team: Team, side?: 'home' | 'away') => void;
  onUpdateSettings: (settings: OnlineMatchSettings) => void;
  onKickPlayer: (targetId: string) => void;
  onStartMatch: () => void;
  onOpenControllerModal: () => void;
  onLeaveRoom: () => void;
}

export function MultiplayerLobby({
  room,
  playerId,
  role,
  connectionStatus,
  opponentConnected,
  teams,
  controllers,
  error,
  onToggleReady,
  onSelectTeam,
  onUpdateSettings,
  onKickPlayer,
  onStartMatch,
  onOpenControllerModal,
  onLeaveRoom,
}: MultiplayerLobbyProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [sharedInvite, setSharedInvite] = useState(false);

  const isHost = role === 'host';
  const hostPlayer = room.players.find((p) => p.role === 'host');
  const guestPlayer = room.players.find((p) => p.role === 'guest');
  const me = room.players.find((p) => p.id === playerId);
  const canHostStart = Boolean(
    isHost && hostPlayer && guestPlayer && guestPlayer.ready && hostPlayer.ready,
  );

  const inviteUrl = buildRoomInviteUrl(room.code);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareInvitation = async () => {
    const shareText = `Ayo main FOOTBALL LEGENDS 2026 1 VS 1! Kode Room: ${room.code} — Gabung di ${inviteUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'FOOTBALL LEGENDS 2026 - Online Invitation',
          text: `Gabung ke room ${room.code} untuk bertanding 1 VS 1!`,
          url: inviteUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported -> copy fallback
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSharedInvite(true);
      setTimeout(() => setSharedInvite(false), 2500);
    } catch {
      // ignore
    }
  };

  const myTeamSide = me?.teamSide ?? (isHost ? 'home' : 'away');
  const mySelectedTeamId = myTeamSide === 'home' ? room.homeTeam.id : room.awayTeam.id;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Room Code Banner */}
      <div className="fl-surface-glow rounded-2xl p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold tracking-widest text-cyan-400">
              1 VS 1 ONLINE LOBBY
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular font-bold ${
                connectionStatus === 'CONNECTED'
                  ? 'text-emerald-400'
                  : connectionStatus === 'CONNECTING'
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {connectionStatus === 'CONNECTED' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {connectionStatus}
            </span>
          </div>
          <h2 className="font-display text-3xl md:text-4xl font-extrabold text-white">
            MULTIPLAYER MATCH ROOM
          </h2>
          <p className="text-xs text-slate-400">
            Bagikan kode room ke teman Anda. Kedua pemain harus siap sebelum Host memulai pertandingan.
          </p>
        </div>

        {/* Big Room Code Display + Copy + Share */}
        <div className="flex flex-wrap items-center gap-3 bg-[#060A15] border border-cyan-400/45 rounded-2xl px-5 py-3.5">
          <div>
            <div className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">
              ROOM CODE
            </div>
            <div className="font-mono-tabular text-4xl font-extrabold tracking-[0.22em] text-cyan-300">
              {room.code}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pl-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="px-3.5 py-2 bg-[#0D1528] hover:bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-cyan-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{copiedCode ? 'COPIED!' : 'COPY CODE'}</span>
            </button>

            <button
              type="button"
              onClick={handleShareInvitation}
              className="px-3.5 py-2 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 rounded-xl text-xs font-extrabold text-[#060A15] flex items-center gap-1.5 cursor-pointer"
            >
              {sharedInvite ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{sharedInvite ? 'INVITE COPIED!' : 'SHARE INVITATION'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-xs text-rose-300 font-medium">
          {error}
        </div>
      )}

      {/* 2 Player Matchup Slots (Home vs Away) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* HOME / HOST SLOT */}
        <div className="bg-[#0E1422] border border-sky-500/40 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <PlayerAvatarBadge avatar={hostPlayer?.avatar ?? 'captain'} size={52} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-2xl font-bold text-white">
                    {hostPlayer?.name ?? 'Host'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/15 border border-amber-400/40 rounded text-[10px] font-bold text-amber-300">
                    <Crown className="w-3 h-3" />
                    HOST
                  </span>
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs">
                  <span className="text-sky-400 font-semibold">HOME TEAM</span>
                  <span
                    className={`font-mono-tabular font-bold ${
                      isHost
                        ? connectionStatus === 'CONNECTED'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                        : opponentConnected || hostPlayer?.connected
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {isHost
                      ? connectionStatus
                      : opponentConnected || hostPlayer?.connected
                        ? 'CONNECTED'
                        : 'RECONNECTING'}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`px-3 py-1 rounded-lg text-xs font-mono-tabular font-bold border ${
                hostPlayer?.ready
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-[#080B12] border-slate-700 text-slate-400'
              }`}
            >
              {hostPlayer?.ready ? 'READY' : 'WAITING'}
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#080B12] border border-slate-800 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <TeamCrest team={room.homeTeam} size={44} />
              <div>
                <div className="font-display text-xl font-bold text-white">{room.homeTeam.name}</div>
                <div className="text-xs text-slate-400">
                  OVR {room.homeTeam.overall} · ATT {room.homeTeam.attack} · DEF {room.homeTeam.defense}
                </div>
              </div>
            </div>
            <span className="font-mono-tabular text-xs font-bold text-sky-400">
              {room.homeTeam.shortName}
            </span>
          </div>
        </div>

        {/* AWAY / GUEST SLOT */}
        <div className="bg-[#0E1422] border border-rose-500/40 rounded-xl p-5 flex flex-col justify-between gap-4">
          {guestPlayer ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <PlayerAvatarBadge avatar={guestPlayer.avatar} size={52} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-2xl font-bold text-white">
                        {guestPlayer.name}
                      </span>
                      {!isHost && (
                        <span className="text-[10px] font-bold text-sky-400">(ANDA)</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs">
                      <span className="text-rose-400 font-semibold">AWAY TEAM</span>
                      <span
                        className={`font-mono-tabular font-bold ${
                          !isHost
                            ? connectionStatus === 'CONNECTED'
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                            : opponentConnected
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {!isHost
                          ? connectionStatus
                          : opponentConnected
                            ? 'CONNECTED'
                            : 'SYNCING'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className={`px-3 py-1 rounded-lg text-xs font-mono-tabular font-bold border ${
                      guestPlayer.ready
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#080B12] border-slate-700 text-slate-400'
                    }`}
                  >
                    {guestPlayer.ready ? 'READY' : 'NOT READY'}
                  </div>

                  {isHost && (
                    <button
                      type="button"
                      onClick={() => onKickPlayer(guestPlayer.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 cursor-pointer"
                      title="Keluarkan Pemain"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between bg-[#080B12] border border-slate-800 rounded-xl px-4 py-3">
                <div className="flex items-center gap-3">
                  <TeamCrest team={room.awayTeam} size={44} />
                  <div>
                    <div className="font-display text-xl font-bold text-white">{room.awayTeam.name}</div>
                    <div className="text-xs text-slate-400">
                      OVR {room.awayTeam.overall} · ATT {room.awayTeam.attack} · DEF {room.awayTeam.defense}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular text-xs font-bold text-rose-400">
                  {room.awayTeam.shortName}
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-8 space-y-2">
              <div className="font-display text-2xl font-bold text-slate-300">
                MENUNGGU PEMAIN KEDUA...
              </div>
              <p className="text-xs text-slate-400 max-w-xs">
                Minta teman Anda membuka <span className="text-white font-semibold">JOIN ROOM</span> dan memasukkan kode{' '}
                <span className="font-mono-tabular text-emerald-400 font-bold">{room.code}</span>.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Team Selection + Match/Stadium Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Team Selection */}
        <div className="lg:col-span-8 bg-[#0E1422] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-2xl font-bold text-white">
                PILIH TIM ({myTeamSide === 'home' ? 'HOME' : 'AWAY'})
              </h3>
              <p className="text-xs text-slate-400">
                Setiap pemain memilih timnya sendiri untuk pertandingan 1 VS 1.
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-slate-400">{teams.length} Klub Tersedia</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {teams.map((team) => {
              const selected = mySelectedTeamId === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => onSelectTeam(team, myTeamSide)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-[#080B12] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <TeamCrest team={team} size={36} />
                    <span className="font-mono-tabular text-sm font-bold text-white">
                      {team.overall}
                    </span>
                  </div>
                  <div className="mt-2 font-display text-lg font-bold truncate">{team.name}</div>
                  <div className="text-[11px] text-slate-400">{team.shortName}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stadium & Match Rules (Host editable, Guest read-only) */}
        <div className="lg:col-span-4 bg-[#0E1422] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-bold text-white">STADION & DURASI</h3>
            <span className="text-[11px] font-semibold text-slate-400">
              {isHost ? 'HOST CONTROL' : 'HOST ONLY'}
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">DURASI</label>
            <div className="grid grid-cols-4 gap-1.5">
              {([3, 5, 8, 10] as const).map((min) => (
                <button
                  key={min}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ ...room.settings, durationMinutes: min })}
                  className={`py-2 rounded-lg text-xs font-mono-tabular font-bold border ${
                    room.settings.durationMinutes === min
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-[#080B12] text-slate-300 border-slate-800'
                  } ${isHost ? 'cursor-pointer' : 'opacity-80 cursor-default'}`}
                >
                  {min}m
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">WAKTU</label>
            <div className="grid grid-cols-2 gap-2">
              {(['day', 'night'] as const).map((tod) => (
                <button
                  key={tod}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ ...room.settings, timeOfDay: tod })}
                  className={`py-2 rounded-lg text-xs font-semibold border ${
                    room.settings.timeOfDay === tod
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-[#080B12] text-slate-300 border-slate-800'
                  } ${isHost ? 'cursor-pointer' : 'opacity-80 cursor-default'}`}
                >
                  {tod === 'day' ? 'Siang' : 'Malam'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">STADION</label>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {STADIUMS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ ...room.settings, stadiumId: st.id })}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs ${
                    room.settings.stadiumId === st.id
                      ? 'bg-slate-800 border-emerald-400 text-white'
                      : 'bg-[#080B12] border-slate-800 text-slate-300'
                  } ${isHost ? 'cursor-pointer' : 'opacity-80 cursor-default'}`}
                >
                  <span className="font-semibold truncate">{st.name}</span>
                  <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="fl-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-4 py-2.5 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{isHost ? 'Close Room' : 'Leave Room'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenControllerModal}
            className="px-4 py-2.5 bg-[#060A15] hover:bg-slate-800 border border-sky-400/30 text-slate-200 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-cyan-400" />
            <span>Remote Controller HP ({controllers.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleReady(!me?.ready)}
            className={`px-6 py-3 rounded-xl text-sm font-bold flex items-center gap-2 border cursor-pointer transition-colors ${
              me?.ready
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-blue-600 hover:bg-blue-500 border-blue-400 text-white'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{me?.ready ? 'READY (BATALKAN)' : 'READY'}</span>
          </button>

          {isHost && (
            <button
              type="button"
              disabled={!canHostStart}
              onClick={onStartMatch}
              className="px-7 py-3 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 disabled:opacity-45 disabled:cursor-not-allowed text-[#060A15] font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-[#060A15]" />
              <span>START MATCH</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
