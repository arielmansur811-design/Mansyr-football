import { useState } from 'react';
import { ArrowLeft, KeyRound, Loader2, LogIn } from 'lucide-react';
import { PlayerAvatarId } from '../types/multiplayer';
import { PLAYER_AVATARS, PlayerAvatarBadge } from './PlayerAvatarBadge';

interface OnlineJoinRoomProps {
  initialCode?: string;
  loading: boolean;
  error: string | null;
  onJoin: (code: string, playerName: string, avatar: PlayerAvatarId) => Promise<void>;
  onBack: () => void;
}

export function OnlineJoinRoom({
  initialCode = '',
  loading,
  error,
  onJoin,
  onBack,
}: OnlineJoinRoomProps) {
  const [code, setCode] = useState(
    initialCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
  );
  const [name, setName] = useState('Challenger');
  const [avatar, setAvatar] = useState<PlayerAvatarId>('striker');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 6) {
      setLocalError('Kode room harus tepat 6 karakter (contoh: BOLA26).');
      return;
    }
    setLocalError(null);
    void onJoin(cleaned, name.trim() || 'Challenger', avatar);
  };

  const displayError = localError || error;

  return (
    <div className="max-w-xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={onBack}
          className="p-2.5 rounded-xl bg-[#0D1528] border border-sky-400/25 text-slate-300 hover:text-cyan-400 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="font-display text-3xl font-bold text-white">JOIN ONLINE ROOM</h2>
          <p className="text-xs text-slate-400">
            Masukkan kode room 6 karakter dari teman Anda untuk bergabung ke pertandingan 1 VS 1.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="fl-surface-glow rounded-2xl p-6 space-y-6"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
            Kode Room (6 Karakter)
          </label>
          <div className="relative">
            <KeyRound className="w-5 h-5 text-cyan-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              maxLength={6}
              value={code}
              onChange={(e) => {
                setLocalError(null);
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
              }}
              placeholder="BOLA26"
              className="w-full bg-[#060A15] border border-slate-700 focus:border-cyan-400 outline-none rounded-xl pl-12 pr-4 py-4 font-mono-tabular text-3xl font-bold tracking-[0.28em] text-cyan-300 uppercase text-center"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
            Nama Pemain Anda
          </label>
          <input
            type="text"
            required
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masukkan nama Anda..."
            className="w-full bg-[#060A15] border border-slate-700 focus:border-cyan-400 outline-none rounded-xl px-4 py-3 text-sm text-white font-medium"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
            Pilih Avatar
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {PLAYER_AVATARS.map((av) => {
              const selected = avatar === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatar(av.id)}
                  className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-cyan-400/15 border-cyan-400 text-white'
                      : 'bg-[#060A15] border-slate-800 text-slate-400 hover:border-sky-400/40'
                  }`}
                >
                  <PlayerAvatarBadge avatar={av.id} size={40} />
                  <span className="text-[11px] font-semibold">{av.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {displayError && (
          <div className="px-4 py-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-xs text-rose-300 font-medium">
            {displayError}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
          <span className="text-xs text-slate-400">Anda akan mengontrol Away Team</span>
          <button
            type="submit"
            disabled={loading || code.length < 6}
            className="px-7 py-3 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 disabled:opacity-50 text-[#060A15] font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>JOIN</span>
          </button>
        </div>
      </form>
    </div>
  );
}
