import { useCallback, useMemo, useRef, useState } from 'react';
import { ControllerConnectModal } from './components/ControllerConnectModal';
import { MainMenu } from './components/MainMenu';
import { MatchView } from './components/MatchView';
import { MobileController } from './components/MobileController';
import { STADIUMS } from './data/stadiums';
import { INITIAL_TEAMS } from './data/teams';
import { useHostSocket } from './hooks/useHostSocket';
import { loadCameraSettings, saveCameraSettings } from './services/cameraStorage';
import { TransportMode } from './services/networkConfig';
import { ControllerInputState, MatchMode, MatchSettings, Team } from './types/game';

export default function App() {
  const controllerRoute = useMemo(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code') ?? '';
    const session = params.get('session') ?? '';
    const rawMode = params.get('mode');
    const mode: TransportMode | undefined =
      rawMode === 'cloud-wss' || rawMode === 'ws' ? rawMode : undefined;

    return {
      isController: path.startsWith('/controller'),
      code,
      session,
      mode,
    };
  }, []);

  if (controllerRoute.isController) {
    return (
      <MobileController
        initialCode={controllerRoute.code}
        initialSession={controllerRoute.session}
        initialMode={controllerRoute.mode}
      />
    );
  }

  return <DesktopGameApp />;
}

function DesktopGameApp() {
  const [teams, setTeams] = useState<Team[]>(INITIAL_TEAMS);
  const [homeTeam, setHomeTeam] = useState<Team>(INITIAL_TEAMS[0]);
  const [awayTeam, setAwayTeam] = useState<Team>(INITIAL_TEAMS[1]);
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

  const [inMatch, setInMatch] = useState(false);
  const [matchMode, setMatchMode] = useState<MatchMode>('kickoff');
  const [showControllerModal, setShowControllerModal] = useState(false);

  const remoteListenerRef = useRef<((input: ControllerInputState) => void) | null>(null);

  const handleRemoteInput = useCallback((input: ControllerInputState) => {
    remoteListenerRef.current?.(input);
  }, []);

  const {
    roomCode,
    sessionId,
    transportMode,
    connectionStatus,
    controllers,
    netInfo,
    sendMatchState,
    sendHaptic,
  } = useHostSocket(handleRemoteInput);

  const registerRemoteInputListener = useCallback(
    (cb: ((input: ControllerInputState) => void) | null) => {
      remoteListenerRef.current = cb;
    },
    [],
  );

  const handleStartMatch = (mode: MatchMode) => {
    setMatchMode(mode);
    setInMatch(true);
  };

  return (
    <div className="w-full h-full bg-[#080B12] overflow-hidden">
      {inMatch ? (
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
      ) : (
        <MainMenu
          teams={teams}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          settings={settings}
          roomCode={roomCode}
          connectionStatus={connectionStatus}
          controllers={controllers}
          onSelectHomeTeam={setHomeTeam}
          onSelectAwayTeam={setAwayTeam}
          onAddTeam={(team) => setTeams((prev) => [...prev, team])}
          onUpdateSettings={handleUpdateSettings}
          onStartMatch={handleStartMatch}
          onOpenControllerModal={() => setShowControllerModal(true)}
        />
      )}

      {showControllerModal && (
        <ControllerConnectModal
          roomCode={roomCode}
          sessionId={sessionId}
          transportMode={transportMode}
          connectionStatus={connectionStatus}
          netInfo={netInfo}
          controllers={controllers}
          onClose={() => setShowControllerModal(false)}
        />
      )}
    </div>
  );
}
