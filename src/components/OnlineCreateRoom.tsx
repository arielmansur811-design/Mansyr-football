import { useState } from 'react';
import { ArrowLeft, Globe, Loader2, ShieldCheck } from 'lucide-react';
import { PlayerAvatarId } from '../types/multiplayer';
import { PLAYER_AVATARS, PlayerAvatarBadge } from './PlayerAvatarBadge';

interface OnlineCreateRoomProps {
  loading: boolean;
  error: string | null;
  onCreate: (playerName: string, avatar: PlayerAvatarId) => Promise<void>;
  onBack: () => void;
}

export function OnlineCreateRoom({ loading, error, onCreate, onBack }: OnlineCreateRoomProps) {
  const [name, setName] = useState('Host Legend');
  const [avatar, setAvatar] = useState<PlayerAvatarId>('captain');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onCreate(name.trim() || 'Host Legend', avatar);
  };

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
          <h2 className="font-display text-3xl font-bold text-white">CREATE ONLINE ROOM</h2>
          <p className="text-xs text-slate-400">
            Buat room privat 1 VS 1 dengan kode unik 6 karakter dan undang teman via internet.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="fl-surface-glow rounded-2xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#060A15] border border-cyan-400/35 rounded-xl">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-cyan-400" />
            <div>
              <div className="text-sm font-bold text-white">1 VS 1 Online Match</div>
              <div className="text-xs text-slate-400">Host mengontrol Home Team · Maksimal 2 Pemain</div>
            </div>
          </div>
          <span className="text-xs font-mono-tabular font-bold text-amber-300">HOST</span>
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

        {error && (
          <div className="px-4 py-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>Room ID privat & tervalidasi server</span>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 disabled:opacity-60 text-[#060A15] font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>CREATE ROOM</span>
          </button>
        </div>
      </form>
    </div>
  );
}
