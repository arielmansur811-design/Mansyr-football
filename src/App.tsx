import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Gem, Globe, Play, Smartphone } from 'lucide-react';
import { BottomNavBar } from './components/BottomNavBar';
import { ChatView } from './components/ChatView';
import { ControllerConnectModal } from './components/ControllerConnectModal';
import { HomeDashboardView } from './components/HomeDashboardView';
import { MatchCenterView } from './components/MatchCenterView';
import { MatchView } from './components/MatchView';
import { MobileController } from './components/MobileController';
import { MultiplayerHubView } from './components/MultiplayerHubView';
import { NewsView } from './components/NewsView';
import { PlayerProfileView } from './components/PlayerProfileView';
import {
  ChatMessageItem,
  FriendItem,
  INITIAL_CHAT_MESSAGES,
  INITIAL_FRIENDS,
  loadSavedHubState,
  ManagerProfileState,
  NavTab,
  NewsArticle,
  QuestItem,
  saveHubState,
} from './data/clubHubData';
import { STADIUMS } from './data/stadiums';
import { INITIAL_TEAMS } from './data/teams';
import { useHostSocket } from './hooks/useHostSocket';
import { useMultiplayerRoom } from './hooks/useMultiplayerRoom';
import { loadCameraSettings, saveCameraSettings } from './services/cameraStorage';
import { buildRoomInviteUrl } from './services/multiplayerClient';
import { TransportMode } from './services/networkConfig';
import {
  ControllerInputState,
  ControllerSlot,
  MatchMode,
  MatchSettings,
  Team,
} from './types/game';

export default function App() {
  const controllerRoute = useMemo(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code') ?? '';
    const session = params.get('session') ?? '';
    const rawMode = params.get('mode');
    const mode: TransportMode | undefined =
      rawMode === 'cloud-wss' || rawMode === 'ws' ? rawMode : undefined;
    const rawSlot = params.get('slot');
    const slot: ControllerSlot | undefined =
      rawSlot === '1' ? 1 : rawSlot === '2' ? 2 : undefined;

    return {
      isController: path.startsWith('/controller'),
      code,
      session,
      mode,
      slot,
    };
  }, []);

  if (controllerRoute.isController) {
    return (
      <MobileController
        initialCode={controllerRoute.code}
        initialSession={controllerRoute.session}
        initialMode={controllerRoute.mode}
        initialSlot={controllerRoute.slot}
      />
    );
  }

  return <DesktopGameApp />;
}

