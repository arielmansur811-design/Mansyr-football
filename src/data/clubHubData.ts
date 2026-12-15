import { PlayerProfile, Team } from '../types/game';

export type NavTab = 'profile' | 'team' | 'matches' | 'news' | 'chat';
export type HomeModalTab = 'contest' | 'quests' | 'friends' | 'ranking' | null;
export type MatchFixtureStatus = 'LIVE' | 'ENDED' | 'UPCOMING';

export interface ManagerProfileState {
  name: string;
  clubTag: string;
  country: string;
  level: number;
  xp: number;
  xpMax: number;
  coins: number;
  gems: number;
  division: string;
  wins: number;
  draws: number;
  losses: number;
}

export interface MatchFixtureItem {
  id: string;
  competition: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  status: MatchFixtureStatus;
  minuteOrTime: string;
  stadiumName: string;
}

export interface QuestItem {
  id: string;
  title: string;
  description: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export interface FriendItem {
  id: string;
  name: string;
  club: string;
  division: string;
  overall: number;
  status: 'ONLINE' | 'IN_MATCH' | 'OFFLINE';
}

export interface RankingEntry {
  rank: number;
  managerName: string;
  clubName: string;
  points: number;
  wins: number;
  ovr: number;
  isUser?: boolean;
}

export interface NewsArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  dateLabel: string;
  highlightMetric: string;
  actionLabel: string;
  actionType: 'online' | 'match' | 'team' | 'controller';
}

export interface ChatMessageItem {
  id: string;
  sender: string;
  tag: string;
  text: string;
  time: string;
  isSelf: boolean;
  isSystem?: boolean;
}

const STORAGE_KEY = 'fl26_manager_hub_v1';

export const DEFAULT_MANAGER_PROFILE: ManagerProfileState = {
  name: 'Ariel Mansur',
  clubTag: 'IDN',
  country: 'Indonesia',
  level: 24,
  xp: 740,
  xpMax: 1000,
  coins: 48500,
  gems: 1250,
  division: 'Elite Division II',
  wins: 38,
  draws: 9,
  losses: 7,
};

export const INITIAL_QUESTS: QuestItem[] = [
  {
    id: 'q-daily-kickoff',
    title: 'Matchday Kick Off',
    description: 'Mainkan 1 pertandingan 11 vs 11 di mode Kick Off atau Online.',
    progress: 1,
    target: 1,
    rewardCoins: 2500,
    rewardXp: 180,
    claimed: false,
  },
  {
    id: 'q-online-1v1',
    title: 'Online Challenger',
    description: 'Buat atau gabung room Online 1 VS 1 menggunakan kode 6 karakter.',
    progress: 0,
    target: 1,
    rewardCoins: 5000,
    rewardXp: 350,
    claimed: false,
  },
  {
    id: 'q-controller',
    title: 'Dual-Screen Pro',
    description: 'Hubungkan smartphone Android/iPhone sebagai controller PS-style.',
    progress: 1,
    target: 1,
    rewardCoins: 1800,
    rewardXp: 120,
    claimed: false,
  },
  {
    id: 'q-shooting',
    title: 'Clinical Finisher',
    description: 'Latih akurasi tendangan bebas dan penalti di mode Training.',
    progress: 0,
    target: 1,
    rewardCoins: 1500,
    rewardXp: 100,
    claimed: false,
  },
];

