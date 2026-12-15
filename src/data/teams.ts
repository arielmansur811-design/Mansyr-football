import { HairStyle, KitConfig, PlayerProfile, PlayerRole, Team } from '../types/game';

interface RawSlot {
  label: string;
  role: PlayerRole;
  ax: number;
  az: number;
  num: number;
}

const FORMATION_433: RawSlot[] = [
  { label: 'GK', role: 'GK', ax: 0, az: 0.04, num: 1 },
  { label: 'LB', role: 'DEF', ax: -0.72, az: 0.25, num: 3 },
  { label: 'LCB', role: 'DEF', ax: -0.26, az: 0.21, num: 4 },
  { label: 'RCB', role: 'DEF', ax: 0.26, az: 0.21, num: 5 },
  { label: 'RB', role: 'DEF', ax: 0.72, az: 0.25, num: 2 },
  { label: 'CDM', role: 'MID', ax: 0, az: 0.40, num: 6 },
  { label: 'LCM', role: 'MID', ax: -0.44, az: 0.52, num: 8 },
  { label: 'CAM', role: 'MID', ax: 0.42, az: 0.56, num: 10 },
  { label: 'LW', role: 'FWD', ax: -0.66, az: 0.76, num: 11 },
  { label: 'ST', role: 'FWD', ax: 0, az: 0.84, num: 9 },
  { label: 'RW', role: 'FWD', ax: 0.66, az: 0.76, num: 7 },
];

const SKIN_TONES = ['#F2C9AC', '#E0AC69', '#C68642', '#8D5524', '#F5D5B8'];
const HAIR_COLORS = ['#18181B', '#2E1E14', '#4A321F', '#A16207', '#09090B'];
const HAIR_STYLES: HairStyle[] = ['fade', 'short', 'spiky', 'afro', 'bald'];
const BOOT_COLORS = ['#FACC15', '#38BDF8', '#EF4444', '#FFFFFF', '#22C55E'];

function buildSquad(
  teamId: string,
  names: string[],
  baseRating: number,
  seedOffset: number,
): PlayerProfile[] {
  return FORMATION_433.map((slot, idx) => {
    const h = idx + seedOffset;
    const isStar = slot.num === 9 || slot.num === 10 || slot.num === 7;
    const bonus = isStar ? 5 : 0;
    return {
      id: `${teamId}_p${idx}`,
      name: names[idx] ?? `Player ${slot.num}`,
      number: slot.num,
      positionLabel: slot.label,
      role: slot.role,
      anchorX: slot.ax,
      anchorZ: slot.az,
      skinTone: SKIN_TONES[h % SKIN_TONES.length],
      hairColor: HAIR_COLORS[(h * 3) % HAIR_COLORS.length],
      hairStyle: HAIR_STYLES[(h * 7) % HAIR_STYLES.length],
      bootColor: BOOT_COLORS[(h * 5) % BOOT_COLORS.length],
      pace: Math.min(97, baseRating + bonus + ((h * 3) % 7) - 3),
      shooting: Math.min(97, baseRating + bonus + (slot.role === 'FWD' ? 6 : -6)),
      passing: Math.min(97, baseRating + bonus + (slot.role === 'MID' ? 6 : 0)),
      dribbling: Math.min(97, baseRating + bonus + (slot.role !== 'DEF' ? 4 : -4)),
      defending: Math.min(97, baseRating + (slot.role === 'DEF' || slot.role === 'GK' ? 7 : -14)),
    };
  });
}

