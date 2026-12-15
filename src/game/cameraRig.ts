import * as THREE from 'three';
import { CameraSettings } from '../types/game';

export interface CameraTargetFrame {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
  lambda: number;
}

/**
 * Pure camera solver for FOOTBALL LEGENDS 2026.
 * Computes desired camera coordinates, look-at point, FOV, and damping speed
 * across all 5 camera modes while enforcing strict anti-clipping stadium bounds
 * and keeping active play inside the camera frustum.
 */
export function computeCameraTarget(
  cam: CameraSettings,
  ballX: number,
  ballZ: number,
  playerX: number,
  playerZ: number,
): CameraTargetFrame {
  const zoomNorm = (THREE.MathUtils.clamp(cam.zoom, 0, 10) - 5) / 5;     // -1 .. +1
  const heightNorm = (THREE.MathUtils.clamp(cam.height, 0, 10) - 5) / 5; // -1 .. +1
  const angleNorm = (THREE.MathUtils.clamp(cam.angle, 0, 10) - 5) / 5;   // -1 .. +1
  const speedClamped = THREE.MathUtils.clamp(cam.speed, 1, 10);

  // Determine tracked focal point based on Follow Ball / Follow Player toggles
  let fx = 0;
  let fz = 0;
  if (cam.followBall && cam.followPlayer) {
    if (cam.mode === 'player') {
      fx = playerX * 0.65 + ballX * 0.35;
      fz = playerZ * 0.65 + ballZ * 0.35;
    } else {
      fx = ballX * 0.55 + playerX * 0.45;
      fz = ballZ * 0.55 + playerZ * 0.45;
    }
  } else if (cam.followPlayer) {
    fx = playerX;
    fz = playerZ;
  } else if (cam.followBall) {
    fx = ballX;
    fz = ballZ;
  } else {
    // Fixed broadcast anchor with gentle framing bias so ball stays in view
    fx = ballX * 0.2;
    fz = ballZ * 0.2;
  }

  let posX = 0;
  let posY = 24;
  let posZ = 44;
  let lookX = 0;
  let lookY = 0.8;
  let lookZ = 0;
  let fov = 44;

  // Bias lookZ more strongly toward near (+Z) touchline so sideline play stays inside bottom frustum
  const nearLookBias = fz > 0 ? 0.72 : 0.46;

  switch (cam.mode) {
    case 'pes_broadcast': {
      fov = 43 - zoomNorm * 8;
      posY = Math.max(15.2, 23.0 + heightNorm * 7.5 - zoomNorm * 2.5);
      const baseZ = 42.5 - zoomNorm * 9.5 + heightNorm * 2.0 + Math.max(0, fz) * 0.28;
      posX = fx * 0.74 + angleNorm * 9.5;
      posZ = baseZ + Math.min(0, fz) * 0.24;
      lookX = fx * 0.88;
      lookY = 0.7 + angleNorm * 0.5;
      lookZ = fz * nearLookBias;
      break;
    }

    case 'wide': {
      fov = 47 - zoomNorm * 8;
      posY = Math.max(16.5, 26.5 + heightNorm * 8.5 - zoomNorm * 3.0);
      const baseZ = 46.0 - zoomNorm * 10.0 + heightNorm * 2.0 + Math.max(0, fz) * 0.25;
      posX = fx * 0.64 + angleNorm * 9.0;
      posZ = baseZ + Math.min(0, fz) * 0.22;
      lookX = fx * 0.82;
      lookY = 0.6 + angleNorm * 0.45;
      lookZ = fz * (fz > 0 ? 0.66 : 0.42);
      break;
    }

    case 'stadium': {
      fov = 49 - zoomNorm * 8;
      posY = Math.max(22.0, 34.0 + heightNorm * 9.5 - zoomNorm * 3.5);
      const baseZ = 54.0 - zoomNorm * 10.0 + heightNorm * 2.0;
      posX = fx * 0.45 + angleNorm * 11.0;
      posZ = baseZ + fz * 0.18;
      lookX = fx * 0.60;
      lookY = 0.5 + angleNorm * 0.4;
      lookZ = fz * (fz > 0 ? 0.52 : 0.28);
      break;
    }

    case 'dynamic': {
      fov = 46 - zoomNorm * 7;
      posY = 16.0 + heightNorm * 5.5 - zoomNorm * 1.5;
      const baseZ = 31.5 - zoomNorm * 6.5 + heightNorm * 1.8;
      posX = fx * 0.88 - 3.0 + angleNorm * 8.5;
      posZ = baseZ + fz * 0.36;
      lookX = fx * 0.96;
      lookY = 1.0 + angleNorm * 0.4;
      lookZ = fz * (fz > 0 ? 0.82 : 0.62);
      break;
    }

    case 'player': {
      const pxFocus =
        cam.followBall && !cam.followPlayer
          ? ballX
          : cam.followBall
            ? playerX * 0.68 + ballX * 0.32
            : cam.followPlayer
              ? playerX
              : playerX * 0.4;
      const pzFocus =
        cam.followBall && !cam.followPlayer
          ? ballZ
          : cam.followBall
            ? playerZ * 0.68 + ballZ * 0.32
            : cam.followPlayer
              ? playerZ
              : playerZ * 0.4;

      fov = 48 - zoomNorm * 7;
      posY = 13.5 + heightNorm * 5.5 - zoomNorm * 1.5;
      const baseZ = 22.5 - zoomNorm * 5.5 + heightNorm * 1.5;
      posX = pxFocus * 0.95 - 4.5 + angleNorm * 8.0;
      posZ = pzFocus * 0.52 + baseZ;
      lookX = pxFocus + 1.5;
      lookY = 1.1 + angleNorm * 0.4;
      lookZ = pzFocus * 0.88;
      break;
    }
  }

  // Strict anti-clipping bounds: keep camera above turf (y >= 4.5) and clear of all 4 stands
  posX = THREE.MathUtils.clamp(posX, -56, 56);
  posY = THREE.MathUtils.clamp(posY, 4.5, 48);
  const maxSafeZ = posY < 14.5 ? 43.5 : 62;
  posZ = THREE.MathUtils.clamp(posZ, -38, maxSafeZ);
  fov = THREE.MathUtils.clamp(fov, 30, 62);

  const lambda = 1.8 + speedClamped * 0.85;

  return {
    posX,
    posY,
    posZ,
    lookX,
    lookY,
    lookZ,
    fov,
    lambda,
  };
}