export const INITIAL_FIXTURES: MatchFixtureItem[] = [
  {
    id: 'fx-1',
    competition: 'Champions Cup · Quarter Final',
    homeTeamId: 'garuda-united',
    awayTeamId: 'nova-madrid',
    homeScore: 2,
    awayScore: 1,
    status: 'LIVE',
    minuteOrTime: "67'",
    stadiumName: 'Nusantara Arena',
  },
  {
    id: 'fx-2',
    competition: 'Legends Super League',
    homeTeamId: 'london-royals',
    awayTeamId: 'bavaria-athletic',
    homeScore: null,
    awayScore: null,
    status: 'UPCOMING',
    minuteOrTime: '20:45 WIB',
    stadiumName: 'Royal Crown Park',
  },
  {
    id: 'fx-3',
    competition: 'World Club Series',
    homeTeamId: 'milano-stella',
    awayTeamId: 'paris-lumiere',
    homeScore: 1,
    awayScore: 3,
    status: 'ENDED',
    minuteOrTime: 'FT',
    stadiumName: 'San Aurelio',
  },
  {
    id: 'fx-4',
    competition: 'Asia-Pacific Derby',
    homeTeamId: 'kyoto-samurai',
    awayTeamId: 'rio-samba',
    homeScore: null,
    awayScore: null,
    status: 'UPCOMING',
    minuteOrTime: '22:15 WIB',
    stadiumName: 'Sakura Dome',
  },
];

export const INITIAL_FRIENDS: FriendItem[] = [
  {
    id: 'fr-1',
    name: 'Raka Pratama',
    club: 'Garuda United',
    division: 'Elite Div I',
    overall: 89,
    status: 'ONLINE',
  },
  {
    id: 'fr-2',
    name: 'Kenji Sato',
    club: 'Kyoto Samurai',
    division: 'Pro Div I',
    overall: 86,
    status: 'ONLINE',
  },
  {
    id: 'fr-3',
    name: 'Lucas Silva',
    club: 'Rio Samba FC',
    division: 'Legend Tier',
    overall: 92,
    status: 'IN_MATCH',
  },
  {
    id: 'fr-4',
    name: 'Mateo Cruz',
    club: 'Nova Madrid',
    division: 'Elite Div II',
    overall: 88,
    status: 'OFFLINE',
  },
];

export const SEASON_RANKINGS: RankingEntry[] = [
  { rank: 1, managerName: 'Lucas Silva', clubName: 'Rio Samba FC', points: 2480, wins: 61, ovr: 92 },
  { rank: 2, managerName: 'Raka Pratama', clubName: 'Garuda United', points: 2310, wins: 54, ovr: 89 },
  { rank: 3, managerName: 'Kenji Sato', clubName: 'Kyoto Samurai', points: 2195, wins: 49, ovr: 86 },
  { rank: 4, managerName: 'Ariel Mansur', clubName: 'Garuda United', points: 2040, wins: 38, ovr: 85, isUser: true },
  { rank: 5, managerName: 'Mateo Cruz', clubName: 'Nova Madrid', points: 1920, wins: 35, ovr: 88 },
];

export const SEASON_NEWS: NewsArticle[] = [
  {
    id: 'news-1',
    category: 'Tournament',
    title: 'Champions Cup 2026: Babak Knockout 1 VS 1 Resmi Dimulai',
    summary:
      'Tantang pemain lain melalui Room Code 6 karakter. Pemenang divisi berhak meraih trofi emas eksklusif dan 25.000 koin musim.',
    dateLabel: 'Hari Ini',
    highlightMetric: '25.000 Coins Prize',
    actionLabel: 'Buat Room 1v1',
    actionType: 'online',
  },
  {
    id: 'news-2',
    category: 'Broadcast Camera',
    title: '5 Sudut Kamera PES Broadcast & Pengaturan Real-Time',
    summary:
      'Gunakan kamera PES Broadcast, Wide, Stadium, Dynamic, atau Player Camera dengan slider Zoom, Height, Angle, dan Speed langsung saat laga berjalan.',
    dateLabel: 'Update 2026.2',
    highlightMetric: '5 Pro Angles',
    actionLabel: 'Mainkan Kick Off',
    actionType: 'match',
  },
  {
    id: 'news-3',
    category: 'Tactical Squad',
    title: 'Kustomisasi Klub & Formasi 4-3-3 di Match Center',
    summary:
      'Pantau rating keseluruhan pemain, bentuk klub kustom lengkap dengan pola seragam, dan bandingkan kekuatan lini serang sebelum kick off.',
    dateLabel: 'Panduan Taktik',
    highlightMetric: '11v11 Full Squad',
    actionLabel: 'Buka Match Center',
    actionType: 'team',
  },
  {
    id: 'news-4',
    category: 'Controller',
    title: 'Hubungkan HP Android & iPhone via QR Code Tanpa Instalasi',
    summary:
      'Ubah smartphone menjadi stik PlayStation horizontal lengkap dengan analog virtual, operan, tendangan, tackle, dan sprint melalui WSS/HTTPS.',
    dateLabel: 'Fitur Remote',
    highlightMetric: 'Zero Install',
    actionLabel: 'Pairing Controller HP',
    actionType: 'controller',
  },
];