export const INITIAL_TEAMS: Team[] = [
  {
    id: 'garuda-united',
    name: 'Garuda United',
    shortName: 'GAR',
    city: 'Jakarta',
    overall: 85,
    attack: 87,
    midfield: 85,
    defense: 83,
    crestColors: ['#DC2626', '#FFFFFF', '#F59E0B'],
    crestShape: 'shield',
    homeKit: {
      primary: '#C81E1E',
      secondary: '#FFFFFF',
      shorts: '#FFFFFF',
      socks: '#C81E1E',
      pattern: 'sash',
      gkPrimary: '#10B981',
      gkSecondary: '#064E3B',
    },
    awayKit: {
      primary: '#F8FAFC',
      secondary: '#C81E1E',
      shorts: '#0F172A',
      socks: '#F8FAFC',
      pattern: 'solid',
      gkPrimary: '#F59E0B',
      gkSecondary: '#78350F',
    },
    players: buildSquad(
      'garuda',
      ['Maarten', 'Arhan', 'Idzes', 'Ridho', 'Asnawi', 'Thom', 'Ivar', 'Marselino', 'Witan', 'Ragnar', 'Rafael'],
      84,
      1,
    ),
  },
  {
    id: 'nova-madrid',
    name: 'Nova Madrid',
    shortName: 'NMA',
    city: 'Madrid',
    overall: 91,
    attack: 93,
    midfield: 91,
    defense: 88,
    crestColors: ['#FFFFFF', '#1D4ED8', '#FACC15'],
    crestShape: 'circle',
    homeKit: {
      primary: '#F8FAFC',
      secondary: '#1D4ED8',
      shorts: '#F8FAFC',
      socks: '#F8FAFC',
      pattern: 'solid',
      gkPrimary: '#F97316',
      gkSecondary: '#1E293B',
    },
    awayKit: {
      primary: '#1E293B',
      secondary: '#FACC15',
      shorts: '#0F172A',
      socks: '#1E293B',
      pattern: 'sash',
      gkPrimary: '#06B6D4',
      gkSecondary: '#0F172A',
    },
    players: buildSquad(
      'madrid',
      ['Courto', 'Mendy', 'Rudi', 'Mili', 'Carva', 'Tchou', 'Valver', 'Bellin', 'Vini', 'Mbap', 'Rodry'],
      90,
      3,
    ),
  },
  {
    id: 'london-royals',
    name: 'London Royals',
    shortName: 'LON',
    city: 'London',
    overall: 88,
    attack: 88,
    midfield: 89,
    defense: 87,
    crestColors: ['#1D4ED8', '#FFFFFF', '#E11D48'],
    crestShape: 'shield',
    homeKit: {
      primary: '#1D4ED8',
      secondary: '#FFFFFF',
      shorts: '#1D4ED8',
      socks: '#FFFFFF',
      pattern: 'halves',
      gkPrimary: '#FACC15',
      gkSecondary: '#1E293B',
    },
    awayKit: {
      primary: '#0F172A',
      secondary: '#38BDF8',
      shorts: '#0F172A',
      socks: '#38BDF8',
      pattern: 'stripes',
      gkPrimary: '#EC4899',
      gkSecondary: '#831843',
    },
    players: buildSquad(
      'london',
      ['Raya', 'Timber', 'Gabi', 'Saliba', 'White', 'Rice', 'Merino', 'Odega', 'Marti', 'Havertz', 'Saka'],
      87,
      5,
    ),
  },
  {
    id: 'bavaria-athletic',
    name: 'Bavaria Athletic',
    shortName: 'BAV',
    city: 'Munich',
    overall: 89,
    attack: 91,
    midfield: 89,
    defense: 87,
    crestColors: ['#B91C1C', '#1D4ED8', '#FFFFFF'],
    crestShape: 'diamond',
    homeKit: {
      primary: '#B91C1C',
      secondary: '#1E293B',
      shorts: '#B91C1C',
      socks: '#B91C1C',
      pattern: 'stripes',
      gkPrimary: '#22C55E',
      gkSecondary: '#0F172A',
    },
    awayKit: {
      primary: '#F1F5F9',
      secondary: '#0F766E',
      shorts: '#0F172A',
      socks: '#F1F5F9',
      pattern: 'hoops',
      gkPrimary: '#6366F1',
      gkSecondary: '#1E1B4B',
    },
    players: buildSquad(
      'bavaria',
      ['Neuer', 'Davies', 'Minjae', 'Upa', 'Kimmich', 'Palha', 'Goretz', 'Musiala', 'Coman', 'Kane', 'Olise'],
      88,
      7,
    ),
  },
  {
    id: 'milano-stella',
    name: 'Milano Stella',
    shortName: 'MIL',
    city: 'Milan',
    overall: 87,
    attack: 88,
    midfield: 87,
    defense: 88,
    crestColors: ['#0284C7', '#0F172A', '#FACC15'],
    crestShape: 'hexagon',
    homeKit: {
      primary: '#0284C7',
      secondary: '#0F172A',
      shorts: '#0F172A',
      socks: '#0F172A',
      pattern: 'stripes',
      gkPrimary: '#F59E0B',
      gkSecondary: '#0F172A',
    },
    awayKit: {
      primary: '#FFFFFF',
      secondary: '#0284C7',
      shorts: '#FFFFFF',
      socks: '#FFFFFF',
      pattern: 'sash',
      gkPrimary: '#10B981',
      gkSecondary: '#064E3B',
    },
    players: buildSquad(
      'milano',
      ['Sommer', 'Dimar', 'Basto', 'Acerbi', 'Dumfr', 'Calha', 'Barel', 'Mkhit', 'Thuram', 'Lautaro', 'Fratt'],
      87,
      9,
    ),
  },
  {
    id: 'paris-lumiere',
    name: 'Paris Lumiere',
    shortName: 'PAR',
    city: 'Paris',
    overall: 88,
    attack: 90,
    midfield: 87,
    defense: 86,
    crestColors: ['#1E3A8A', '#DC2626', '#FFFFFF'],
    crestShape: 'circle',
    homeKit: {
      primary: '#172554',
      secondary: '#DC2626',
      shorts: '#172554',
      socks: '#172554',
      pattern: 'sash',
      gkPrimary: '#14B8A6',
      gkSecondary: '#0F172A',
    },
    awayKit: {
      primary: '#FFFFFF',
      secondary: '#172554',
      shorts: '#FFFFFF',
      socks: '#FFFFFF',
      pattern: 'hoops',
      gkPrimary: '#F43F5E',
      gkSecondary: '#4C0519',
    },
    players: buildSquad(
      'paris',
      ['Donna', 'Nuno', 'Pacho', 'Marqui', 'Hakimi', 'Vitinha', 'Neves', 'Ruiz', 'Barco', 'Ramos', 'Dembe'],
      87,
      11,
    ),
  },
  {
    id: 'kyoto-samurai',
    name: 'Kyoto Samurai',
    shortName: 'KYO',
    city: 'Kyoto',
    overall: 84,
    attack: 85,
    midfield: 86,
    defense: 82,
    crestColors: ['#1E40AF', '#FACC15', '#FFFFFF'],
    crestShape: 'hexagon',
    homeKit: {
      primary: '#1E40AF',
      secondary: '#38BDF8',
      shorts: '#0F172A',
      socks: '#1E40AF',
      pattern: 'halves',
      gkPrimary: '#EC4899',
      gkSecondary: '#1E293B',
    },
    awayKit: {
      primary: '#F8FAFC',
      secondary: '#1E40AF',
      shorts: '#1E40AF',
      socks: '#F8FAFC',
      pattern: 'solid',
      gkPrimary: '#84CC16',
      gkSecondary: '#1A2E05',
    },
    players: buildSquad(
      'kyoto',
      ['Suzuki', 'Ito', 'Itakura', 'Tomi', 'Suga', 'Endo', 'Morita', 'Kubo', 'Mitoma', 'Ueda', 'Doan'],
      84,
      13,
    ),
  },
  {
    id: 'rio-samba',
    name: 'Rio Samba FC',
    shortName: 'RIO',
    city: 'Rio de Janeiro',
    overall: 86,
    attack: 89,
    midfield: 86,
    defense: 83,
    crestColors: ['#EAB308', '#16A34A', '#1E3A8A'],
    crestShape: 'diamond',
    homeKit: {
      primary: '#EAB308',
      secondary: '#16A34A',
      shorts: '#1D4ED8',
      socks: '#FFFFFF',
      pattern: 'solid',
      gkPrimary: '#6366F1',
      gkSecondary: '#0F172A',
    },
    awayKit: {
      primary: '#1D4ED8',
      secondary: '#EAB308',
      shorts: '#FFFFFF',
      socks: '#1D4ED8',
      pattern: 'hoops',
      gkPrimary: '#F97316',
      gkSecondary: '#0F172A',
    },
    players: buildSquad(
      'rio',
      ['Alisson', 'Arana', 'Gabriel', 'Marq', 'Danilo', 'Guima', 'Paqueta', 'Rapha', 'Martin', 'Pedro', 'Savio'],
      86,
      15,
    ),
  },
];

