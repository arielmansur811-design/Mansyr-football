import { useEffect, useRef, useState } from 'react';
import { Globe, MessageSquare, Send, Share2, Users } from 'lucide-react';
import { ChatMessageItem, ManagerProfileState } from '../data/clubHubData';
import { OnlineRoomState } from '../types/multiplayer';

interface ChatViewProps {
  manager: ManagerProfileState;
  messages: ChatMessageItem[];
  activeRoom: OnlineRoomState | null;
  onSendMessage: (text: string) => void;
  onShareRoomCode: () => void;
  onOpenMultiplayer: () => void;
}

const QUICK_PHRASES = [
  'Siap tanding 1 VS 1!',
  'Good game, seru banget!',
  'Ayo masuk room sekarang!',
  'Ganti formasi menyerang dulu.',
];

export function ChatView({
  manager,
  messages,
  activeRoom,
  onSendMessage,
  onShareRoomCode,
  onOpenMultiplayer,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned);
    setDraft('');
  };

  return (
    <div className="max-w-4xl mx-auto h-[calc(100vh-11rem)] min-h-[420px] flex flex-col fl-surface-glow rounded-2xl overflow-hidden fl-view-enter">
      {/* Chat Header */}
      <div className="px-5 py-4 border-b border-slate-800 bg-[#080E1E] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center">
            <MessageSquare className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">
              {activeRoom ? `ROOM CHAT · ${activeRoom.code}` : 'CLUB & MATCHDAY CHAT'}
            </h1>
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span>{manager.name}</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-400">
                {activeRoom ? `${activeRoom.players.length}/2 Pemain di Room` : 'Komunitas Liga 2026'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeRoom ? (
            <button
              type="button"
              onClick={onShareRoomCode}
              className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#060A15] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Bagikan Kode {activeRoom.code}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Buat / Join Room</span>
            </button>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#060A15]/70">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${
              msg.isSystem ? 'items-center' : msg.isSelf ? 'items-end' : 'items-start'
            }`}
          >
            {msg.isSystem ? (
              <div className="px-4 py-1.5 rounded-xl bg-[#0D1528] border border-cyan-400/25 text-[11px] text-cyan-300 text-center">
                {msg.text}
              </div>
            ) : (
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 border ${
                  msg.isSelf
                    ? 'bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border-cyan-400/40 text-white'
                    : 'bg-[#0D1528] border-slate-800 text-slate-100'
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] mb-1">
                  <span className={`font-bold ${msg.isSelf ? 'text-cyan-300' : 'text-amber-300'}`}>
                    {msg.sender}
                  </span>
                  <span className="text-slate-500 font-mono-tabular">{msg.tag}</span>
                  <span className="text-slate-500 font-mono-tabular">{msg.time}</span>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed">{msg.text}</p>
              </div>
            )}
          </div>
        ))}
        <div ref={listEndRef} />
      </div>

      {/* Quick Phrases & Composer */}
      <div className="p-4 border-t border-slate-800 bg-[#080E1E] space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Users className="w-4 h-4 text-slate-400 shrink-0" />
          {QUICK_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => onSendMessage(phrase)}
              className="px-3 py-1 rounded-lg bg-[#0D1528] hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {phrase}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
          <input
            type="text"
            maxLength={180}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ketik pesan ke teman atau bagikan kode room..."
            className="flex-1 bg-[#060A15] border border-slate-700 focus:border-cyan-400 outline-none rounded-xl px-4 py-3 text-sm text-white"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="px-5 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 text-[#060A15] font-extrabold text-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>
    </div>
  );
}
