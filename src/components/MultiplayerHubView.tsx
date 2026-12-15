import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Globe,
  KeyRound,
  PlusCircle,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { FriendItem, ManagerProfileState } from '../data/clubHubData';
import { ConnectedControllerInfo, MatchSettings, Team } from '../types/game';
import { OnlineMatchSettings, OnlineRole, OnlineRoomState, PlayerAvatarId } from '../types/multiplayer';
import { MultiplayerLobby } from './MultiplayerLobby';
import { OnlineCreateRoom } from './OnlineCreateRoom';
import { OnlineJoinRoom } from './OnlineJoinRoom';

interface MultiplayerHubViewProps {
  manager: ManagerProfileState;
  friends: FriendItem[];
  teams: Team[];
  homeTeam: Team;
  awayTeam: Team;
  settings: MatchSettings;
  controllers: ConnectedControllerInfo[];
  initialSubView?: 'hub' | 'create' | 'join';
  initialJoinCode?: string;
  session: {
    room: OnlineRoomState;
    playerId: string;
    role: OnlineRole;
  } | null;
  connectionStatus: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
  opponentConnected: boolean;
  loading: boolean;
  error: string | null;
  onCreateRoom: (playerName: string, avatar: PlayerAvatarId) => Promise<void>;
  onJoinRoom: (code: string, playerName: string, avatar: PlayerAvatarId) => Promise<void>;
  onToggleReady: (ready: boolean) => void;
  onSelectTeam: (team: Team, side?: 'home' | 'away') => void;
  onUpdateSettings: (settings: OnlineMatchSettings) => void;
  onKickPlayer: (targetId: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onOpenControllerModal: () => void;
  onBackToHome: () => void;
  onClearError: () => void;
}

export function MultiplayerHubView({
  friends,
  teams,
  controllers,
  initialSubView = 'hub',
  initialJoinCode = '',
  session,
  connectionStatus,
  opponentConnected,
  loading,
  error,
  onCreateRoom,
  onJoinRoom,
  onToggleReady,
  onSelectTeam,
  onUpdateSettings,
  onKickPlayer,
  onStartMatch,
  onLeaveRoom,
  onOpenControllerModal,
  onBackToHome,
  onClearError,
}: MultiplayerHubViewProps) {
  const [subView, setSubView] = useState<'hub' | 'create' | 'join'>(initialSubView);
  const [invitedFriendId, setInvitedFriendId] = useState<string | null>(null);

  if (session) {
    return (
      <div className="fl-view-enter">
        <MultiplayerLobby
          room={session.room}
          playerId={session.playerId}
          role={session.role}
          connectionStatus={connectionStatus}
          opponentConnected={opponentConnected}
          teams={teams}
          controllers={controllers}
          error={error}
          onToggleReady={onToggleReady}
          onSelectTeam={onSelectTeam}
          onUpdateSettings={onUpdateSettings}
          onKickPlayer={onKickPlayer}
          onStartMatch={onStartMatch}
          onOpenControllerModal={onOpenControllerModal}
          onLeaveRoom={onLeaveRoom}
        />
      </div>
    );
  }

  if (subView === 'create') {
    return (
      <div className="fl-view-enter">
        <OnlineCreateRoom
          loading={loading}
          error={error}
          onCreate={onCreateRoom}
          onBack={() => {
            onClearError();
            setSubView('hub');
          }}
        />
      </div>
    );
  }

  if (subView === 'join') {
    return (
      <div className="fl-view-enter">
        <OnlineJoinRoom
          initialCode={initialJoinCode}
          loading={loading}
          error={error}
          onJoin={onJoinRoom}
          onBack={() => {
            onClearError();
            setSubView('hub');
          }}
        />
      </div>
    );
  }

  const handleInviteFriend = (friend: FriendItem) => {
    setInvitedFriendId(friend.id);
    setTimeout(() => {
      setInvitedFriendId(null);
      setSubView('create');
    }, 550);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 fl-view-enter">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="p-2.5 rounded-xl bg-[#0D1528] border border-sky-400/25 text-slate-200 hover:text-cyan-400 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="text-xs font-semibold text-cyan-400">ONLINE ARENA 1 VS 1</div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
              MULTIPLAYER HUB
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-300">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span>Server-Validated Room Code · Vercel WSS Ready</span>
        </div>
      </div>

      {/* Create Room + Join Room Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="fl-surface-glow rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center">
              <PlusCircle className="w-6 h-6 text-cyan-300" />
            </div>
            <h2 className="font-display text-3xl font-extrabold text-white">CREATE ROOM</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Buat room pertandingan privat 1 VS 1. Dapatkan kode room unik 6 karakter, pilih stadion, dan undang teman untuk bertanding real-time.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClearError();
              setSubView('create');
            }}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>CREATE ROOM</span>
          </button>
        </div>

        <div className="fl-surface rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-400/40 flex items-center justify-center">
              <KeyRound className="w-6 h-6 text-blue-300" />
            </div>
            <h2 className="font-display text-3xl font-extrabold text-white">JOIN ROOM</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Sudah punya kode room dari teman (contoh: BOLA26)? Masukkan kode 6 karakter untuk langsung masuk ke Multiplayer Lobby sebagai Away Team.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClearError();
              setSubView('join');
            }}
            className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>INPUT ROOM CODE & JOIN</span>
          </button>
        </div>
      </div>

      {/* Friends Online + Invite Friend Section */}
      <div className="fl-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="font-display text-2xl font-bold text-white">FRIENDS ONLINE</h3>
              <p className="text-xs text-slate-400">
                Undang teman langsung untuk membuat room dan membagikan tautan pertandingan.
              </p>
            </div>
          </div>
          <span className="font-mono-tabular text-xs font-bold text-cyan-400">
            {friends.filter((f) => f.status !== 'OFFLINE').length} Online
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {friends.map((fr) => {
            const invited = invitedFriendId === fr.id;
            return (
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
                  onClick={() => handleInviteFriend(fr)}
                  className="px-3.5 py-2 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {invited ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>{invited ? 'Opening Room...' : 'Invite Friend'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
