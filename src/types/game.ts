export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'FWD';
export type HairStyle = 'short' | 'fade' | 'afro' | 'spiky' | 'bald';
export type KitPattern = 'solid' | 'stripes' | 'sash' | 'hoops' | 'halves';

export interface PlayerProfile {
  id: string;
  name: string;
  number: number;
  positionLabel: string;
  role: PlayerRole;
  /** Normalized formation anchor: x in [-1, 1] (left to right wing), z in [0, 1] (own goal to opponent goal) */
  anchorX: number;
  anchorZ: number;
  skinTone: string;
  hairColor: string;
  hairStyle: HairStyle;
  bootColor: string;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
}

export interface KitConfig {
  primary: string;
  secondary: string;
  shorts: string;
  socks: string;
  pattern: KitPattern;
  gkPrimary: string;
  gkSecondary: string;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  city: string;
  overall: number;
  attack: number;
  midfield: number;
  defense: number;
  crestColors: [string, string, string];
  crestShape: 'shield' | 'circle' | 'diamond' | 'hexagon';
  homeKit: KitConfig;
  awayKit: KitConfig;
  players: PlayerProfile[];
}

export interface StadiumConfig {
  id: string;
  name: string;
  city: string;
  capacity: string;
  turfPrimary: string;
  turfSecondary: string;
  structureColor: string;
  accentColor: string;
  adBoardColor: string;
}

export type TimeOfDay = 'day' | 'night';
export type DifficultyLevel = 'amateur' | 'regular' | 'professional' | 'legend';
export type MatchMode = 'kickoff' | 'training';

export type CameraMode =
  | 'pes_broadcast'
  | 'wide'
  | 'stadium'
  | 'dynamic'
  | 'player';

export interface CameraSettings {
  mode: CameraMode;
  zoom: number;         // 0..10 (default 5)
  height: number;       // 0..10 (default 5)
  angle: number;        // 0..10 (default 5)
  speed: number;        // 1..10 (default 6)
  followBall: boolean;  // default true
  followPlayer: boolean;// default false
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  mode: 'wide',
  zoom: 5,
  height: 5,
  angle: 5,
  speed: 6,
  followBall: true,
  followPlayer: false,
};

export interface MatchSettings {
  durationMinutes: 3 | 5 | 8 | 10;
  timeOfDay: TimeOfDay;
  difficulty: DifficultyLevel;
  stadiumId: string;
  camera: CameraSettings;
  soundEnabled: boolean;
}

export type MatchPhase =
  | 'pre_kickoff'
  | 'playing'
  | 'goal_celebration'
  | 'set_piece_prep'
  | 'halftime'
  | 'fulltime';

export type SetPieceType =
  | 'kickoff'
  | 'corner_kick'
  | 'goal_kick'
  | 'free_kick'
  | 'penalty'
  | 'throw_in';

export interface MatchStats {
  homePossession: number;
  awayPossession: number;
  homeShots: number;
  awayShots: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homePasses: number;
  awayPasses: number;
  homeTackles: number;
  awayTackles: number;
  homeCorners: number;
  awayCorners: number;
  homeFouls: number;
  awayFouls: number;
}

export interface MatchHudState {
  phase: MatchPhase;
  half: 1 | 2;
  matchClockSeconds: number; // 0 -> 2700 (45:00) -> 5400 (90:00)
  homeScore: number;
  awayScore: number;
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerStamina: number;
  activePlayerRole: PlayerRole;
  awayActivePlayerName?: string;
  awayActivePlayerNumber?: number;
  awayActivePlayerRole?: PlayerRole;
  shotPower: number; // 0..1
  bannerText: string | null;
  bannerSubtext: string | null;
  setPiece: SetPieceType | null;
  setPieceTeam: 'home' | 'away' | null;
  lastScorer: { name: string; minute: number; team: 'home' | 'away' } | null;
  stats: MatchStats;
  radarPlayers: { x: number; z: number; team: 'home' | 'away'; isControlled: boolean }[];
  radarBall: { x: number; z: number };
}

export interface ControllerInputState {
  analog: { x: number; y: number };
  buttons: {
    pass: boolean;
    shoot: boolean;
    tackle: boolean;
    through: boolean;
    sprint: boolean;
    switchPlayer: boolean;
    pause: boolean;
  };
}

export type ControllerSlot = 1 | 2;

export interface ConnectedControllerInfo {
  id: string;
  deviceName: string;
  slot: ControllerSlot;
}
