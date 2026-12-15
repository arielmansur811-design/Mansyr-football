import { Crown, Flame, Shield, Sparkles, Target, Zap } from 'lucide-react';
import { PlayerAvatarId } from '../types/multiplayer';

export const PLAYER_AVATARS: {
  id: PlayerAvatarId;
  label: string;
  bg: string;
  accent: string;
}[] = [
  { id: 'striker', label: 'Striker', bg: '#1e293b', accent: '#f43f5e' },
  { id: 'captain', label: 'Captain', bg: '#0f172a', accent: '#10b981' },
  { id: 'playmaker', label: 'Playmaker', bg: '#1e1b4b', accent: '#38bdf8' },
  { id: 'wing', label: 'Winger', bg: '#27272a', accent: '#f59e0b' },
  { id: 'keeper', label: 'Keeper', bg: '#14532d', accent: '#a3e635' },
  { id: 'legend', label: 'Legend', bg: '#3b0764', accent: '#e879f9' },
];

export function PlayerAvatarBadge({
  avatar,
  size = 44,
}: {
  avatar: PlayerAvatarId;
  size?: number;
}) {
  const cfg = PLAYER_AVATARS.find((a) => a.id === avatar) ?? PLAYER_AVATARS[0];
  const iconSize = Math.round(size * 0.48);

  const renderIcon = () => {
    switch (avatar) {
      case 'striker':
        return <Flame style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
      case 'captain':
        return <Crown style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
      case 'playmaker':
        return <Sparkles style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
      case 'wing':
        return <Zap style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
      case 'keeper':
        return <Shield style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
      case 'legend':
      default:
        return <Target style={{ width: iconSize, height: iconSize, color: cfg.accent }} />;
    }
  };

  return (
    <div
      className="rounded-xl flex items-center justify-center border shrink-0"
      style={{
        width: size,
        height: size,
        backgroundColor: cfg.bg,
        borderColor: cfg.accent,
      }}
    >
      {renderIcon()}
    </div>
  );
}
