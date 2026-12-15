import * as THREE from 'three';
import { KitConfig } from '../types/game';

export function createPitchTexture(
  turfPrimary: string,
  turfSecondary: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = 2048;
  const height = 1326;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base apron
  ctx.fillStyle = turfPrimary;
  ctx.fillRect(0, 0, width, height);

  // Outer margin (pitch occupies inner area with 6% border)
  const padX = Math.round(width * 0.05);
  const padY = Math.round(height * 0.06);
  const fieldW = width - padX * 2;
  const fieldH = height - padY * 2;

  // Mowed grass stripes (18 stripes along length)
  const numStripes = 18;
  const stripeW = fieldW / numStripes;
  for (let i = 0; i < numStripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? turfPrimary : turfSecondary;
    ctx.fillRect(padX + i * stripeW, padY, stripeW + 1, fieldH);
  }

  // Subtle organic grass texture noise
  ctx.globalAlpha = 0.055;
  for (let i = 0; i < 18000; i++) {
    const nx = Math.random() * width;
    const ny = Math.random() * height;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#052e16';
    ctx.fillRect(nx, ny, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Pitch white lines (scaled from 105m x 68m)
  const scaleX = fieldW / 105;
  const scaleY = fieldH / 68;
  const lineW = Math.max(3, Math.round(0.14 * scaleX));

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = lineW;

  // Outer touchline & goal lines
  ctx.strokeRect(padX, padY, fieldW, fieldH);

  // Halfway line
  const midX = padX + fieldW / 2;
  const midY = padY + fieldH / 2;
  ctx.beginPath();
  ctx.moveTo(midX, padY);
  ctx.lineTo(midX, padY + fieldH);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.arc(midX, midY, 9.15 * scaleX, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, lineW * 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right penalty areas
  const penW = 16.5 * scaleX;
  const penH = 40.32 * scaleY;
  const goalAreaW = 5.5 * scaleX;
  const goalAreaH = 18.32 * scaleY;
  const penSpotDist = 11 * scaleX;
  const arcRadius = 9.15 * scaleX;

  // Left side
  ctx.strokeRect(padX, midY - penH / 2, penW, penH);
  ctx.strokeRect(padX, midY - goalAreaH / 2, goalAreaW, goalAreaH);
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, midY, lineW * 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, midY, arcRadius, -0.925, 0.925);
  ctx.stroke();

  // Right side
  ctx.strokeRect(padX + fieldW - penW, midY - penH / 2, penW, penH);
  ctx.strokeRect(padX + fieldW - goalAreaW, midY - goalAreaH / 2, goalAreaW, goalAreaH);
  ctx.beginPath();
  ctx.arc(padX + fieldW - penSpotDist, midY, lineW * 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + fieldW - penSpotDist, midY, arcRadius, Math.PI - 0.925, Math.PI + 0.925);
  ctx.stroke();

  // Corner arcs
  const cornerR = 1.2 * scaleX;
  const corners: [number, number, number, number][] = [
    [padX, padY, 0, Math.PI / 2],
    [padX + fieldW, padY, Math.PI / 2, Math.PI],
    [padX + fieldW, padY + fieldH, Math.PI, Math.PI * 1.5],
    [padX, padY + fieldH, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cy, a1, a2] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, cornerR, a1, a2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // Classic modern pentagon/panel pattern
  ctx.fillStyle = '#0f172a';
  const centers = [
    [0.15, 0.25], [0.5, 0.22], [0.85, 0.25],
    [0.32, 0.55], [0.68, 0.55],
    [0.15, 0.82], [0.5, 0.8], [0.85, 0.82],
  ];
  for (const [cx, cy] of centers) {
    ctx.beginPath();
    const r = size * 0.085;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = cx * size + Math.cos(a) * r;
      const py = cy * size + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createJerseyTexture(
  kit: KitConfig,
  number: number,
  isGk: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const primary = isGk ? kit.gkPrimary : kit.primary;
  const secondary = isGk ? kit.gkSecondary : kit.secondary;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, size, size);

  if (!isGk) {
    ctx.fillStyle = secondary;
    if (kit.pattern === 'stripes') {
      for (let i = 0; i < 8; i += 2) {
        ctx.fillRect(i * (size / 8), 0, size / 8, size);
      }
    } else if (kit.pattern === 'hoops') {
      for (let i = 0; i < 6; i += 2) {
        ctx.fillRect(0, i * (size / 6), size, size / 6);
      }
    } else if (kit.pattern === 'halves') {
      ctx.fillRect(0, 0, size / 2, size);
    } else if (kit.pattern === 'sash') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size * 0.25, 0);
      ctx.lineTo(size, size * 0.85);
      ctx.lineTo(size, size);
      ctx.lineTo(size * 0.72, size);
      ctx.lineTo(0, size * 0.22);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Collar trim
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, size, 16);

  // Back jersey number (cylinder UV wraps around: back is near 0.75 of width)
  ctx.save();
  ctx.fillStyle = primary === '#F8FAFC' || primary === '#FFFFFF' || primary === '#EAB308' ? '#0F172A' : '#FFFFFF';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 4;
  ctx.font = '800 68px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const numX = size * 0.75;
  const numY = size * 0.52;
  ctx.strokeText(String(number), numX, numY);
  ctx.fillText(String(number), numX, numY);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createAdBoardTexture(accentColor: string, maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, width, 10);
  ctx.fillRect(0, height - 10, width, 10);

  const slogans = ['FOOTBALL LEGENDS 2026', 'E-CHAMPIONS SERIES', 'PRO STADIUM TURF', 'NEXT-GEN PITCH'];
  ctx.font = '700 44px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#38bdf8';
    ctx.fillText(slogans[i], (i + 0.5) * (width / 4), height / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

export function createNetTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;

  for (let i = 0; i <= size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 6);
  return tex;
}

export function createShadowDiscTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