function DesktopGameApp() {
  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('join') ?? '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }, []);

  const initialHub = useMemo(() => loadSavedHubState(), []);
  const [manager, setManager] = useState<ManagerProfileState>(initialHub.profile);
  const [quests, setQuests] = useState<QuestItem[]>(initialHub.quests);
  const [friends] = useState<FriendItem[]>(INITIAL_FRIENDS);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>(INITIAL_CHAT_MESSAGES);
  const [unreadChat, setUnreadChat] = useState(0);

  useEffect(() => {
    saveHubState(manager, quests);
  }, [manager, quests]);

  const [teams, setTeams] = useState<Team[]>(INITIAL_TEAMS);
  const [homeTeam, setHomeTeam] = useState<Team>(INITIAL_TEAMS[0]);
  const [awayTeam, setAwayTeam] = useState<Team>(INITIAL_TEAMS[1]);
  const [selectedPlayerIndex, setSelectedPlayerIndex] = useState(9);

  const [settings, setSettings] = useState<MatchSettings>(() => ({
    durationMinutes: 5,
    timeOfDay: 'night',
    difficulty: 'regular',
    stadiumId: STADIUMS[0].id,
    camera: loadCameraSettings(),
    soundEnabled: true,
  }));

  const handleUpdateSettings = useCallback((next: MatchSettings) => {
    setSettings(next);
    saveCameraSettings(next.camera);
  }, []);

  const [activeTab, setActiveTab] = useState<NavTab>('matches');
  const [showMultiplayerHub, setShowMultiplayerHub] = useState<boolean>(Boolean(initialJoinCode));
  const [mpSubView, setMpSubView] = useState<'hub' | 'create' | 'join'>(
    initialJoinCode ? 'join' : 'hub',
  );
  const [inMatch, setInMatch] = useState(false);
  const [matchMode, setMatchMode] = useState<MatchMode>('kickoff');
  const [showControllerModal, setShowControllerModal] = useState(false);

  const remoteListenerRef = useRef<
    ((input: ControllerInputState, slot: ControllerSlot) => void) | null
  >(null);

  const handleRemoteInput = useCallback(
    (input: ControllerInputState, slot: ControllerSlot) => {
      remoteListenerRef.current?.(input, slot);
    },
    [],
  );

  const {
    roomCode,
    sessionId,
    transportMode,
    connectionStatus,
    serverStatus,
    networkChangeNotice,
    clearNetworkChangeNotice,
    controllers,
    netInfo,
    switchTransportMode,
    refreshNetworkInfo,
    sendMatchState,
    sendHaptic,
    disconnectController,
  } = useHostSocket(handleRemoteInput);

  const mp = useMultiplayerRoom();

  const registerRemoteInputListener = useCallback(
    (cb: ((input: ControllerInputState, slot: ControllerSlot) => void) | null) => {
      remoteListenerRef.current = cb;
    },
    [],
  );

  const advanceQuest = useCallback((questId: string) => {
    setQuests((prev) =>
      prev.map((q) => (q.id === questId ? { ...q, progress: q.target } : q)),
    );
  }, []);

  const handleClaimQuest = useCallback((questId: string) => {
    setQuests((prev) => {
      const target = prev.find((q) => q.id === questId);
      if (!target || target.claimed || target.progress < target.target) return prev;
      setManager((m) => {
        const nextXp = m.xp + target.rewardXp;
        const leveledUp = nextXp >= m.xpMax;
        return {
          ...m,
          coins: m.coins + target.rewardCoins,
          level: leveledUp ? m.level + 1 : m.level,
          xp: leveledUp ? nextXp - m.xpMax : nextXp,
        };
      });
      return prev.map((q) => (q.id === questId ? { ...q, claimed: true } : q));
    });
  }, []);

  const handleStartMatch = useCallback(
    (mode: MatchMode) => {
      advanceQuest(mode === 'training' ? 'q-shooting' : 'q-daily-kickoff');
      setMatchMode(mode);
      setInMatch(true);
    },
    [advanceQuest],
  );

  const handleQuickPlayFixture = useCallback(
    (homeId: string, awayId: string) => {
      const h = teams.find((t) => t.id === homeId);
      const a = teams.find((t) => t.id === awayId);
      if (h) setHomeTeam(h);
      if (a) setAwayTeam(a);
      setActiveTab('team');
      setShowMultiplayerHub(false);
    },
    [teams],
  );

  const handleOpenOnlineHub = useCallback(
    (mode: 'hub' | 'create' | 'join') => {
      mp.clearAlerts();
      setMpSubView(mode);
      setShowMultiplayerHub(true);
    },
    [mp],
  );

  const handleSendChatMessage = useCallback(
    (text: string) => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setChatMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          sender: manager.name,
          tag: manager.clubTag,
          text,
          time: `${hh}:${mm}`,
          isSelf: true,
        },
      ]);
    },
    [manager.clubTag, manager.name],
  );

  const handleShareRoomInChat = useCallback(() => {
    if (!mp.session) return;
    const url = buildRoomInviteUrl(mp.session.room.code);
    navigator.clipboard?.writeText(url).catch(() => {});
    handleSendChatMessage(
      `Ayo tanding 1 VS 1! Kode Room: ${mp.session.room.code} — Gabung di ${url}`,
    );
  }, [handleSendChatMessage, mp.session]);

  const handleInviteFriend = useCallback(
    (friend: FriendItem) => {
      if (mp.session) {
        const url = buildRoomInviteUrl(mp.session.room.code);
        navigator.clipboard?.writeText(url).catch(() => {});
        handleSendChatMessage(
          `Mengundang ${friend.name} ke room ${mp.session.room.code}. Link disalin!`,
        );
        setShowMultiplayerHub(true);
        return;
      }
      handleOpenOnlineHub('create');
    },
    [handleOpenOnlineHub, handleSendChatMessage, mp.session],
  );

  const handleNewsAction = useCallback(
    (action: NewsArticle['actionType']) => {
      if (action === 'online') handleOpenOnlineHub('create');
      else if (action === 'match') handleStartMatch('kickoff');
      else if (action === 'team') {
        setShowMultiplayerHub(false);
        setActiveTab('team');
      } else if (action === 'controller') {
        setShowControllerModal(true);
      }
    },
    [handleOpenOnlineHub, handleStartMatch],
  );

  const handleSelectNavTab = useCallback((tab: NavTab) => {
    setShowMultiplayerHub(false);
    setActiveTab(tab);
    if (tab === 'chat') setUnreadChat(0);
  }, []);

  // Fullscreen 3D Match View (Online 1v1 or Offline KickOff / Training) — zero menu UI obstruction
  if (mp.session?.room.status === 'playing') {
    const { room, role } = mp.session;
    const mergedSettings: MatchSettings = {
      ...settings,
      durationMinutes: room.settings.durationMinutes,
      timeOfDay: room.settings.timeOfDay,
      stadiumId: room.settings.stadiumId,
    };
    return (
      <div className="w-full h-full bg-[#060A15] overflow-hidden">
        <MatchView
          homeTeam={room.homeTeam}
          awayTeam={room.awayTeam}
          settings={mergedSettings}
          mode="kickoff"
          online={{
            roomCode: room.code,
            role,
            connectionStatus: mp.connectionStatus,
            opponentConnected: mp.opponentConnected,
            registerGuestInputListener: mp.registerGuestInputListener,
            registerHostSnapshotListener: mp.registerHostSnapshotListener,
            onSendGuestInput: mp.sendGuestInput,
            onSendHostSnapshot: mp.sendHostSnapshot,
            onReturnToLobby: () => void mp.returnToLobby(),
          }}
          controllers={controllers}
          registerRemoteInputListener={registerRemoteInputListener}
          onSyncControllerState={sendMatchState}
          onHapticEvent={sendHaptic}
          onUpdateSettings={handleUpdateSettings}
          onOpenControllerModal={() => setShowControllerModal(true)}
          onExitMatch={() => void mp.leaveRoom()}
        />

        {showControllerModal && (
          <ControllerConnectModal
            roomCode={roomCode}
            sessionId={sessionId}
            transportMode={transportMode}
            connectionStatus={connectionStatus}
            serverStatus={serverStatus}
            networkChangeNotice={networkChangeNotice}
            netInfo={netInfo}
            controllers={controllers}
            inMatch
            onSwitchTransportMode={switchTransportMode}
            onRefreshNetworkInfo={refreshNetworkInfo}
            onClearNetworkChangeNotice={clearNetworkChangeNotice}
            onDisconnectController={disconnectController}
            onClose={() => setShowControllerModal(false)}
          />
        )}
      </div>
    );
  }

  if (inMatch) {
    return (
      <div className="w-full h-full bg-[#060A15] overflow-hidden">
        <MatchView
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          settings={settings}
          mode={matchMode}
          controllers={controllers}
          registerRemoteInputListener={registerRemoteInputListener}
          onSyncControllerState={sendMatchState}
          onHapticEvent={sendHaptic}
          onUpdateSettings={handleUpdateSettings}
          onOpenControllerModal={() => setShowControllerModal(true)}
          onExitMatch={() => setInMatch(false)}
        />

        {showControllerModal && (
          <ControllerConnectModal
            roomCode={roomCode}
            sessionId={sessionId}
            transportMode={transportMode}
            connectionStatus={connectionStatus}
            serverStatus={serverStatus}
            networkChangeNotice={networkChangeNotice}
            netInfo={netInfo}
            controllers={controllers}
            inMatch
            onSwitchTransportMode={switchTransportMode}
            onRefreshNetworkInfo={refreshNetworkInfo}
            onClearNetworkChangeNotice={clearNetworkChangeNotice}
            onDisconnectController={disconnectController}
            onClose={() => setShowControllerModal(false)}
          />
        )}
      </div>
    );
  }

  const inLobbyOrMultiplayer = Boolean(mp.session) || showMultiplayerHub;

  return (
    <div className="relative w-full h-full bg-[#060A15] text-slate-100 flex flex-col overflow-hidden">
      {/* Subtle Futuristic Navy + Cyan Ambient Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle at 80% 10%, rgba(34, 211, 238, 0.14), transparent 45%), radial-gradient(circle at 12% 85%, rgba(37, 99, 235, 0.18), transparent 45%)',
        }}
      />

      {/* Compact 3-Zone Top Header (56px height) */}
      <header className="relative z-20 h-14 shrink-0 px-4 sm:px-8 border-b border-sky-400/15 bg-[#060A15]/90 backdrop-blur-md flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => handleSelectNavTab('matches')}
          className="font-display text-xl sm:text-2xl font-extrabold tracking-wider text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          FOOTBALL LEGENDS <span className="text-cyan-400">2026</span>
        </button>

        {/* Center Economy & Quick Links */}
        <div className="hidden md:flex items-center gap-6 text-xs font-semibold">
          <div className="flex items-center gap-1.5 text-amber-300 font-mono-tabular whitespace-nowrap">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>{manager.coins.toLocaleString('id-ID')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-cyan-300 font-mono-tabular whitespace-nowrap">
            <Gem className="w-3.5 h-3.5 text-cyan-400" />
            <span>{manager.gems.toLocaleString('id-ID')}</span>
          </div>
          <button
            type="button"
            onClick={() => handleOpenOnlineHub('hub')}
            className={`flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              inLobbyOrMultiplayer ? 'text-cyan-400' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>{mp.session ? `Room ${mp.session.room.code}` : 'Multiplayer'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowControllerModal(true)}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white whitespace-nowrap cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            <span>HP ({controllers.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowControllerModal(true)}
            className="md:hidden p-2 rounded-xl bg-[#0D1528] border border-sky-400/25 text-cyan-400 cursor-pointer"
            title="Controller HP"
          >
            <Smartphone className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              mp.session ? setShowMultiplayerHub(true) : handleStartMatch('kickoff')
            }
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-[#060A15]" />
            <span>{mp.session ? `Lobby ${mp.session.room.code}` : 'Kick Off'}</span>
          </button>
        </div>
      </header>

      {/* Scrollable Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-8 pt-6 pb-24">
        {inLobbyOrMultiplayer ? (
          <MultiplayerHubView
            key={mp.session ? mp.session.room.roomId : mpSubView}
            manager={manager}
            friends={friends}
            teams={teams}
            homeTeam={homeTeam}
            awayTeam={awayTeam}
            settings={settings}
            controllers={controllers}
            initialSubView={mpSubView}
            initialJoinCode={initialJoinCode}
            session={mp.session}
            connectionStatus={mp.connectionStatus}
            opponentConnected={mp.opponentConnected}
            loading={mp.loading}
            error={mp.error}
            onCreateRoom={async (playerName, avatar) => {
              advanceQuest('q-online-1v1');
              await mp.createRoom({
                playerName,
                avatar,
                homeTeam,
                awayTeam,
                settings: {
                  durationMinutes: settings.durationMinutes,
                  timeOfDay: settings.timeOfDay,
                  stadiumId: settings.stadiumId,
                  difficulty: settings.difficulty,
                },
              });
            }}
            onJoinRoom={async (code, playerName, avatar) => {
              advanceQuest('q-online-1v1');
              await mp.joinRoom({ code, playerName, avatar });
            }}
            onToggleReady={(ready) => void mp.toggleReady(ready)}
            onSelectTeam={(team, side) => void mp.selectTeam(team, side)}
            onUpdateSettings={(next) => void mp.updateSettings(next)}
            onKickPlayer={(targetId) => void mp.kickPlayer(targetId)}
            onStartMatch={() => void mp.startMatch()}
            onLeaveRoom={() => {
              setShowMultiplayerHub(false);
              void mp.leaveRoom();
            }}
            onOpenControllerModal={() => setShowControllerModal(true)}
            onBackToHome={() => {
              mp.clearAlerts();
              setShowMultiplayerHub(false);
            }}
            onClearError={mp.clearAlerts}
          />
        ) : (
          <>
            {activeTab === 'matches' && (
              <HomeDashboardView
                manager={manager}
                quests={quests}
                friends={friends}
                teams={teams}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                settings={settings}
                onlineNotice={mp.notice}
                onDismissOnlineNotice={mp.clearAlerts}
                onClaimQuest={handleClaimQuest}
                onStartMatch={handleStartMatch}
                onQuickPlayFixture={handleQuickPlayFixture}
                onOpenOnlineHub={handleOpenOnlineHub}
                onInviteFriend={handleInviteFriend}
                onOpenMatchCenter={() => setActiveTab('team')}
                onOpenProfile={() => setActiveTab('profile')}
              />
            )}

            {activeTab === 'profile' && (
              <PlayerProfileView
                manager={manager}
                homeTeam={homeTeam}
                selectedPlayerIndex={selectedPlayerIndex}
                onSelectPlayerIndex={setSelectedPlayerIndex}
                onUpdateManagerName={(name) =>
                  setManager((m) => ({ ...m, name }))
                }
                onStartMatch={handleStartMatch}
                onOpenTeamCenter={() => setActiveTab('team')}
              />
            )}

            {activeTab === 'team' && (
              <MatchCenterView
                teams={teams}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                settings={settings}
                onSelectHomeTeam={setHomeTeam}
                onSelectAwayTeam={setAwayTeam}
                onAddTeam={(team) => setTeams((prev) => [...prev, team])}
                onUpdateSettings={handleUpdateSettings}
                onStartMatch={handleStartMatch}
                onInspectPlayer={(idx) => {
                  setSelectedPlayerIndex(idx);
                  setActiveTab('profile');
                }}
              />
            )}

            {activeTab === 'news' && <NewsView onArticleAction={handleNewsAction} />}

            {activeTab === 'chat' && (
              <ChatView
                manager={manager}
                messages={chatMessages}
                activeRoom={mp.session?.room ?? null}
                onSendMessage={handleSendChatMessage}
                onShareRoomCode={handleShareRoomInChat}
                onOpenMultiplayer={() => handleOpenOnlineHub('hub')}
              />
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Navigation Bar (Profile, Team, Matches, News, Chat) */}
      <BottomNavBar
        activeTab={activeTab}
        unreadChatCount={unreadChat}
        onSelectTab={handleSelectNavTab}
      />

      {showControllerModal && (
        <ControllerConnectModal
          roomCode={roomCode}
          sessionId={sessionId}
          transportMode={transportMode}
          connectionStatus={connectionStatus}
          serverStatus={serverStatus}
          networkChangeNotice={networkChangeNotice}
          netInfo={netInfo}
          controllers={controllers}
          inMatch={false}
          onStartMatch={() => handleStartMatch('kickoff')}
          onSwitchTransportMode={switchTransportMode}
          onRefreshNetworkInfo={refreshNetworkInfo}
          onClearNetworkChangeNotice={clearNetworkChangeNotice}
          onDisconnectController={disconnectController}
          onClose={() => setShowControllerModal(false)}
        />
      )}
    </div>
  );
}
