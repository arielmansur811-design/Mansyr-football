import { MessageSquare, Newspaper, Shield, Trophy, User } from 'lucide-react';
import { NavTab } from '../data/clubHubData';

interface BottomNavBarProps {
  activeTab: NavTab;
  unreadChatCount?: number;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof User }[] = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'team', label: 'Team', icon: Shield },
  { id: 'matches', label: 'Matches', icon: Trophy },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
];

export function BottomNavBar({
  activeTab,
  unreadChatCount = 0,
  onSelectTab,
}: BottomNavBarProps) {
  return (
    <nav
      aria-label="Navigasi Utama"
      className="fixed bottom-0 left-0 right-0 z-30 h-16 bg-[#060A15]/95 backdrop-blur-md border-t border-sky-400/20"
    >
      <div className="max-w-3xl mx-auto h-full grid grid-cols-5 items-center px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-10 h-0.5 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.95)]"
                />
              )}
              <div className="relative">
                <Icon
                  className={`w-5 h-5 transition-transform duration-150 ${
                    active ? 'scale-110 stroke-[2.25]' : 'stroke-[1.75]'
                  }`}
                />
                {item.id === 'chat' && unreadChatCount > 0 && !active && (
                  <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-[#060A15] text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                    {unreadChatCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap shrink-0">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
