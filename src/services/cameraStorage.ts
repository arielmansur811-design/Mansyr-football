import { CameraMode, CameraSettings, DEFAULT_CAMERA_SETTINGS } from '../types/game';

const STORAGE_KEY = 'fl26_camera_settings_v1';

const VALID_MODES: CameraMode[] = [
  'pes_broadcast',
  'wide',
  'stadium',
  'dynamic',
  'player',
];

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function loadCameraSettings(): CameraSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAMERA_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CameraSettings>;
    return {
      mode: VALID_MODES.includes(parsed.mode as CameraMode)
        ? (parsed.mode as CameraMode)
        : DEFAULT_CAMERA_SETTINGS.mode,
      zoom: clampNum(parsed.zoom, 0, 10, DEFAULT_CAMERA_SETTINGS.zoom),
      height: clampNum(parsed.height, 0, 10, DEFAULT_CAMERA_SETTINGS.height),
      angle: clampNum(parsed.angle, 0, 10, DEFAULT_CAMERA_SETTINGS.angle),
      speed: clampNum(parsed.speed, 1, 10, DEFAULT_CAMERA_SETTINGS.speed),
      followBall:
        typeof parsed.followBall === 'boolean'
          ? parsed.followBall
          : DEFAULT_CAMERA_SETTINGS.followBall,
      followPlayer:
        typeof parsed.followPlayer === 'boolean'
          ? parsed.followPlayer
          : DEFAULT_CAMERA_SETTINGS.followPlayer,
    };
  } catch {
    return { ...DEFAULT_CAMERA_SETTINGS };
  }
}

export function saveCameraSettings(camera: CameraSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(camera));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}
