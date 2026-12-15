import { Team } from '../types/game';

interface TeamCrestProps {
  team: Team;
  size?: number;
}

export function TeamCrest({ team, size = 48 }: TeamCrestProps) {
  const [c1, c2, c3] = team.crestColors;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label={`${team.name} crest`}
    >
      {team.crestShape === 'circle' && (
        <>
          <circle cx="32" cy="32" r="28" fill={c1} stroke={c3} strokeWidth="3" />
          <path d="M12 32 A20 20 0 0 1 52 32 Z" fill={c2} opacity="0.85" />
          <circle cx="32" cy="32" r="20" stroke={c2} strokeWidth="2" />
        </>
      )}
      {team.crestShape === 'shield' && (
        <>
          <path
            d="M10 10 H54 V34 C54 47 32 58 32 58 C32 58 10 47 10 34 V10 Z"
            fill={c1}
            stroke={c3}
            strokeWidth="3"
          />
          <path
            d="M32 12 H52 V34 C52 44.5 32 55 32 55 V12 Z"
            fill={c2}
            opacity="0.35"
          />
        </>
      )}
      {team.crestShape === 'diamond' && (
        <>
          <polygon
            points="32,4 58,32 32,60 6,32"
            fill={c1}
            stroke={c3}
            strokeWidth="3"
          />
          <polygon points="32,12 50,32 32,52 14,32" fill={c2} opacity="0.4" />
        </>
      )}
      {team.crestShape === 'hexagon' && (
        <>
          <polygon
            points="32,5 56,18 56,46 32,59 8,46 8,18"
            fill={c1}
            stroke={c3}
            strokeWidth="3"
          />
          <polygon points="32,5 56,18 56,32 8,32 8,18" fill={c2} opacity="0.35" />
        </>
      )}

      <rect x="14" y="25" width="36" height="15" rx="2" fill="#080B12" fillOpacity="0.82" />
      <text
        x="32"
        y="36.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="12"
        fontWeight="800"
        fontFamily="Barlow Condensed, sans-serif"
        letterSpacing="1"
      >
        {team.shortName}
      </text>
    </svg>
  );
}
