import { RotateCcw, Video, X } from 'lucide-react';
import { CameraMode, CameraSettings, DEFAULT_CAMERA_SETTINGS } from '../types/game';

interface CameraSettingsPanelProps {
  camera: CameraSettings;
  onChange: (next: CameraSettings) => void;
  onClose: () => void;
}

export const CAMERA_MODE_OPTIONS: { id: CameraMode; label: string; hint: string }[] = [
  { id: 'pes_broadcast', label: 'PES Broadcast Camera', hint: 'Sudut TV ikonik PES 2021' },
  { id: 'wide', label: 'Wide Camera', hint: 'Lapangan luas & taktis' },
  { id: 'stadium', label: 'Stadium Camera', hint: 'Tampilan penuh satu stadion' },
  { id: 'dynamic', label: 'Dynamic Camera', hint: 'Dekat & sinematik mengikuti aksi' },
  { id: 'player', label: 'Player Camera', hint: 'Fokus pergerakan pemain aktif' },
];

export function getCameraModeLabel(mode: CameraMode): string {
  return CAMERA_MODE_OPTIONS.find((m) => m.id === mode)?.label ?? 'Wide Camera';
}

export function CameraSettingsPanel({ camera, onChange, onClose }: CameraSettingsPanelProps) {
  const updateField = <K extends keyof CameraSettings>(key: K, value: CameraSettings[K]) => {
    onChange({ ...camera, [key]: value });
  };

  return (
    <aside
      aria-label="Camera Settings"
      className="absolute top-16 right-4 z-30 w-80 max-h-[calc(100vh-6rem)] overflow-y-auto bg-[#080B12]/95 border border-slate-700/90 rounded-xl shadow-2xl text-slate-100"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#0E1422]">
        <div className="flex items-center gap-2">
          <Video className="w-4 h-4 text-emerald-400" />
          <h2 className="font-display text-lg font-bold tracking-wide text-white">
            CAMERA SETTINGS
          </h2>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          title="Close Camera Settings"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Camera Type Selector (5 Modes) */}
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase mb-2">
            Camera Type
          </div>
          <div className="space-y-1.5">
            {CAMERA_MODE_OPTIONS.map((opt) => {
              const active = camera.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateField('mode', opt.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-[#0E1422] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">{opt.label}</span>
                    {active && (
                      <span className="text-[10px] font-mono-tabular font-bold text-emerald-400">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Real-time Sliders */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <SliderRow
            label="Camera Zoom"
            value={camera.zoom}
            min={0}
            max={10}
            step={0.5}
            onChange={(v) => updateField('zoom', v)}
          />
          <SliderRow
            label="Camera Height"
            value={camera.height}
            min={0}
            max={10}
            step={0.5}
            onChange={(v) => updateField('height', v)}
          />
          <SliderRow
            label="Camera Angle"
            value={camera.angle}
            min={0}
            max={10}
            step={0.5}
            onChange={(v) => updateField('angle', v)}
          />
          <SliderRow
            label="Camera Speed"
            value={camera.speed}
            min={1}
            max={10}
            step={0.5}
            onChange={(v) => updateField('speed', v)}
          />
        </div>

        {/* Follow Toggles */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <ToggleRow
            label="Camera Follow Ball"
            checked={camera.followBall}
            onToggle={() => updateField('followBall', !camera.followBall)}
          />
          <ToggleRow
            label="Camera Follow Player"
            checked={camera.followPlayer}
            onToggle={() => updateField('followPlayer', !camera.followPlayer)}
          />
        </div>

        {/* Reset Camera Button */}
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_CAMERA_SETTINGS })}
          className="w-full py-2.5 bg-[#0E1422] hover:bg-slate-800 border border-slate-700 text-xs font-bold tracking-wider text-slate-200 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
          RESET CAMERA
        </button>
      </div>
    </aside>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

function SliderRow({ label, value, min, max, step, onChange }: SliderRowProps) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="font-mono-tabular font-bold text-emerald-400">{value.toFixed(1)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
      />
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ label, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`px-3 py-1 rounded-md text-[11px] font-mono-tabular font-bold border transition-colors cursor-pointer ${
          checked
            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
            : 'bg-[#0E1422] text-slate-400 border-slate-700 hover:text-white'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}
