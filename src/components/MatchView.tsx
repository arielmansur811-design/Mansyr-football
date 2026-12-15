import { useEffect, useRef, useState } from 'react';
import { Camera, Pause, Play, RotateCcw, Smartphone, Volume2, VolumeX, LogOut } from 'lucide-react';
import { MatchEngine } from '../game/MatchEngine';
import {
  CameraSettings,
  ConnectedControllerInfo,
  ControllerInputState,
  ControllerSlot,
  MatchHudState,
  MatchMode,
  MatchSettings,
  Team,
} from '../types/game';
import {
  OnlineInputPacket,
  OnlineMatchSnapshot,
  OnlineRole,
} from '../types/multiplayer';
import { CameraSettingsPanel, getCameraModeLabel } from './CameraSettingsPanel';
import { TeamCrest } from './TeamCrest';

export interface OnlineMatchProps {
  roomCode: string;
  role: OnlineRole;
  connectionStatus: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
  opponentConnected: boolean;
  registerGuestInputListener: (cb: ((pkt: OnlineInputPacket) => void) | null) => void;
  registerHostSnapshotListener: (cb: ((snap: OnlineMatchSnapshot) => void) | null) => void;
  onSendGuestInput: (pkt: OnlineInputPacket) => void;
  onSendHostSnapshot: (snap: OnlineMatchSnapshot) => void;
  onReturnToLobby: () => void;
}

interface MatchViewProps {
  homeTeam: Team;
  awayTeam: Team;
  settings: MatchSettings;
  mode: MatchMode;
  online?: OnlineMatchProps;
  controllers: ConnectedControllerInfo[];
  registerRemoteInputListener: (
    cb: ((input: ControllerInputState, slot: ControllerSlot) => void) | null,
  ) => void;
  onSyncControllerState: (state: Record<string, unknown>) => void;
  onHapticEvent: (event: string) => void;
  onUpdateSettings: (settings: MatchSettings) => void;
  onOpenControllerModal: () => void;
  onExitMatch: () => void;
}

