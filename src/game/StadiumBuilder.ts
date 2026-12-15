import * as THREE from 'three';
import { StadiumConfig, TimeOfDay } from '../types/game';
import {
  GOAL_DEPTH,
  GOAL_HEIGHT,
  GOAL_WIDTH,
  HALF_GOAL_WIDTH,
  HALF_LENGTH,
  HALF_WIDTH,
  PITCH_LENGTH,
  PITCH_WIDTH,
} from './pitchConstants';
import { createAdBoardTexture, createNetTexture, createPitchTexture } from './textures';

export interface BuiltStadium {
  group: THREE.Group;
  crowdMesh: THREE.InstancedMesh;
  crowdBaseMatrices: THREE.Matrix4[];
  dispose: () => void;
}

export function buildStadium(
  stadium: StadiumConfig,
  timeOfDay: TimeOfDay,
  homeColor: string,
  awayColor: string,
  maxAnisotropy: number,
): BuiltStadium {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Outer Arena Horizon Ground (prevents floating box void)
  const outerGeo = new THREE.PlaneGeometry(550, 550);
  const outerMat = new THREE.MeshStandardMaterial({
    color: timeOfDay === 'day' ? '#1e3a2f' : '#090d16',
    roughness: 0.95,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(outerGeo, outerMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGeo, outerMat);

  // 2. Pitch Surface (105m x 68m + 10% apron)
  const pitchTex = createPitchTexture(stadium.turfPrimary, stadium.turfSecondary, maxAnisotropy);
  const pitchW = PITCH_LENGTH / 0.9;
  const pitchH = PITCH_WIDTH / 0.88;
  const pitchGeo = new THREE.PlaneGeometry(pitchW, pitchH);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0;
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);
  disposables.push(pitchTex, pitchGeo, pitchMat);

  // 3. Running Track / Concrete Perimeter Apron
  const apronGeo = new THREE.RingGeometry(64, 78, 4, 1);
  const apronMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.9,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.rotation.z = Math.PI / 4;
  apron.position.y = -0.02;
  apron.scale.set(1.3, 0.92, 1);
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // 4. 3D Goals (Left -X and Right +X)
  const postMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.25,
    metalness: 0.45,
  });
  const netTex = createNetTexture();
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.9,
  });
  disposables.push(postMat, netTex, netMat);

  const postGeo = new THREE.CylinderGeometry(0.075, 0.075, GOAL_HEIGHT, 12);
  const crossbarGeo = new THREE.CylinderGeometry(0.075, 0.075, GOAL_WIDTH + 0.15, 12);
  const depthBarGeo = new THREE.CylinderGeometry(0.05, 0.05, GOAL_DEPTH, 8);
  const backNetGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_HEIGHT);
  const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT);
  const topNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_WIDTH);
  disposables.push(postGeo, crossbarGeo, depthBarGeo, backNetGeo, sideNetGeo, topNetGeo);

  const buildGoal = (side: -1 | 1) => {
    const goalGroup = new THREE.Group();
    goalGroup.position.set(side * HALF_LENGTH, 0, 0);
    if (side === -1) goalGroup.rotation.y = Math.PI;

    const postL = new THREE.Mesh(postGeo, postMat);
    postL.position.set(0, GOAL_HEIGHT / 2, -HALF_GOAL_WIDTH);
    postL.castShadow = true;

    const postR = new THREE.Mesh(postGeo, postMat);
    postR.position.set(0, GOAL_HEIGHT / 2, HALF_GOAL_WIDTH);
    postR.castShadow = true;

    const crossbar = new THREE.Mesh(crossbarGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(0, GOAL_HEIGHT, 0);
    crossbar.castShadow = true;

    // Stanchions extending back (+X in local goal space)
    for (const zSign of [-1, 1]) {
      const topBar = new THREE.Mesh(depthBarGeo, postMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT, zSign * HALF_GOAL_WIDTH);

      const bottomBar = new THREE.Mesh(depthBarGeo, postMat);
      bottomBar.rotation.z = Math.PI / 2;
      bottomBar.position.set(GOAL_DEPTH / 2, 0.04, zSign * HALF_GOAL_WIDTH);

      const backPost = new THREE.Mesh(postGeo, postMat);
      backPost.position.set(GOAL_DEPTH, GOAL_HEIGHT / 2, zSign * HALF_GOAL_WIDTH);

      goalGroup.add(topBar, bottomBar, backPost);
    }

    const backCross = new THREE.Mesh(crossbarGeo, postMat);
    backCross.rotation.x = Math.PI / 2;
    backCross.position.set(GOAL_DEPTH, GOAL_HEIGHT, 0);

    // Nets
    const backNet = new THREE.Mesh(backNetGeo, netMat);
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(GOAL_DEPTH, GOAL_HEIGHT / 2, 0);

    const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
    sideNetL.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT / 2, -HALF_GOAL_WIDTH);

    const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
    sideNetR.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT / 2, HALF_GOAL_WIDTH);

    const topNet = new THREE.Mesh(topNetGeo, netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT, 0);

    goalGroup.add(postL, postR, crossbar, backCross, backNet, sideNetL, sideNetR, topNet);
    group.add(goalGroup);
  };

  buildGoal(-1);
  buildGoal(1);

  // 5. Corner Flags
  const flagPoleGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8);
  const flagClothGeo = new THREE.BoxGeometry(0.38, 0.24, 0.02);
  const flagClothMat = new THREE.MeshStandardMaterial({ color: stadium.accentColor, roughness: 0.6 });
  disposables.push(flagPoleGeo, flagClothGeo, flagClothMat);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(flagPoleGeo, postMat);
      pole.position.set(sx * HALF_LENGTH, 0.75, sz * HALF_WIDTH);
      const cloth = new THREE.Mesh(flagClothGeo, flagClothMat);
      cloth.position.set(sx * HALF_LENGTH + sx * 0.18, 1.35, sz * HALF_WIDTH);
      group.add(pole, cloth);
    }
  }

  // 6. Perimeter LED Ad Boards
  const adTex = createAdBoardTexture(stadium.adBoardColor, maxAnisotropy);
  const adMat = new THREE.MeshStandardMaterial({
    map: adTex,
    emissive: new THREE.Color(stadium.adBoardColor),
    emissiveMap: adTex,
    emissiveIntensity: timeOfDay === 'night' ? 0.55 : 0.18,
    roughness: 0.4,
  });
  const adLongGeo = new THREE.BoxGeometry(PITCH_LENGTH + 8, 1.05, 0.25);
  const adShortGeo = new THREE.BoxGeometry(0.25, 1.05, PITCH_WIDTH + 6);
  disposables.push(adTex, adMat, adLongGeo, adShortGeo);

  const adNorth = new THREE.Mesh(adLongGeo, adMat);
  adNorth.position.set(0, 0.52, -HALF_WIDTH - 4.2);
  const adSouth = new THREE.Mesh(adLongGeo, adMat);
  adSouth.position.set(0, 0.52, HALF_WIDTH + 4.2);
  const adWest = new THREE.Mesh(adShortGeo, adMat);
  adWest.position.set(-HALF_LENGTH - 5.2, 0.52, 0);
  const adEast = new THREE.Mesh(adShortGeo, adMat);
  adEast.position.set(HALF_LENGTH + 5.2, 0.52, 0);
  group.add(adNorth, adSouth, adWest, adEast);

  // 7. Grandstands & Canopy Roofs
  const standMat = new THREE.MeshStandardMaterial({
    color: stadium.structureColor,
    roughness: 0.85,
    metalness: 0.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.55,
    metalness: 0.45,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: stadium.accentColor,
    roughness: 0.4,
    metalness: 0.2,
  });
  disposables.push(standMat, roofMat, accentMat);

  // Build 4 stands with 3 stepped tiers + roof canopy (camera-side +Z stand omits overhanging roof so broadcast cams never clip)
  const createStand = (length: number, distFromCenter: number, rotY: number, includeRoof: boolean) => {
    const standGroup = new THREE.Group();
    standGroup.rotation.y = rotY;

    for (let tier = 0; tier < 3; tier++) {
      const tierGeo = new THREE.BoxGeometry(length, 4.5, 6.5);
      const tierMesh = new THREE.Mesh(tierGeo, standMat);
      tierMesh.position.set(0, 2.25 + tier * 3.8, distFromCenter + tier * 5.8);
      tierMesh.receiveShadow = true;
      standGroup.add(tierMesh);
      disposables.push(tierGeo);
    }

    if (includeRoof) {
      // Accent fascia beam
      const fasciaGeo = new THREE.BoxGeometry(length + 2, 0.8, 0.6);
      const fascia = new THREE.Mesh(fasciaGeo, accentMat);
      fascia.position.set(0, 14.8, distFromCenter + 1.5);
      standGroup.add(fascia);
      disposables.push(fasciaGeo);

      // Roof canopy
      const roofGeo = new THREE.BoxGeometry(length + 4, 0.7, 20);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(0, 18.2, distFromCenter + 8.5);
      roof.rotation.x = 0.12;
      standGroup.add(roof);
      disposables.push(roofGeo);
    }

    group.add(standGroup);
  };

  // +Z camera stand pushed cleanly back without overhanging roof so broadcast/stadium cams stay 100% unobstructed
  createStand(126, 48, 0, false);
  createStand(126, 44, Math.PI, true);
  createStand(88, 63, Math.PI / 2, true);
  createStand(88, 63, -Math.PI / 2, true);

  // 8. Four Stadium Floodlight Towers
  const towerGeo = new THREE.CylinderGeometry(0.7, 1.1, 32, 8);
  const lampHeadGeo = new THREE.BoxGeometry(6.5, 3.2, 1.2);
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: timeOfDay === 'night' ? new THREE.Color('#e0f2fe') : new THREE.Color('#fef9c3'),
    emissiveIntensity: timeOfDay === 'night' ? 2.4 : 0.35,
    roughness: 0.2,
  });
  disposables.push(towerGeo, lampHeadGeo, lampMat);

  const cornerPositions: [number, number][] = [
    [-68, -48],
    [68, -48],
    [-68, 48],
    [68, 48],
  ];
  for (const [tx, tz] of cornerPositions) {
    const tower = new THREE.Mesh(towerGeo, roofMat);
    tower.position.set(tx, 16, tz);
    const head = new THREE.Mesh(lampHeadGeo, lampMat);
    head.position.set(tx, 32, tz);
    head.lookAt(0, 0, 0);
    group.add(tower, head);
  }

  // 9. Instanced Spectators (~2,200 spectators filling the 4 stands!)
  const crowdGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.95, 6);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.85,
    metalness: 0.05,
  });
  disposables.push(crowdGeo, crowdMat);

  const crowdBaseMatrices: THREE.Matrix4[] = [];
  const crowdColors: THREE.Color[] = [];
  const homeCol = new THREE.Color(homeColor);
  const awayCol = new THREE.Color(awayColor);
  const neutralCols = [new THREE.Color('#e2e8f0'), new THREE.Color('#334155'), new THREE.Color('#94a3b8')];
  const dummy = new THREE.Object3D();

  const populateStandCrowd = (length: number, dist: number, rotY: number, count: number, biasHome: boolean) => {
    for (let i = 0; i < count; i++) {
      const along = (Math.random() - 0.5) * (length - 4);
      const tier = Math.floor(Math.random() * 3);
      const rowOffset = (Math.random() - 0.5) * 4.2;
      const localX = along;
      const localY = 4.9 + tier * 3.8 + rowOffset * 0.25;
      const localZ = dist + tier * 5.8 + rowOffset;

      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      const wx = localX * cos + localZ * sin;
      const wz = -localX * sin + localZ * cos;

      dummy.position.set(wx, localY, wz);
      dummy.rotation.set(0, rotY + (Math.random() - 0.5) * 0.4, 0);
      const scaleVar = 0.88 + Math.random() * 0.24;
      dummy.scale.set(scaleVar, scaleVar, scaleVar);
      dummy.updateMatrix();
      crowdBaseMatrices.push(dummy.matrix.clone());

      const r = Math.random();
      if (r < 0.45) crowdColors.push(biasHome ? homeCol : awayCol);
      else if (r < 0.65) crowdColors.push(biasHome ? awayCol : homeCol);
      else crowdColors.push(neutralCols[Math.floor(Math.random() * neutralCols.length)]);
    }
  };

  populateStandCrowd(118, 48, 0, 620, true);
  populateStandCrowd(118, 44, Math.PI, 620, true);
  populateStandCrowd(82, 63, Math.PI / 2, 460, false);
  populateStandCrowd(82, 63, -Math.PI / 2, 460, true);

  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdBaseMatrices.length);
  for (let i = 0; i < crowdBaseMatrices.length; i++) {
    crowdMesh.setMatrixAt(i, crowdBaseMatrices[i]);
    crowdMesh.setColorAt(i, crowdColors[i]);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  crowdMesh.frustumCulled = false;
  group.add(crowdMesh);

  return {
    group,
    crowdMesh,
    crowdBaseMatrices,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