export const INITIAL_CHAT_MESSAGES: ChatMessageItem[] = [
  {
    id: 'c-1',
    sender: 'Raka Pratama',
    tag: 'ELITE I',
    text: 'Ada yang mau sparring 1 VS 1 sekarang? Pakai formasi 4-3-3 seru nih.',
    time: '19:40',
    isSelf: false,
  },
  {
    id: 'c-2',
    sender: 'Kenji Sato',
    tag: 'PRO I',
    text: 'Gas buat room aja, kirim kode 6 hurufnya ke sini biar langsung join.',
    time: '19:42',
    isSelf: false,
  },
  {
    id: 'c-3',
    sender: 'Matchday System',
    tag: 'INFO',
    text: 'Gunakan tombol Invite Friend atau Create Room untuk bermain real-time lintas perangkat.',
    time: '19:43',
    isSelf: false,
    isSystem: true,
  },
];

export function loadSavedHubState(): {
  profile: ManagerProfileState;
  quests: QuestItem[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { profile: DEFAULT_MANAGER_PROFILE, quests: INITIAL_QUESTS };
    const parsed = JSON.parse(raw) as Partial<{
      profile: ManagerProfileState;
      quests: QuestItem[];
    }>;
    return {
      profile: { ...DEFAULT_MANAGER_PROFILE, ...(parsed.profile ?? {}) },
      quests: Array.isArray(parsed.quests) && parsed.quests.length > 0 ? parsed.quests : INITIAL_QUESTS,
    };
  } catch {
    return { profile: DEFAULT_MANAGER_PROFILE, quests: INITIAL_QUESTS };
  }
}

export function saveHubState(profile: ManagerProfileState, quests: QuestItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile, quests }));
  } catch {
    // ignore storage quota errors
  }
}

export function getPlayerOverall(p: PlayerProfile, team?: Team): number {
  const weighted =
    p.role === 'GK'
      ? p.defending * 0.45 + p.passing * 0.25 + p.pace * 0.15 + p.dribbling * 0.15
      : p.role === 'DEF'
        ? p.defending * 0.42 + p.pace * 0.24 + p.passing * 0.2 + p.dribbling * 0.14
        : p.role === 'MID'
          ? p.passing * 0.34 + p.dribbling * 0.3 + p.pace * 0.18 + p.shooting * 0.18
          : p.shooting * 0.36 + p.pace * 0.28 + p.dribbling * 0.26 + p.passing * 0.1;

  const teamBoost = team ? (team.overall - 85) * 0.15 : 0;
  return Math.max(72, Math.min(97, Math.round(weighted + teamBoost)));
}

export function getCountryForCity(city: string): string {
  const map: Record<string, string> = {
    Jakarta: 'Indonesia',
    Madrid: 'Spanyol',
    London: 'Inggris',
    Munich: 'Jerman',
    Milan: 'Italia',
    Paris: 'Prancis',
    Kyoto: 'Jepang',
    'Rio de Janeiro': 'Brasil',
  };
  return map[city] ?? 'Indonesia';
}
