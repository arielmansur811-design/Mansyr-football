import {
  ControllerInputState,
  DifficultyLevel,
  MatchPhase,
  MatchStats,
  SetPieceType,
  Team,
} from './game';

export type PlayerAvatarId =
  | 'striker'
  | 'playmaker'
  | 'captain'
  | 'wing'
  | 'keeper'
  | 'legend';

export type OnlineRole = 'host' | 'guest';

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: PlayerAvatarId;
  role: OnlineRole;
  teamSide: 'home' | 'away';
  connected: boolean;
  ready: boolean;
  teamId: string;
}

export interface OnlineMatchSettings {
  durationMinutes: 3 | 5 | 8 | 10;
  timeOfDay: 'day' | 'night';
  difficulty: DifficultyLevel;
  stadiumId: string;
}

export interface OnlineRoomState {
  roomId: string;
  code: string;
  mode: '1v1';
  maxPlayers: 2;
  isPrivate: boolean;
  status: RoomStatus;
  hostId: string;
  players: RoomPlayer[];
  homeTeam: Team;
  awayTeam: Team;
  settings: OnlineMatchSettings;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export type InputEdgeAction =
  | 'pass'
  | 'through'
  | 'shoot_start'
  | 'shoot_release'
  | 'tackle'
  | 'switchPlayer';

export interface OnlineInputPacket {
  seq: number;
  ts: number;
  analog: { x: number; y: number };
  buttons: ControllerInputState['buttons'];
  actions: InputEdgeAction[];
}

/**
 * Compact player tuple:
 * [x, z, vx, vz, facing, stamina, flags]
 * flags bitmask: 1=kick, 2=tackle, 4=dive, 8=stun, 16=celebrate
 */
export type CompactPlayerTuple = [number, number, number, number, number, number, number];

/**
 * Compact ball tuple:
 * [x, y, z, vx, vy, vz, ownerIndex] (-1 if free)
 */
export type CompactBallTuple = [number, number, number, number, number, number, number];

export interface OnlineMatchSnapshot {
  seq: number;
  ts: number;
  phase: MatchPhase;
  half: 1 | 2;
  clock: number;
  homeScore: number;
  awayScore: number;
  bannerText: string | null;
  bannerSubtext: string | null;
  setPiece: SetPieceType | null;
  setPieceTeam: 'home' | 'away' | null;
  shotPowerHome: number;
  shotPowerAway: number;
  crowdExcitement: number;
  paused: boolean;
  homeCtrlIdx: number;
  awayCtrlIdx: number;
  ball: CompactBallTuple;
  players: CompactPlayerTuple[];
  stats?: MatchStats;
  lastScorer?: { name: string; minute: number; team: 'home' | 'away' } | null;
}

export interface CreateRoomResponse {
  room: OnlineRoomState;
  playerId: string;
  memberToken: string;
}

export interface JoinRoomResponse {
  room: OnlineRoomState;
  playerId: string;
  memberToken: string;
}