function formatClock(seconds: number): string {
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MatchView({
  homeTeam,
  awayTeam,
  settings,
  mode,
  online,
  controllers,
  registerRemoteInputListener,
  onSyncControllerState,
  onHapticEvent,
  onUpdateSettings,
  onOpenControllerModal,
  onExitMatch,
}: MatchViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MatchEngine | null>(null);
  const [matchKey, setMatchKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showCameraSettings, setShowCameraSettings] = useState(false);
  const [hud, setHud] = useState<MatchHudState | null>(null);

  const syncRef = useRef(onSyncControllerState);
  syncRef.current = onSyncControllerState;
  const hapticRef = useRef(onHapticEvent);
  hapticRef.current = onHapticEvent;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const controllersRef = useRef(controllers);
  controllersRef.current = controllers;

  const onlineRole = online?.role;
  const onlineRoomCode = online?.roomCode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new MatchEngine(
      container,
      homeTeam,
      awayTeam,
      settings,
      mode,
      {
        onHudUpdate: (nextHud) => {
          setHud(nextHud);
          syncRef.current({
            homeName: homeTeam.shortName,
            awayName: awayTeam.shortName,
            homeScore: nextHud.homeScore,
            awayScore: nextHud.awayScore,
            clock: formatClock(nextHud.matchClockSeconds),
            phase: nextHud.phase,
            activePlayer: `${nextHud.activePlayerNumber} ${nextHud.activePlayerName}`,
            p2ActivePlayer: nextHud.awayActivePlayerName
              ? `${nextHud.awayActivePlayerNumber} ${nextHud.awayActivePlayerName}`
              : undefined,
          });
        },
        onHapticEvent: (evt) => hapticRef.current(evt),
      },
      onlineRole
        ? {
            role: onlineRole,
            onSendGuestInput: (pkt) => onlineRef.current?.onSendGuestInput(pkt),
            onSendHostSnapshot: (snap) => onlineRef.current?.onSendHostSnapshot(snap),
          }
        : undefined,
    );

    engineRef.current = engine;
    engine.setRemoteAwayActive(controllersRef.current.some((c) => c.slot === 2));

    if (onlineRole === 'host') {
      onlineRef.current?.registerGuestInputListener((pkt) => {
        engine.applyGuestOnlineInput(pkt);
      });
    } else if (onlineRole === 'guest') {
      onlineRef.current?.registerHostSnapshotListener((snap) => {
        engine.applyOnlineSnapshot(snap);
      });
    }

    const prevPauseBySlot: Record<ControllerSlot, boolean> = { 1: false, 2: false };
    registerRemoteInputListener((input, slot) => {
      const pauseDown = Boolean(input.buttons.pause);
      if (pauseDown && !prevPauseBySlot[slot] && !onlineRole) {
        setPaused((prev) => {
          const next = !prev;
          engine.setPaused(next);
          return next;
        });
      }
      prevPauseBySlot[slot] = pauseDown;
      engine.applyRemoteInput(input, slot);
    });

    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setShowCameraSettings((open) => {
          if (open) return false;
          setPaused((prev) => {
            const next = !prev;
            if (!onlineRole || onlineRole === 'host') {
              engine.setPaused(next);
            }
            return next;
          });
          return false;
        });
      }
    };
    window.addEventListener('keydown', onEsc);

    return () => {
      window.removeEventListener('keydown', onEsc);
      registerRemoteInputListener(null);
      if (onlineRole === 'host') onlineRef.current?.registerGuestInputListener(null);
      if (onlineRole === 'guest') onlineRef.current?.registerHostSnapshotListener(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, [homeTeam, awayTeam, mode, matchKey, onlineRole, onlineRoomCode]);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    const hasSlot2 = controllers.some((c) => c.slot === 2);
    engineRef.current?.setRemoteAwayActive(hasSlot2);
  }, [controllers]);

  const togglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      if (!onlineRole || onlineRole === 'host') {
        engineRef.current?.setPaused(next);
      }
      return next;
    });
  };

  const handleRestart = () => {
    setPaused(false);
    setMatchKey((k) => k + 1);
  };

  const handleCameraChange = (nextCamera: CameraSettings) => {
    onUpdateSettings({ ...settings, camera: nextCamera });
  };

  return (
    <div className="relative w-full h-full bg-[#080B12] overflow-hidden select-none">
      {/* Dedicated Full-Viewport WebGL Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Broadcast Scorebug (Top Left) */}
      {hud && (
        <div className="pointer-events-none absolute top-4 left-4 z-20 flex items-center bg-[#080B12]/90 border border-slate-700/80 rounded-lg overflow-hidden shadow-lg">
          <div className="flex items-center gap-2 px-3 py-2 border-r border-slate-800">
            <span
              className="w-2.5 h-5 rounded-sm"
              style={{ backgroundColor: homeTeam.homeKit.primary }}
            />
            <span className="font-display text-lg font-bold tracking-wide text-white">
              {homeTeam.shortName}
            </span>
          </div>

          <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-900 font-mono-tabular text-lg font-bold text-white">
            <span>{hud.homeScore}</span>
            <span className="text-slate-500">-</span>
            <span>{hud.awayScore}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 border-l border-slate-800">
            <span className="font-display text-lg font-bold tracking-wide text-white">
              {awayTeam.shortName}
            </span>
            <span
              className="w-2.5 h-5 rounded-sm"
              style={{ backgroundColor: awayTeam.awayKit.primary }}
            />
          </div>

          <div className="px-3.5 py-2 bg-emerald-500 text-slate-950 font-mono-tabular text-sm font-bold">
            {mode === 'training' ? 'TRAIN' : `${hud.half === 1 ? '1H' : '2H'} ${formatClock(hud.matchClockSeconds)}`}
          </div>
        </div>
      )}

      {/* Top-Right Compact Utility Controls */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        {online && (
          <div
            className={`px-3 py-2 bg-[#080B12]/90 border rounded-lg text-xs font-mono-tabular font-bold flex items-center gap-2 ${
              online.connectionStatus === 'CONNECTED' && online.opponentConnected
                ? 'border-emerald-500/50 text-emerald-400'
                : 'border-amber-500/60 text-amber-300'
            }`}
          >
            <span>{online.roomCode}</span>
            <span className="text-slate-500">·</span>
            <span className={online.role === 'host' ? 'text-sky-400' : 'text-rose-400'}>
              {online.role === 'host' ? 'HOME' : 'AWAY'}
            </span>
          </div>
        )}
        <button
          onClick={onOpenControllerModal}
          className="px-3 py-2 bg-[#080B12]/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-emerald-400" />
          <span className="font-mono-tabular">{controllers.length} HP</span>
        </button>
        <button
          onClick={() => setShowCameraSettings((v) => !v)}
          className={`px-3 py-2 border rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            showCameraSettings
              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
              : 'bg-[#080B12]/90 hover:bg-slate-800 border-slate-700/80 text-slate-200'
          }`}
          title="Camera Settings"
        >
          <Camera className="w-4 h-4" />
          <span className="hidden sm:inline">{getCameraModeLabel(settings.camera.mode).replace(' Camera', '')}</span>
          <span className="sm:hidden">Cam</span>
        </button>
        <button
          onClick={() => onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
          className="p-2 bg-[#080B12]/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg text-slate-200 cursor-pointer"
          title="Toggle Sound"
        >
          {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
        <button
          onClick={togglePause}
          className="px-3 py-2 bg-[#080B12]/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
        >
          <Pause className="w-4 h-4" />
          <span>{online ? 'Menu' : 'Pause'}</span>
        </button>
      </div>

      {/* Opponent Disconnected / Reconnecting Banner */}
      {online && (!online.opponentConnected || online.connectionStatus !== 'CONNECTED') && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-[#080B12]/95 border border-amber-500/60 px-4 py-2 rounded-lg text-xs text-amber-300 font-semibold flex items-center gap-3 shadow-xl">
          <span>
            {online.connectionStatus !== 'CONNECTED'
              ? 'Koneksi terputus — mencoba menyambungkan ulang...'
              : 'Lawan terputus — menunggu koneksi ulang...'}
          </span>
          <button
            onClick={onExitMatch}
            className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 rounded text-rose-200 cursor-pointer"
          >
            Keluar
          </button>
        </div>
      )}

      {/* PES 2021-Style Non-Blocking Camera Settings Menu */}
      {showCameraSettings && (
        <CameraSettingsPanel
          camera={settings.camera}
          onChange={handleCameraChange}
          onClose={() => setShowCameraSettings(false)}
        />
      )}

      {/* Center Broadcast Banner (GOAL, KICK OFF, CORNER, PENALTY) */}
      {hud?.bannerText && hud.phase !== 'halftime' && hud.phase !== 'fulltime' && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
          <div className="bg-[#080B12]/95 border border-emerald-400/60 px-8 py-3 rounded-xl shadow-2xl text-center">
            <div className="font-display text-4xl font-extrabold tracking-wider text-emerald-400">
              {hud.bannerText}
            </div>
            {hud.bannerSubtext && (
              <div className="text-xs font-medium text-slate-200 mt-0.5">{hud.bannerSubtext}</div>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Left Active Player Indicator & Power Bar */}
      {hud && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 w-60 bg-[#080B12]/90 border border-slate-700/80 rounded-lg p-3 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-sm font-bold text-sky-400">
                #{hud.activePlayerNumber}
              </span>
              <span className="font-display text-xl font-bold text-white truncate max-w-[130px]">
                {hud.activePlayerName}
              </span>
            </div>
            <span className="text-xs font-mono-tabular text-slate-400">{hud.activePlayerRole}</span>
          </div>

          {/* Stamina Bar */}
          <div className="mt-2">
            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${Math.round(hud.activePlayerStamina)}%` }}
              />
            </div>
          </div>

          {/* Shot Power Meter */}
          <div className="mt-2">
            <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
              <span>SHOT POWER</span>
              <span className="font-mono-tabular">{Math.round(hud.shotPower * 100)}%</span>
            </div>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${Math.round(hud.shotPower * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Center 2D Pitch Radar Minimap */}
      {hud && (
        <div className="pointer-events-none hidden sm:block absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-52 h-32 bg-[#0b2e19]/90 border border-slate-600/80 rounded-lg overflow-hidden shadow-lg">
          <svg viewBox="-1.08 -1.08 2.16 2.16" className="w-full h-full">
            <rect x="-1" y="-1" width="2" height="2" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.03" />
            <line x1="0" y1="-1" x2="0" y2="1" stroke="rgba(255,255,255,0.4)" strokeWidth="0.025" />
            <circle cx="0" cy="0" r="0.22" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.025" />
            <rect x="-1" y="-0.58" width="0.32" height="1.16" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.025" />
            <rect x="0.68" y="-0.58" width="0.32" height="1.16" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.025" />

            {hud.radarPlayers.map((rp, i) => (
              <circle
                key={i}
                cx={rp.x}
                cy={rp.z}
                r={rp.isControlled ? 0.085 : 0.055}
                fill={rp.isControlled ? '#38bdf8' : rp.team === 'home' ? '#22c55e' : '#f43f5e'}
                stroke={rp.isControlled ? '#ffffff' : 'none'}
                strokeWidth="0.025"
              />
            ))}
            <circle cx={hud.radarBall.x} cy={hud.radarBall.z} r="0.055" fill="#facc15" />
          </svg>
        </div>
      )}

      {/* Bottom-Right Subtle Key Guide */}
      <div className="pointer-events-none hidden lg:block absolute bottom-4 right-4 z-20 bg-[#080B12]/90 border border-slate-800 rounded-lg px-3.5 py-2.5 text-[11px] text-slate-300 space-y-0.5">
        <div><span className="font-mono-tabular text-white font-bold">WASD</span> Move · <span className="font-mono-tabular text-white font-bold">Shift</span> Sprint</div>
        <div><span className="font-mono-tabular text-sky-400 font-bold">J</span> Pass · <span className="font-mono-tabular text-amber-400 font-bold">L</span> Through / Loft</div>
        <div><span className="font-mono-tabular text-rose-400 font-bold">K</span> Shoot · <span className="font-mono-tabular text-emerald-400 font-bold">Space</span> Tackle · <span className="font-mono-tabular text-white font-bold">Q</span> Switch</div>
      </div>

      {/* Pause Overlay */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md bg-[#0E1422] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-3xl font-bold text-white text-center">
              {online ? 'ONLINE MATCH MENU' : 'MATCH PAUSED'}
            </h2>
            <div className="space-y-2.5">
              <button
                onClick={togglePause}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                Resume Match
              </button>
              <button
                onClick={onOpenControllerModal}
                className="w-full py-3 bg-[#080B12] hover:bg-slate-800 border border-slate-800 text-white font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-emerald-400" />
                Smartphone Controller ({controllers.length})
              </button>
              {!online && (
                <button
                  onClick={handleRestart}
                  className="w-full py-3 bg-[#080B12] hover:bg-slate-800 border border-slate-800 text-white font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Restart Match
                </button>
              )}
              {online?.role === 'host' && (
                <button
                  onClick={online.onReturnToLobby}
                  className="w-full py-3 bg-[#080B12] hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Return to Online Lobby
                </button>
              )}
              <button
                onClick={onExitMatch}
                className="w-full py-3 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {online ? 'Leave Online Room' : 'Return to Main Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Halftime / Fulltime Stats Summary Overlay */}
      {hud && (hud.phase === 'halftime' || hud.phase === 'fulltime') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-xl bg-[#0E1422] border border-slate-800 rounded-xl p-6 md:p-8 space-y-6">
            <div className="text-center">
              <div className="text-xs font-semibold tracking-widest text-emerald-400">
                {hud.phase === 'halftime' ? 'END OF 1ST HALF' : 'FINAL RESULT'}
              </div>
              <h2 className="font-display text-4xl font-extrabold text-white mt-1">
                {hud.phase === 'halftime' ? 'HALF TIME' : 'FULL TIME'}
              </h2>
            </div>

            <div className="flex items-center justify-center gap-6 py-4 bg-[#080B12] border border-slate-800 rounded-xl">
              <div className="flex items-center gap-3">
                <TeamCrest team={homeTeam} size={48} />
                <span className="font-display text-2xl font-bold text-white">{homeTeam.shortName}</span>
              </div>
              <div className="font-mono-tabular text-4xl font-bold text-white">
                {hud.homeScore} - {hud.awayScore}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-display text-2xl font-bold text-white">{awayTeam.shortName}</span>
                <TeamCrest team={awayTeam} size={48} />
              </div>
            </div>

            <div className="space-y-2.5 text-sm">
              {[
                ['Possession', `${hud.stats.homePossession}%`, `${hud.stats.awayPossession}%`],
                ['Shots (On Target)', `${hud.stats.homeShots} (${hud.stats.homeShotsOnTarget})`, `${hud.stats.awayShots} (${hud.stats.awayShotsOnTarget})`],
                ['Passes Completed', String(hud.stats.homePasses), String(hud.stats.awayPasses)],
                ['Tackles', String(hud.stats.homeTackles), String(hud.stats.awayTackles)],
                ['Corners', String(hud.stats.homeCorners), String(hud.stats.awayCorners)],
                ['Fouls', String(hud.stats.homeFouls), String(hud.stats.awayFouls)],
              ].map(([label, hVal, aVal]) => (
                <div key={label} className="grid grid-cols-3 items-center py-1.5 border-b border-slate-800/70">
                  <span className="font-mono-tabular font-bold text-sky-400">{hVal}</span>
                  <span className="text-center text-xs text-slate-400">{label}</span>
                  <span className="font-mono-tabular font-bold text-rose-400 text-right">{aVal}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-3 pt-2">
              {hud.phase === 'halftime' ? (
                online?.role === 'guest' ? (
                  <div className="flex-1 py-3 bg-[#080B12] border border-slate-800 text-center text-sm font-semibold text-slate-300 rounded-lg">
                    Menunggu Host memulai Babak ke-2...
                  </div>
                ) : (
                  <button
                    onClick={() => engineRef.current?.resumeSecondHalf()}
                    className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
                  >
                    Start 2nd Half
                  </button>
                )
              ) : online ? (
                <>
                  {online.role === 'host' && (
                    <button
                      onClick={online.onReturnToLobby}
                      className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
                    >
                      Return to Online Lobby
                    </button>
                  )}
                  <button
                    onClick={onExitMatch}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg cursor-pointer"
                  >
                    Leave Online Room
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={handleRestart}
                    className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
                  >
                    Play Rematch
                  </button>
                  <button
                    onClick={onExitMatch}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg cursor-pointer"
                  >
                    Main Menu
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