export function createCustomTeam(params: {
  name: string;
  shortName: string;
  city: string;
  primaryColor: string;
  secondaryColor: string;
  pattern: KitConfig['pattern'];
  rating: number;
}): Team {
  const id = `custom-${Date.now()}`;
  const cleanShort = (params.shortName || params.name.slice(0, 3)).toUpperCase().slice(0, 3);
  return {
    id,
    name: params.name.trim() || 'Custom Legends',
    shortName: cleanShort,
    city: params.city.trim() || 'Custom City',
    overall: params.rating,
    attack: Math.min(95, params.rating + 1),
    midfield: params.rating,
    defense: Math.max(70, params.rating - 1),
    crestColors: [params.primaryColor, params.secondaryColor, '#FACC15'],
    crestShape: 'shield',
    homeKit: {
      primary: params.primaryColor,
      secondary: params.secondaryColor,
      shorts: params.secondaryColor,
      socks: params.primaryColor,
      pattern: params.pattern,
      gkPrimary: '#10B981',
      gkSecondary: '#064E3B',
    },
    awayKit: {
      primary: '#F8FAFC',
      secondary: params.primaryColor,
      shorts: '#0F172A',
      socks: '#F8FAFC',
      pattern: 'solid',
      gkPrimary: '#F59E0B',
      gkSecondary: '#78350F',
    },
    players: buildSquad(
      id,
      ['Keeper', 'Vega', 'Titan', 'Silva', 'Cruz', 'Nova', 'Lucas', 'Zion', 'Leo', 'Striker', 'Ace'],
      params.rating,
      Math.floor(Math.random() * 20),
    ),
  };
}
