import * as THREE from 'three';
import { KitConfig, PlayerProfile } from '../types/game';
import { createJerseyTexture } from './textures';

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  selectionRing: THREE.Mesh;
  overheadMarker: THREE.Mesh;
  contactShadow: THREE.Mesh;
  dispose: () => void;
}

// Shared geometries to keep draw calls & memory super light across 22 players
const SHARED_GEOS = {
  torso: new THREE.CylinderGeometry(0.21, 0.18, 0.56, 12),
  pelvis: new THREE.CylinderGeometry(0.18, 0.17, 0.22, 10),
  head: new THREE.SphereGeometry(0.145, 16, 14),
  eye: new THREE.SphereGeometry(0.017, 8, 8),
  nose: new THREE.BoxGeometry(0.024, 0.032, 0.03),
  hairShort: new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairAfro: new THREE.SphereGeometry(0.185, 14, 12),
  hairSpiky: new THREE.ConeGeometry(0.14, 0.14, 7),
  sleeve: new THREE.CylinderGeometry(0.068, 0.055, 0.22, 10),
  forearm: new THREE.CylinderGeometry(0.052, 0.042, 0.28, 8),
  hand: new THREE.SphereGeometry(0.048, 8, 8),
  glove: new THREE.BoxGeometry(0.095, 0.11, 0.075),
  shortsLeg: new THREE.CylinderGeometry(0.088, 0.08, 0.24, 10),
  sockLeg: new THREE.CylinderGeometry(0.062, 0.048, 0.38, 10),
  boot: new THREE.BoxGeometry(0.105, 0.075, 0.22),
  ring: new THREE.RingGeometry(0.46, 0.62, 28),
  marker: new THREE.ConeGeometry(0.14, 0.24, 3),
  shadow: new THREE.PlaneGeometry(1.1, 1.1),
};

export function buildPlayerRig(
  profile: PlayerProfile,
  kit: KitConfig,
  teamSide: 'home' | 'away',
  shadowTex: THREE.CanvasTexture,
  maxAnisotropy: number,
): PlayerRig {
  const isGk = profile.role === 'GK';
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: profile.skinTone,
    roughness: 0.72,
    metalness: 0.02,
  });

  const jerseyTex = createJerseyTexture(kit, profile.number, isGk, maxAnisotropy);
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    roughness: 0.8,
    metalness: 0.04,
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkPrimary : kit.primary,
    roughness: 0.82,
    metalness: 0.04,
  });

  const shortsMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkSecondary : kit.shorts,
    roughness: 0.85,
    metalness: 0.02,
  });

  const sockMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkPrimary : kit.socks,
    roughness: 0.85,
    metalness: 0.02,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: profile.bootColor,
    roughness: 0.35,
    metalness: 0.25,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: profile.hairColor,
    roughness: 0.9,
    metalness: 0.0,
  });

  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });

  // Torso (centered at y = 1.15)
  const torso = new THREE.Mesh(SHARED_GEOS.torso, jerseyMat);
  torso.position.y = 1.16;
  torso.rotation.y = Math.PI * 0.5; // Align back number to -Z / +Z properly
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Pelvis / Shorts waist
  const pelvis = new THREE.Mesh(SHARED_GEOS.pelvis, shortsMat);
  pelvis.position.y = 0.82;
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  // Head + Face + Hair (y = 1.59)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.59, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(SHARED_GEOS.head, skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Facial features (+Z is forward facing)
  const leftEye = new THREE.Mesh(SHARED_GEOS.eye, eyeMat);
  leftEye.position.set(-0.048, 0.02, 0.13);
  const rightEye = new THREE.Mesh(SHARED_GEOS.eye, eyeMat);
  rightEye.position.set(0.048, 0.02, 0.13);
  const nose = new THREE.Mesh(SHARED_GEOS.nose, skinMat);
  nose.position.set(0, -0.012, 0.142);
  headGroup.add(leftEye, rightEye, nose);

  if (profile.hairStyle !== 'bald') {
    if (profile.hairStyle === 'afro') {
      const afro = new THREE.Mesh(SHARED_GEOS.hairAfro, hairMat);
      afro.position.set(0, 0.04, -0.02);
      headGroup.add(afro);
    } else if (profile.hairStyle === 'spiky') {
      const cap = new THREE.Mesh(SHARED_GEOS.hairShort, hairMat);
      cap.position.y = 0.01;
      const spike = new THREE.Mesh(SHARED_GEOS.hairSpiky, hairMat);
      spike.position.set(0, 0.14, 0.02);
      headGroup.add(cap, spike);
    } else {
      const hair = new THREE.Mesh(SHARED_GEOS.hairShort, hairMat);
      hair.position.set(0, 0.015, -0.01);
      headGroup.add(hair);
    }
  }

  // Arms (pivoted at shoulder y = 1.38)
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.255, 1.38, 0);

    const sleeve = new THREE.Mesh(SHARED_GEOS.sleeve, sleeveMat);
    sleeve.position.y = -0.10;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const forearm = new THREE.Mesh(SHARED_GEOS.forearm, skinMat);
    forearm.position.y = -0.32;
    forearm.castShadow = true;
    armPivot.add(forearm);

    if (isGk) {
      const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
      const glove = new THREE.Mesh(SHARED_GEOS.glove, gloveMat);
      glove.position.y = -0.47;
      armPivot.add(glove);
    } else {
      const hand = new THREE.Mesh(SHARED_GEOS.hand, skinMat);
      hand.position.y = -0.47;
      armPivot.add(hand);
    }

    bodyGroup.add(armPivot);
    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs (pivoted at hip y = 0.78)
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.105, 0.78, 0);

    const shorts = new THREE.Mesh(SHARED_GEOS.shortsLeg, shortsMat);
    shorts.position.y = -0.12;
    shorts.castShadow = true;
    legPivot.add(shorts);

    const sock = new THREE.Mesh(SHARED_GEOS.sockLeg, sockMat);
    sock.position.y = -0.43;
    sock.castShadow = true;
    legPivot.add(sock);

    const boot = new THREE.Mesh(SHARED_GEOS.boot, bootMat);
    boot.position.set(0, -0.66, 0.04);
    boot.castShadow = true;
    legPivot.add(boot);

    bodyGroup.add(legPivot);
    return legPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Contact shadow disc grounded at y = 0.02
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const contactShadow = new THREE.Mesh(SHARED_GEOS.shadow, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.022;
  root.add(contactShadow);

  // Active player selection ring (PES style)
  const ringColor = teamSide === 'home' ? 0x38bdf8 : 0xf43f5e;
  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(SHARED_GEOS.ring, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.035;
  selectionRing.visible = false;
  root.add(selectionRing);

  // Overhead PES triangle indicator
  const markerMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    transparent: true,
    opacity: 0.95,
  });
  const overheadMarker = new THREE.Mesh(SHARED_GEOS.marker, markerMat);
  overheadMarker.rotation.x = Math.PI;
  overheadMarker.position.y = 2.08;
  overheadMarker.visible = false;
  root.add(overheadMarker);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    selectionRing,
    overheadMarker,
    contactShadow,
    dispose: () => {
      jerseyTex.dispose();
      skinMat.dispose();
      jerseyMat.dispose();
      sleeveMat.dispose();
      shortsMat.dispose();
      sockMat.dispose();
      bootMat.dispose();
      hairMat.dispose();
      eyeMat.dispose();
      shadowMat.dispose();
      ringMat.dispose();
      markerMat.dispose();
    },
  };
}
