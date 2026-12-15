import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/SoundEngine';
import { STADIUMS } from '../data/stadiums';
import {
  ControllerInputState,
  ControllerSlot,
  MatchHudState,
  MatchMode,
  MatchPhase,
  MatchSettings,
  MatchStats,
  PlayerProfile,
  SetPieceType,
  Team,
} from '../types/game';
import {
  CompactPlayerTuple,
  InputEdgeAction,
  OnlineInputPacket,
  OnlineMatchSnapshot,
} from '../types/multiplayer';
import {
  BALL_RADIUS,
  GOAL_HEIGHT,
  GRAVITY,
  HALF_GOAL_WIDTH,
  HALF_LENGTH,
  HALF_PENALTY_WIDTH,
  HALF_WIDTH,
  PENALTY_AREA_LENGTH,
  PENALTY_SPOT_X,
  PLAYER_RADIUS,
} from './pitchConstants';
import { computeCameraTarget } from './cameraRig';
import { buildPlayerRig, PlayerRig } from './PlayerMesh';
import { buildStadium, BuiltStadium } from './StadiumBuilder';
import { createBallTexture, createShadowDiscTexture } from './textures';

interface PlayerActor {
  id: string;
  team: 'home' | 'away';
  index: number;
  profile: PlayerProfile;
  rig: PlayerRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facing: number; // angle in radians (0 = +Z, PI/2 = +X)
  stamina: number;
  stridePhase: number;
  kickTimer: number;
  tackleTimer: number;
  tackleCooldown: number;
  stunTimer: number;
  diveTimer: number;
  diveDir: number;
  celebrateTimer: number;
}

interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinY: number;
  owner: PlayerActor | null;
  lastTouchTeam: 'home' | 'away' | null;
  lastTouchPlayer: PlayerActor | null;
  pickupCooldown: number;
}

export interface OnlineEngineConfig {
  role: 'host' | 'guest';
  onSendGuestInput?: (packet: OnlineInputPacket) => void;
  onSendHostSnapshot?: (snapshot: OnlineMatchSnapshot) => void;
}

export interface MatchCallbacks {
  onHudUpdate: (hud: MatchHudState) => void;
  onHapticEvent?: (event: string) => void;
}

// Module-scoped math helpers (Zero GC in render loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3();
const _crowdDummyMat = new THREE.Matrix4();
const _crowdPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MatchEngine {
  private container: HTMLElement;
  private homeTeam: Team;
  private awayTeam: Team;
  private settings: MatchSettings;
  private mode: MatchMode;
  private callbacks: MatchCallbacks;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private stadium!: BuiltStadium;

  private ballMesh!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private ball: BallState;

  private players: PlayerActor[] = [];
  private controlledPlayer!: PlayerActor;
  private awayControlledPlayer: PlayerActor | null = null;
  private onlineConfig?: OnlineEngineConfig;

  private awayOnlineInput: ControllerInputState = {
    analog: { x: 0, y: 0 },
    buttons: {
      pass: false,
      shoot: false,
      tackle: false,
      through: false,
      sprint: false,
      switchPlayer: false,
      pause: false,
    },
  };
  private lastGuestInputSeq = 0;
  private awayChargingShot = false;
  private awayShotPower = 0;
  private localTwoPlayerActive = false;

  private guestInputSeq = 0;
  private guestInputTimer = 0;
  private guestPendingActions: InputEdgeAction[] = [];

  private snapshotEmitTimer = 0;
  private snapshotSeq = 0;
  private lastSnapshotSeq = 0;
  private snapshotBuffer: { recvAt: number; snap: OnlineMatchSnapshot }[] = [];

  private keys = new Set<string>();
  private remoteInput: ControllerInputState = {
    analog: { x: 0, y: 0 },
    buttons: {
      pass: false,
      shoot: false,
      tackle: false,
      through: false,
      sprint: false,
      switchPlayer: false,
      pause: false,
    },
  };
  private prevRemoteButtons = { ...this.remoteInput.buttons };
  private awayRemoteInput: ControllerInputState = {
    analog: { x: 0, y: 0 },
    buttons: {
      pass: false,
      shoot: false,
      tackle: false,
      through: false,
      sprint: false,
      switchPlayer: false,
      pause: false,
    },
  };
  private prevAwayRemoteButtons = { ...this.awayRemoteInput.buttons };

  private phase: MatchPhase = 'pre_kickoff';
  private half: 1 | 2 = 1;
  private matchClockSeconds = 0;
  private phaseTimer = 1.6;
  private paused = false;
  private destroyed = false;

  private homeScore = 0;
  private awayScore = 0;
  private bannerText: string | null = 'KICK OFF';
  private bannerSubtext: string | null = '1st Half';
  private setPiece: SetPieceType | null = 'kickoff';
  private setPieceTeam: 'home' | 'away' | null = 'home';
  private setPieceSpot = { x: 0, z: 0 };
  private lastScorer: { name: string; minute: number; team: 'home' | 'away' } | null = null;

  private chargingShot = false;
  private shotPower = 0;
  private crowdExcitement = 0;

  private stats: MatchStats = {
    homePossession: 50,
    awayPossession: 50,
    homeShots: 0,
    awayShots: 0,
    homeShotsOnTarget: 0,
    awayShotsOnTarget: 0,
    homePasses: 0,
    awayPasses: 0,
    homeTackles: 0,
    awayTackles: 0,
    homeCorners: 0,
    awayCorners: 0,
    homeFouls: 0,
    awayFouls: 0,
  };
  private possessionTicksHome = 1;
  private possessionTicksAway = 1;

  private clock = new THREE.Clock();
  private frameId = 0;
  private hudEmitTimer = 0;
  private resizeObserver: ResizeObserver | null = null;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private shadowTex: THREE.CanvasTexture;
  private ballTex!: THREE.CanvasTexture;
  private disposables: { dispose: () => void }[] = [];

  constructor(
    container: HTMLElement,
    homeTeam: Team,
    awayTeam: Team,
    settings: MatchSettings,
    mode: MatchMode,
    callbacks: MatchCallbacks,
    onlineConfig?: OnlineEngineConfig,
  ) {
    this.container = container;
    this.onlineConfig = onlineConfig;
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.settings = settings;
    this.mode = mode;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    const isDay = settings.timeOfDay === 'day';
    const skyColor = new THREE.Color(isDay ? '#7cc4fa' : '#060a14');

    const rect = container.getBoundingClientRect();
    const width = Math.max(2, Math.round(rect.width || container.clientWidth || window.innerWidth));
    const height = Math.max(2, Math.round(rect.height || container.clientHeight || window.innerHeight));
    this.lastViewportW = width;
    this.lastViewportH = height;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = isDay ? 1.08 : 1.16;
    this.renderer.setClearColor(skyColor, 1);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height, false);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(skyColor.getHex(), isDay ? 0.0018 : 0.0026);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.disposables.push(envTex);
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.8, 850);
    this.camera.position.set(0, 26, 45);
    _currentLook.set(0, 0.6, 0);
    this.camera.lookAt(_currentLook);

    this.shadowTex = createShadowDiscTexture();
    this.disposables.push(this.shadowTex);

    this.ball = {
      x: 0,
      y: BALL_RADIUS,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinY: 0,
      owner: null,
      lastTouchTeam: null,
      lastTouchPlayer: null,
      pickupCooldown: 0,
    };

    this.setupLighting();
    this.setupWorld();
    this.setupPlayers();
    this.resetPositionsForKickoff('home');
    this.updateCamera(0.016, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.renderer.render(this.scene, this.camera);

    this.bindEvents();
    soundEngine.setEnabled(settings.soundEnabled);
    soundEngine.startCrowdAmbience();
    if (mode === 'training') {
      this.phase = 'playing';
      this.bannerText = 'TRAINING MODE';
      this.bannerSubtext = 'Free Pitch Practice';
      this.phaseTimer = 2.0;
    }

    this.emitHud();
    this.clock.start();
    this.tick();
  }

  private setupLighting() {
    const isDay = this.settings.timeOfDay === 'day';

    const hemi = new THREE.HemisphereLight(
      isDay ? '#bae6fd' : '#38bdf8',
      isDay ? '#14532d' : '#090d16',
      isDay ? 0.85 : 0.65,
    );
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(isDay ? '#fffbeb' : '#e0f2fe', isDay ? 2.1 : 1.75);
    keyLight.position.set(isDay ? 48 : 35, isDay ? 72 : 58, isDay ? 36 : 42);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 180;
    keyLight.shadow.camera.left = -64;
    keyLight.shadow.camera.right = 64;
    keyLight.shadow.camera.top = 46;
    keyLight.shadow.camera.bottom = -46;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(isDay ? '#e0f2fe' : '#93c5fd', isDay ? 0.55 : 0.85);
    rimLight.position.set(-45, 38, -42);
    this.scene.add(rimLight);
  }

  private setupWorld() {
    const stadiumCfg = STADIUMS.find((s) => s.id === this.settings.stadiumId) ?? STADIUMS[0];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.stadium = buildStadium(
      stadiumCfg,
      this.settings.timeOfDay,
      this.homeTeam.homeKit.primary,
      this.awayTeam.awayKit.primary,
      maxAniso,
    );
    this.scene.add(this.stadium.group);

    // 3D Match Ball
    this.ballTex = createBallTexture(maxAniso);
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.35,
      metalness: 0.08,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);

    const ballShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const ballShadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    this.ballShadow = new THREE.Mesh(ballShadowGeo, ballShadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.025;
    this.scene.add(this.ballShadow);

    this.disposables.push(this.ballTex, ballGeo, ballMat, ballShadowGeo, ballShadowMat);
  }

  private setupPlayers() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Home team (always attacks +X)
    this.homeTeam.players.forEach((profile, index) => {
      const rig = buildPlayerRig(profile, this.homeTeam.homeKit, 'home', this.shadowTex, maxAniso);
      this.scene.add(rig.root);
      this.players.push({
        id: `home_${index}`,
        team: 'home',
        index,
        profile,
        rig,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        facing: Math.PI / 2,
        stamina: 100,
        stridePhase: Math.random() * Math.PI * 2,
        kickTimer: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        diveTimer: 0,
        diveDir: 0,
        celebrateTimer: 0,
      });
    });

    // Away team (attacks -X). In training mode, only spawn Away GK!
    this.awayTeam.players.forEach((profile, index) => {
      if (this.mode === 'training' && profile.role !== 'GK') return;
      const useAwayKit =
        this.homeTeam.id === this.awayTeam.id ||
        this.homeTeam.homeKit.primary === this.awayTeam.homeKit.primary;
      const kit = useAwayKit ? this.awayTeam.awayKit : this.awayTeam.homeKit;
      const rig = buildPlayerRig(profile, kit, 'away', this.shadowTex, maxAniso);
      this.scene.add(rig.root);
      this.players.push({
        id: `away_${index}`,
        team: 'away',
        index,
        profile,
        rig,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        facing: -Math.PI / 2,
        stamina: 100,
        stridePhase: Math.random() * Math.PI * 2,
        kickTimer: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        diveTimer: 0,
        diveDir: 0,
        celebrateTimer: 0,
      });
    });

    // Default controlled player: Home Striker (#9) (or Away Striker on Guest mirror)
    const homeSt =
      this.players.find((p) => p.team === 'home' && p.profile.number === 9) ?? this.players[10] ?? this.players[0];
    const awaySt =
      this.players.find((p) => p.team === 'away' && p.profile.number === 9) ??
      this.players[this.players.length - 1] ??
      null;

    if (this.onlineConfig?.role === 'guest') {
      this.controlledPlayer = awaySt ?? homeSt;
      this.setActivePlayer(this.controlledPlayer);
    } else {
      this.controlledPlayer = homeSt;
      this.setActivePlayer(this.controlledPlayer);
      if (this.isHumanAwayEnabled && awaySt) {
        this.setAwayActivePlayer(awaySt);
      }
    }
  }

  private get isHumanAwayEnabled(): boolean {
    return (
      this.mode !== 'training' &&
      (this.onlineConfig?.role === 'host' || this.localTwoPlayerActive)
    );
  }

  public setRemoteAwayActive(active: boolean) {
    if (this.onlineConfig || this.mode === 'training') return;
    if (this.localTwoPlayerActive === active) return;
    this.localTwoPlayerActive = active;

    if (active) {
      const awayTarget =
        this.awayControlledPlayer ??
        this.players.find((p) => p.team === 'away' && p.profile.number === 9) ??
        this.players.find((p) => p.team === 'away' && p.profile.role !== 'GK') ??
        null;
      if (awayTarget) {
        this.setAwayActivePlayer(awayTarget);
      }
    } else {
      if (this.awayControlledPlayer) {
        this.awayControlledPlayer.rig.selectionRing.visible = false;
        this.awayControlledPlayer.rig.overheadMarker.visible = false;
        this.awayControlledPlayer = null;
      }
      this.awayChargingShot = false;
      this.awayShotPower = 0;
      this.awayRemoteInput = {
        analog: { x: 0, y: 0 },
        buttons: {
          pass: false,
          shoot: false,
          tackle: false,
          through: false,
          sprint: false,
          switchPlayer: false,
          pause: false,
        },
      };
      this.prevAwayRemoteButtons = { ...this.awayRemoteInput.buttons };
    }
  }

  private setActivePlayer(player: PlayerActor) {
    if (this.controlledPlayer) {
      this.controlledPlayer.rig.selectionRing.visible = false;
      this.controlledPlayer.rig.overheadMarker.visible = false;
    }
    this.controlledPlayer = player;
    player.rig.selectionRing.visible = true;
    player.rig.overheadMarker.visible = true;
  }

  private setAwayActivePlayer(player: PlayerActor) {
    if (this.awayControlledPlayer) {
      this.awayControlledPlayer.rig.selectionRing.visible = false;
      this.awayControlledPlayer.rig.overheadMarker.visible = false;
    }
    this.awayControlledPlayer = player;
    player.rig.selectionRing.visible = true;
    player.rig.overheadMarker.visible = true;
  }

  private getFormationPosition(p: PlayerActor, ballX: number, ballZ: number): { tx: number; tz: number } {
    const isHome = p.team === 'home';
    const dir = isHome ? 1 : -1;

    if (p.profile.role === 'GK') {
      const goalLineX = isHome ? -HALF_LENGTH + 1.6 : HALF_LENGTH - 1.6;
      const ballDist = Math.abs(ballX - goalLineX);
      const stepOut = ballDist < 22 ? Math.min(3.5, (22 - ballDist) * 0.2) : 0;
      return {
        tx: goalLineX + dir * stepOut,
        tz: THREE.MathUtils.clamp(ballZ * 0.28, -3.4, 3.4),
      };
    }

    // Anchor in own half -> shift dynamically with ball position
    const baseSideX = (p.profile.anchorZ - 0.5) * (HALF_LENGTH * 1.35) * dir;
    const baseZ = p.profile.anchorX * (HALF_WIDTH * 0.85);

    const hasPossession = this.ball.owner?.team === p.team;
    const attackPush = hasPossession ? 12 * dir : -7 * dir;
    const shiftX = ballX * 0.48 + attackPush;
    const shiftZ = ballZ * 0.36;

    return {
      tx: THREE.MathUtils.clamp(baseSideX + shiftX, -HALF_LENGTH + 4, HALF_LENGTH - 4),
      tz: THREE.MathUtils.clamp(baseZ + shiftZ, -HALF_WIDTH + 2.5, HALF_WIDTH - 2.5),
    };
  }

  private resetPositionsForKickoff(kickoffTeam: 'home' | 'away') {
    this.ball.x = 0;
    this.ball.y = BALL_RADIUS;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.spinY = 0;
    this.ball.owner = null;
    this.ball.pickupCooldown = 0;

    for (const p of this.players) {
      const isHome = p.team === 'home';
      const dir = isHome ? 1 : -1;
      if (p.profile.role === 'GK') {
        p.x = -dir * (HALF_LENGTH - 1.6);
        p.z = 0;
      } else {
        // Keep everyone in their own half
        const ownHalfX = -dir * (4.5 + (1 - p.profile.anchorZ) * 40);
        p.x = THREE.MathUtils.clamp(ownHalfX, -HALF_LENGTH + 4, HALF_LENGTH - 4);
        p.z = p.profile.anchorX * (HALF_WIDTH * 0.8);
      }
      p.vx = 0;
      p.vz = 0;
      p.y = 0;
      p.facing = isHome ? Math.PI / 2 : -Math.PI / 2;
      p.tackleTimer = 0;
      p.stunTimer = 0;
      p.diveTimer = 0;
      p.celebrateTimer = 0;

      if (p.profile.number === 9 && p.team === kickoffTeam) {
        p.x = isHome ? -0.9 : 0.9;
        p.z = 0;
      }
    }

    if (this.onlineConfig?.role === 'guest') {
      const awayStriker = this.players.find((p) => p.team === 'away' && p.profile.number === 9);
      if (awayStriker) this.setActivePlayer(awayStriker);
    } else {
      const homeStriker = this.players.find((p) => p.team === 'home' && p.profile.number === 9);
      if (homeStriker) this.setActivePlayer(homeStriker);
      if (this.isHumanAwayEnabled) {
        const awayStriker = this.players.find((p) => p.team === 'away' && p.profile.number === 9);
        if (awayStriker) this.setAwayActivePlayer(awayStriker);
      }
    }
  }

  private bindEvents() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.container);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextRestored = () => {
    if (this.destroyed) return;
    this.lastViewportW = 0;
    this.lastViewportH = 0;
    this.handleResize();
  };

  private handleResize = () => {
    if (this.destroyed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.round(rect.width || this.container.clientWidth || window.innerWidth);
    const height = Math.round(rect.height || this.container.clientHeight || window.innerHeight);

    if (width < 2 || height < 2) return;
    if (width === this.lastViewportW && height === this.lastViewportH) return;

    this.lastViewportW = width;
    this.lastViewportH = height;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (this.paused || wasDown) return;

    if (this.onlineConfig?.role === 'guest') {
      if (code === 'KeyQ') this.queueGuestEdgeAction('switchPlayer');
      if (code === 'KeyJ') this.queueGuestEdgeAction('pass');
      if (code === 'KeyL') this.queueGuestEdgeAction('through');
      if (code === 'KeyK') this.queueGuestEdgeAction('shoot_start');
      if (code === 'Space') this.queueGuestEdgeAction('tackle');
      return;
    }

    if (code === 'KeyQ') this.actionSwitchPlayer('home');
    if (code === 'KeyJ') this.actionPass('ground', 'home');
    if (code === 'KeyL') this.actionPass('through', 'home');
    if (code === 'KeyK') this.beginChargeShot('home');
    if (code === 'Space') this.actionSlideTackle('home');
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'KeyK') {
      if (this.onlineConfig?.role === 'guest') {
        this.queueGuestEdgeAction('shoot_release');
      } else if (this.chargingShot) {
        this.releaseShot('home');
      }
    }
  };

  public applyRemoteInput(input: ControllerInputState, slot: ControllerSlot = 1) {
    if (slot === 2) {
      if (this.onlineConfig || this.mode === 'training') return;
      if (!this.localTwoPlayerActive) {
        this.setRemoteAwayActive(true);
      }
      this.awayRemoteInput = input;

      if (this.paused) {
        this.prevAwayRemoteButtons = { ...input.buttons };
        return;
      }

      if (input.buttons.switchPlayer && !this.prevAwayRemoteButtons.switchPlayer) {
        this.actionSwitchPlayer('away');
      }
      if (input.buttons.pass && !this.prevAwayRemoteButtons.pass) {
        this.actionPass('ground', 'away');
      }
      if (input.buttons.through && !this.prevAwayRemoteButtons.through) {
        this.actionPass('through', 'away');
      }
      if (input.buttons.tackle && !this.prevAwayRemoteButtons.tackle) {
        this.actionSlideTackle('away');
      }
      if (input.buttons.shoot && !this.prevAwayRemoteButtons.shoot) {
        this.beginChargeShot('away');
      } else if (
        !input.buttons.shoot &&
        this.prevAwayRemoteButtons.shoot &&
        this.awayChargingShot
      ) {
        this.releaseShot('away');
      }

      this.prevAwayRemoteButtons = { ...input.buttons };
      return;
    }

    this.remoteInput = input;

    if (this.paused) {
      this.prevRemoteButtons = { ...input.buttons };
      return;
    }

    if (this.onlineConfig?.role === 'guest') {
      if (input.buttons.switchPlayer && !this.prevRemoteButtons.switchPlayer) {
        this.queueGuestEdgeAction('switchPlayer');
      }
      if (input.buttons.pass && !this.prevRemoteButtons.pass) {
        this.queueGuestEdgeAction('pass');
      }
      if (input.buttons.through && !this.prevRemoteButtons.through) {
        this.queueGuestEdgeAction('through');
      }
      if (input.buttons.tackle && !this.prevRemoteButtons.tackle) {
        this.queueGuestEdgeAction('tackle');
      }
      if (input.buttons.shoot && !this.prevRemoteButtons.shoot) {
        this.queueGuestEdgeAction('shoot_start');
      } else if (!input.buttons.shoot && this.prevRemoteButtons.shoot) {
        this.queueGuestEdgeAction('shoot_release');
      }
      this.prevRemoteButtons = { ...input.buttons };
      return;
    }

    if (input.buttons.switchPlayer && !this.prevRemoteButtons.switchPlayer) {
      this.actionSwitchPlayer('home');
    }
    if (input.buttons.pass && !this.prevRemoteButtons.pass) {
      this.actionPass('ground', 'home');
    }
    if (input.buttons.through && !this.prevRemoteButtons.through) {
      this.actionPass('through', 'home');
    }
    if (input.buttons.tackle && !this.prevRemoteButtons.tackle) {
      this.actionSlideTackle('home');
    }
    if (input.buttons.shoot && !this.prevRemoteButtons.shoot) {
      this.beginChargeShot('home');
    } else if (!input.buttons.shoot && this.prevRemoteButtons.shoot && this.chargingShot) {
      this.releaseShot('home');
    }

    this.prevRemoteButtons = { ...input.buttons };
  }

  private queueGuestEdgeAction(action: InputEdgeAction) {
    this.guestPendingActions.push(action);
    this.flushGuestInputPacket();
  }

  private flushGuestInputPacket() {
    if (this.onlineConfig?.role !== 'guest' || !this.onlineConfig.onSendGuestInput) return;
    const { mx, mz, sprinting } = this.getMoveVector('home');
    const pkt: OnlineInputPacket = {
      seq: ++this.guestInputSeq,
      ts: Date.now(),
      analog: { x: Math.round(mx * 100) / 100, y: Math.round(mz * 100) / 100 },
      buttons: {
        pass: this.keys.has('KeyJ') || this.remoteInput.buttons.pass,
        shoot: this.keys.has('KeyK') || this.remoteInput.buttons.shoot,
        tackle: this.keys.has('Space') || this.remoteInput.buttons.tackle,
        through: this.keys.has('KeyL') || this.remoteInput.buttons.through,
        sprint: sprinting,
        switchPlayer: this.keys.has('KeyQ') || this.remoteInput.buttons.switchPlayer,
        pause: false,
      },
      actions: this.guestPendingActions.splice(0),
    };
    this.onlineConfig.onSendGuestInput(pkt);
  }

  public applyGuestOnlineInput(pkt: OnlineInputPacket) {
    if (this.onlineConfig?.role !== 'host') return;
    if (pkt.seq <= this.lastGuestInputSeq) return;
    this.lastGuestInputSeq = pkt.seq;
    this.awayOnlineInput = {
      analog: pkt.analog,
      buttons: pkt.buttons,
    };

    if (this.paused) return;
    for (const act of pkt.actions) {
      if (act === 'switchPlayer') this.actionSwitchPlayer('away');
      else if (act === 'pass') this.actionPass('ground', 'away');
      else if (act === 'through') this.actionPass('through', 'away');
      else if (act === 'tackle') this.actionSlideTackle('away');
      else if (act === 'shoot_start') this.beginChargeShot('away');
      else if (act === 'shoot_release' && this.awayChargingShot) this.releaseShot('away');
    }
  }

  public applyOnlineSnapshot(snap: OnlineMatchSnapshot) {
    if (this.onlineConfig?.role !== 'guest') return;
    if (snap.seq <= this.lastSnapshotSeq) return;
    this.lastSnapshotSeq = snap.seq;

    const prevPhase = this.phase;
    const prevTotalGoals = this.homeScore + this.awayScore;

    this.phase = snap.phase;
    this.half = snap.half;
    this.matchClockSeconds = snap.clock;
    this.homeScore = snap.homeScore;
    this.awayScore = snap.awayScore;
    this.bannerText = snap.bannerText;
    this.bannerSubtext = snap.bannerSubtext;
    this.setPiece = snap.setPiece;
    this.setPieceTeam = snap.setPieceTeam;
    this.shotPower = snap.shotPowerAway;
    this.crowdExcitement = snap.crowdExcitement;
    this.paused = snap.paused;
    if (snap.stats) this.stats = snap.stats;
    if (snap.lastScorer !== undefined) this.lastScorer = snap.lastScorer;

    // Trigger synchronized sound effects on Guest
    const nextTotalGoals = snap.homeScore + snap.awayScore;
    if (nextTotalGoals > prevTotalGoals) {
      soundEngine.playWhistle('short');
      soundEngine.playGoalRoar();
      this.callbacks.onHapticEvent?.('goal');
    } else if (prevPhase !== snap.phase) {
      if (snap.phase === 'halftime') soundEngine.playWhistle('double');
      else if (snap.phase === 'fulltime') soundEngine.playWhistle('fulltime');
      else if (snap.phase === 'playing' || snap.phase === 'set_piece_prep') {
        soundEngine.playWhistle('short');
      }
    }

    this.snapshotBuffer.push({ recvAt: performance.now(), snap });
    if (this.snapshotBuffer.length > 12) {
      this.snapshotBuffer.shift();
    }
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    soundEngine.setEnabled(!paused && this.settings.soundEnabled);
  }

  public updateSettings(next: MatchSettings) {
    this.settings = next;
    soundEngine.setEnabled(!this.paused && next.soundEnabled);
    this.renderer.toneMappingExposure = next.timeOfDay === 'day' ? 1.08 : 1.16;
  }

  public resumeSecondHalf() {
    if (this.onlineConfig?.role === 'guest') return;
    if (this.phase !== 'halftime') return;
    this.half = 2;
    this.matchClockSeconds = 2700;
    this.phase = 'pre_kickoff';
    this.phaseTimer = 1.6;
    this.setPiece = 'kickoff';
    this.setPieceTeam = 'away';
    this.bannerText = '2ND HALF';
    this.bannerSubtext = 'Kick Off';
    this.resetPositionsForKickoff('away');
    soundEngine.playWhistle('short');
    this.emitHud();
    this.emitOnlineSnapshot(true);
  }

  private getMoveVector(team: 'home' | 'away' = 'home'): { mx: number; mz: number; sprinting: boolean } {
    if (team === 'away') {
      const source =
        this.onlineConfig?.role === 'host'
          ? this.awayOnlineInput
          : this.localTwoPlayerActive
            ? this.awayRemoteInput
            : null;
      if (!source) {
        return { mx: 0, mz: 0, sprinting: false };
      }
      let mx = source.analog.x;
      let mz = source.analog.y;
      const mag = Math.hypot(mx, mz);
      if (mag > 1) {
        mx /= mag;
        mz /= mag;
      }
      return { mx, mz, sprinting: source.buttons.sprint };
    }

    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    // Merge remote analog stick if outside deadzone
    const ax = this.remoteInput.analog.x;
    const ay = this.remoteInput.analog.y;
    if (Math.hypot(ax, ay) > 0.14) {
      mx = ax;
      mz = ay;
    }

    const mag = Math.hypot(mx, mz);
    if (mag > 1) {
      mx /= mag;
      mz /= mag;
    }

    const sprinting =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.remoteInput.buttons.sprint;

    return { mx, mz, sprinting };
  }

  private getTeamActor(team: 'home' | 'away'): PlayerActor {
    if (team === 'away' && this.awayControlledPlayer) return this.awayControlledPlayer;
    return this.controlledPlayer;
  }

  private setTeamActor(team: 'home' | 'away', player: PlayerActor) {
    if (team === 'away') {
      if (this.isHumanAwayEnabled) this.setAwayActivePlayer(player);
    } else {
      this.setActivePlayer(player);
    }
  }

  private actionSwitchPlayer(team: 'home' | 'away' = 'home') {
    if (this.phase !== 'playing' && this.phase !== 'set_piece_prep') return;
    if (this.ball.owner?.team === team) return;

    const current = this.getTeamActor(team);
    let best: PlayerActor | null = null;
    let bestScore = Infinity;

    for (const p of this.players) {
      if (p.team !== team || p === current || p.profile.role === 'GK') continue;
      const dist = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
      if (dist < bestScore) {
        bestScore = dist;
        best = p;
      }
    }
    if (best) this.setTeamActor(team, best);
  }

  private beginChargeShot(team: 'home' | 'away' = 'home') {
    if (this.phase !== 'playing' && this.phase !== 'set_piece_prep') return;
    const p = this.getTeamActor(team);
    const distToBall = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
    if (this.ball.owner === p || distToBall < 2.3) {
      if (team === 'away') {
        this.awayChargingShot = true;
        this.awayShotPower = 0.2;
      } else {
        this.chargingShot = true;
        this.shotPower = 0.2;
      }
    } else {
      this.actionTackleOrPress(team);
    }
  }

  private releaseShot(team: 'home' | 'away' = 'home') {
    const rawPower = team === 'away' ? this.awayShotPower : this.shotPower;
    if (team === 'away') {
      this.awayChargingShot = false;
      this.awayShotPower = 0;
    } else {
      this.chargingShot = false;
      this.shotPower = 0;
    }
    const power = THREE.MathUtils.clamp(rawPower, 0.25, 1.0);

    const p = this.getTeamActor(team);
    const distToBall = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
    if (this.ball.owner !== p && distToBall > 2.6) return;

    this.executeShot(p, power);
  }

  private executeShot(shooter: PlayerActor, power: number) {
    const isHome = shooter.team === 'home';
    const isHuman =
      (isHome && shooter === this.controlledPlayer) ||
      (!isHome && this.isHumanAwayEnabled && shooter === this.awayControlledPlayer);
    const targetGoalX = isHome ? HALF_LENGTH : -HALF_LENGTH;
    const { mx, mz } = isHuman ? this.getMoveVector(shooter.team) : { mx: 0, mz: 0 };

    // Aim toward corners using Z input
    let aimZ = isHuman ? mz * 3.1 : (Math.random() - 0.5) * 5.2;
    if (isHuman && Math.abs(mz) < 0.1) {
      aimZ = (Math.random() - 0.5) * 3.4;
    }

    const dx = targetGoalX - this.ball.x;
    const dz = aimZ - this.ball.z;
    const dist = Math.max(1, Math.hypot(dx, dz));
    const speed = 22 + power * 18 + (shooter.profile.shooting - 75) * 0.15;

    this.ball.owner = null;
    this.ball.pickupCooldown = 0.24;
    this.ball.lastTouchTeam = shooter.team;
    this.ball.lastTouchPlayer = shooter;
    this.ball.vx = (dx / dist) * speed + mx * 2;
    this.ball.vz = (dz / dist) * speed;
    const isHeader = this.ball.y > 1.15;
    this.ball.vy = isHeader ? 2.5 + power * 3.2 : 3.2 + power * 6.8;
    this.ball.spinY = (dz / dist) * 4.5;

    shooter.kickTimer = 0.35;
    shooter.facing = Math.atan2(dx, dz);

    if (isHome) this.stats.homeShots++;
    else this.stats.awayShots++;

    if (Math.abs(aimZ) < HALF_GOAL_WIDTH + 0.6) {
      if (isHome) this.stats.homeShotsOnTarget++;
      else this.stats.awayShotsOnTarget++;
    }

    if (this.phase === 'set_piece_prep' && this.setPiece === 'penalty') {
      this.phase = 'playing';
      this.setPiece = null;
      this.bannerText = null;
    }

    soundEngine.playKick(power);
    this.callbacks.onHapticEvent?.('kick');
  }

  private actionPass(kind: 'ground' | 'through', team: 'home' | 'away' = 'home') {
    if (this.phase !== 'playing' && this.phase !== 'set_piece_prep') return;
    const p = this.getTeamActor(team);
    const distToBall = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);

    if (this.ball.owner !== p && distToBall > 2.4) {
      this.actionTackleOrPress(team);
      return;
    }

    const { mx, mz } = this.getMoveVector(team);
    const aimX = Math.abs(mx) > 0.1 || Math.abs(mz) > 0.1 ? mx : Math.sin(p.facing);
    const aimZ = Math.abs(mx) > 0.1 || Math.abs(mz) > 0.1 ? mz : Math.cos(p.facing);

    let bestMate: PlayerActor | null = null;
    let bestScore = -Infinity;

    for (const mate of this.players) {
      if (mate.team !== p.team || mate === p) continue;
      const toX = mate.x - p.x;
      const toZ = mate.z - p.z;
      const d = Math.hypot(toX, toZ);
      if (d < 2 || d > 58) continue;

      const dot = (toX / d) * aimX + (toZ / d) * aimZ;
      const score = dot * 3.0 - d * 0.035;
      if (score > bestScore) {
        bestScore = score;
        bestMate = mate;
      }
    }

    this.executePass(p, bestMate, aimX, aimZ, kind);
  }

  private executePass(
    passer: PlayerActor,
    targetMate: PlayerActor | null,
    fallbackX: number,
    fallbackZ: number,
    kind: 'ground' | 'through',
  ) {
    let tx = passer.x + fallbackX * 16;
    let tz = passer.z + fallbackZ * 16;

    if (targetMate) {
      const leadFactor = kind === 'through' ? 0.65 : 0.25;
      tx = targetMate.x + targetMate.vx * leadFactor + (kind === 'through' ? (passer.team === 'home' ? 4.5 : -4.5) : 0);
      tz = targetMate.z + targetMate.vz * leadFactor;
    }

    const dx = tx - this.ball.x;
    const dz = tz - this.ball.z;
    const dist = Math.max(1, Math.hypot(dx, dz));

    const speed = kind === 'through' ? THREE.MathUtils.clamp(dist * 0.92, 16, 29) : THREE.MathUtils.clamp(dist * 1.15, 13, 25);

    this.ball.owner = null;
    this.ball.pickupCooldown = 0.22;
    this.ball.lastTouchTeam = passer.team;
    this.ball.lastTouchPlayer = passer;
    this.ball.vx = (dx / dist) * speed;
    this.ball.vz = (dz / dist) * speed;
    this.ball.vy = kind === 'through' ? Math.min(9.5, 4.2 + dist * 0.16) : 1.1;

    passer.kickTimer = 0.28;
    passer.facing = Math.atan2(dx, dz);

    if (passer.team === 'home') {
      this.stats.homePasses++;
      if (targetMate && targetMate.profile.role !== 'GK') {
        this.setActivePlayer(targetMate);
      }
    } else {
      this.stats.awayPasses++;
      if (this.isHumanAwayEnabled && targetMate && targetMate.profile.role !== 'GK') {
        this.setAwayActivePlayer(targetMate);
      }
    }

    if (this.phase === 'set_piece_prep') {
      this.phase = 'playing';
      this.setPiece = null;
      this.bannerText = null;
    }

    soundEngine.playKick(kind === 'through' ? 0.65 : 0.4);
  }

  private actionTackleOrPress(team: 'home' | 'away' = 'home') {
    const p = this.getTeamActor(team);
    if (p.tackleCooldown > 0 || p.stunTimer > 0) return;
    const dx = this.ball.x - p.x;
    const dz = this.ball.z - p.z;
    const d = Math.max(0.5, Math.hypot(dx, dz));
    if (d < 3.2) {
      p.vx = (dx / d) * 9.5;
      p.vz = (dz / d) * 9.5;
      p.facing = Math.atan2(dx, dz);
    }
  }

  private actionSlideTackle(team: 'home' | 'away' = 'home') {
    if (this.phase !== 'playing') return;
    const p = this.getTeamActor(team);
    if (p.tackleTimer > 0 || p.tackleCooldown > 0 || p.stunTimer > 0) return;
    if (this.ball.owner === p) return;

    const { mx, mz } = this.getMoveVector(team);
    const dirX = Math.abs(mx) > 0.1 || Math.abs(mz) > 0.1 ? mx : Math.sin(p.facing);
    const dirZ = Math.abs(mx) > 0.1 || Math.abs(mz) > 0.1 ? mz : Math.cos(p.facing);
    const mag = Math.max(0.01, Math.hypot(dirX, dirZ));

    p.vx = (dirX / mag) * 13.5;
    p.vz = (dirZ / mag) * 13.5;
    p.facing = Math.atan2(p.vx, p.vz);
    p.tackleTimer = 0.45;
    p.tackleCooldown = 1.05;
    if (team === 'home') this.stats.homeTackles++;
    else this.stats.awayTackles++;
  }

  private tick = () => {
    if (this.destroyed) return;
    const rawDelta = this.clock.getDelta();
    const dt = Math.min(rawDelta, 0.05);

    if (this.onlineConfig?.role === 'guest') {
      this.updateGuestInterpolation(dt);
      if (!this.paused) {
        this.guestInputTimer += dt;
        if (this.guestInputTimer >= 0.033) {
          this.guestInputTimer = 0;
          this.flushGuestInputPacket();
        }
      }
    } else {
      const prevPhase = this.phase;
      const prevGoals = this.homeScore + this.awayScore;

      if (!this.paused) {
        this.updateGame(dt);
      }

      if (this.onlineConfig?.role === 'host') {
        const urgent = prevPhase !== this.phase || prevGoals !== this.homeScore + this.awayScore;
        this.snapshotEmitTimer += dt;
        if (urgent || this.snapshotEmitTimer >= 0.05) {
          this.snapshotEmitTimer = 0;
          this.emitOnlineSnapshot(urgent);
        }
      }
    }

    this.updateCamera(dt);
    this.updateCrowdAnimation();
    this.renderer.render(this.scene, this.camera);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateGuestInterpolation(dt: number) {
    if (this.snapshotBuffer.length === 0) {
      this.syncVisualRigs(dt);
      return;
    }

    const renderTs = performance.now() - 65;
    let prev = this.snapshotBuffer[0];
    let next = this.snapshotBuffer[this.snapshotBuffer.length - 1];

    if (renderTs <= prev.recvAt) {
      next = prev;
    } else if (renderTs >= next.recvAt) {
      prev = next;
    } else {
      for (let i = 0; i < this.snapshotBuffer.length - 1; i++) {
        const a = this.snapshotBuffer[i];
        const b = this.snapshotBuffer[i + 1];
        if (a.recvAt <= renderTs && renderTs <= b.recvAt) {
          prev = a;
          next = b;
          break;
        }
      }
    }

    const span = Math.max(1, next.recvAt - prev.recvAt);
    const alpha = prev === next ? 1 : THREE.MathUtils.clamp((renderTs - prev.recvAt) / span, 0, 1);
    const extrapDt =
      prev === next ? THREE.MathUtils.clamp((renderTs - next.recvAt) / 1000, 0, 0.055) : 0;

    // Interpolate ball
    const ba = prev.snap.ball;
    const bb = next.snap.ball;
    this.ball.x = THREE.MathUtils.lerp(ba[0], bb[0], alpha) + bb[3] * extrapDt;
    this.ball.y = THREE.MathUtils.lerp(ba[1], bb[1], alpha);
    this.ball.z = THREE.MathUtils.lerp(ba[2], bb[2], alpha) + bb[5] * extrapDt;
    this.ball.vx = bb[3];
    this.ball.vy = bb[4];
    this.ball.vz = bb[5];
    this.ball.owner = bb[6] >= 0 && this.players[bb[6]] ? this.players[bb[6]] : null;
    this.syncBallMesh();

    // Interpolate all 22 players
    const count = Math.min(this.players.length, next.snap.players.length);
    for (let i = 0; i < count; i++) {
      const p = this.players[i];
      const pa: CompactPlayerTuple = prev.snap.players[i] ?? next.snap.players[i];
      const pb: CompactPlayerTuple = next.snap.players[i];

      p.x = THREE.MathUtils.lerp(pa[0], pb[0], alpha) + pb[2] * extrapDt;
      p.z = THREE.MathUtils.lerp(pa[1], pb[1], alpha) + pb[3] * extrapDt;
      p.vx = pb[2];
      p.vz = pb[3];
      p.facing = this.lerpAngle(pa[4], pb[4], alpha);
      p.stamina = THREE.MathUtils.lerp(pa[5], pb[5], alpha);

      const flags = pb[6];
      p.kickTimer = flags & 1 ? 0.25 : 0;
      p.tackleTimer = flags & 2 ? 0.3 : 0;
      p.diveTimer = flags & 4 ? 0.35 : 0;
      p.stunTimer = flags & 8 ? 0.4 : 0;
      p.celebrateTimer = flags & 16 ? 0.5 : 0;
    }

    const activeIdx = next.snap.awayCtrlIdx;
    if (this.players[activeIdx] && this.players[activeIdx] !== this.controlledPlayer) {
      this.setActivePlayer(this.players[activeIdx]);
    }

    this.syncVisualRigs(dt);
  }

  private emitOnlineSnapshot(includeStats: boolean) {
    if (this.onlineConfig?.role !== 'host' || !this.onlineConfig.onSendHostSnapshot) return;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const ownerIdx = this.ball.owner ? this.players.indexOf(this.ball.owner) : -1;
    const homeCtrlIdx = Math.max(0, this.players.indexOf(this.controlledPlayer));
    const awayCtrlIdx = this.awayControlledPlayer
      ? Math.max(0, this.players.indexOf(this.awayControlledPlayer))
      : homeCtrlIdx;

    const seq = ++this.snapshotSeq;
    const playerTuples: CompactPlayerTuple[] = this.players.map((p) => {
      let flags = 0;
      if (p.kickTimer > 0) flags |= 1;
      if (p.tackleTimer > 0) flags |= 2;
      if (p.diveTimer > 0) flags |= 4;
      if (p.stunTimer > 0) flags |= 8;
      if (p.celebrateTimer > 0) flags |= 16;
      return [
        r2(p.x),
        r2(p.z),
        r2(p.vx),
        r2(p.vz),
        r2(p.facing),
        Math.round(p.stamina),
        flags,
      ];
    });

    const snap: OnlineMatchSnapshot = {
      seq,
      ts: Date.now(),
      phase: this.phase,
      half: this.half,
      clock: r2(this.matchClockSeconds),
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      setPiece: this.setPiece,
      setPieceTeam: this.setPieceTeam,
      shotPowerHome: r2(this.shotPower),
      shotPowerAway: r2(this.awayShotPower),
      crowdExcitement: r2(this.crowdExcitement),
      paused: this.paused,
      homeCtrlIdx,
      awayCtrlIdx,
      ball: [
        r2(this.ball.x),
        r2(this.ball.y),
        r2(this.ball.z),
        r2(this.ball.vx),
        r2(this.ball.vy),
        r2(this.ball.vz),
        ownerIdx,
      ],
      players: playerTuples,
      stats: includeStats || seq % 15 === 0 ? { ...this.stats } : undefined,
      lastScorer: includeStats ? this.lastScorer : undefined,
    };

    this.onlineConfig.onSendHostSnapshot(snap);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateGame(dt: number) {
    if (this.crowdExcitement > 0) {
      this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.4);
    }

    if (this.chargingShot) {
      this.shotPower = Math.min(1, this.shotPower + dt * 1.45);
    }
    if (this.awayChargingShot) {
      this.awayShotPower = Math.min(1, this.awayShotPower + dt * 1.45);
    }

    // Match phase timers
    if (this.phase === 'pre_kickoff') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'playing';
        this.bannerText = null;
        this.bannerSubtext = null;
        this.setPiece = null;
        soundEngine.playWhistle('short');
        // If away kickoff, AI kicks off immediately
        if (this.setPieceTeam === 'away') {
          const awaySt = this.players.find((p) => p.team === 'away' && p.profile.number === 9);
          if (awaySt) {
            this.ball.owner = awaySt;
          }
        }
      }
      this.syncVisualRigs(dt);
      return;
    }

    if (this.phase === 'goal_celebration') {
      this.phaseTimer -= dt;
      this.updateBallPhysics(dt, false);
      this.syncVisualRigs(dt);
      if (this.phaseTimer <= 0) {
        const concededTeam: 'home' | 'away' = this.lastScorer?.team === 'home' ? 'away' : 'home';
        this.phase = 'pre_kickoff';
        this.phaseTimer = 1.4;
        this.setPiece = 'kickoff';
        this.setPieceTeam = concededTeam;
        this.bannerText = 'KICK OFF';
        this.bannerSubtext = concededTeam === 'home' ? this.homeTeam.name : this.awayTeam.name;
        this.resetPositionsForKickoff(concededTeam);
      }
      return;
    }

    if (this.phase === 'set_piece_prep') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const isHumanPenalty =
          this.setPiece === 'penalty' &&
          (this.setPieceTeam === 'home' ||
            (this.setPieceTeam === 'away' && this.isHumanAwayEnabled));
        if (isHumanPenalty) {
          if (this.phaseTimer < -5.0) {
            const taker = this.getTeamActor(this.setPieceTeam ?? 'home');
            this.executeShot(taker, 0.72);
          }
        } else {
          this.executeSetPieceResume();
        }
      }
      this.syncVisualRigs(dt);
      return;
    }

    if (this.phase === 'halftime' || this.phase === 'fulltime') {
      this.syncVisualRigs(dt);
      return;
    }

    // Playing phase: advance match clock
    if (this.mode === 'kickoff') {
      if (this.bannerText && this.phaseTimer > 0) {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.bannerText = null;
          this.bannerSubtext = null;
        }
      }

      const realDurationSec = this.settings.durationMinutes * 60;
      const clockRate = 5400 / realDurationSec; // 90 match minutes = 5400 match seconds
      this.matchClockSeconds += dt * clockRate;

      if (this.half === 1 && this.matchClockSeconds >= 2700) {
        this.matchClockSeconds = 2700;
        this.phase = 'halftime';
        this.bannerText = 'HALF TIME';
        this.bannerSubtext = `${this.homeTeam.shortName} ${this.homeScore} - ${this.awayScore} ${this.awayTeam.shortName}`;
        soundEngine.playWhistle('double');
        this.emitHud();
        return;
      }

      if (this.half === 2 && this.matchClockSeconds >= 5400) {
        this.matchClockSeconds = 5400;
        this.phase = 'fulltime';
        this.bannerText = 'FULL TIME';
        this.bannerSubtext = `${this.homeTeam.shortName} ${this.homeScore} - ${this.awayScore} ${this.awayTeam.shortName}`;
        soundEngine.playWhistle('fulltime');
        this.emitHud();
        return;
      }
    } else if (this.bannerText) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    // Track possession
    if (this.ball.owner?.team === 'home') this.possessionTicksHome++;
    else if (this.ball.owner?.team === 'away') this.possessionTicksAway++;
    const totalPoss = this.possessionTicksHome + this.possessionTicksAway;
    this.stats.homePossession = Math.round((this.possessionTicksHome / totalPoss) * 100);
    this.stats.awayPossession = 100 - this.stats.homePossession;

    // Update all players + ball physics
    this.updatePlayers(dt);
    this.updateBallPhysics(dt, true);
    this.syncVisualRigs(dt);
  }

  private updatePlayers(dt: number) {
    // Identify closest AI chaser for each team
    const findChaser = (team: 'home' | 'away') => {
      let best: PlayerActor | null = null;
      let minD = Infinity;
      for (const p of this.players) {
        if (
          p.team !== team ||
          p.profile.role === 'GK' ||
          p === this.controlledPlayer ||
          (this.isHumanAwayEnabled && p === this.awayControlledPlayer)
        ) {
          continue;
        }
        const d = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
        if (d < minD) {
          minD = d;
          best = p;
        }
      }
      return best;
    };

    const homeChaser = this.ball.owner?.team === 'home' ? null : findChaser('home');
    const awayChaser = this.ball.owner?.team === 'away' ? null : findChaser('away');

    const diffScale =
      this.settings.difficulty === 'amateur'
        ? 0.72
        : this.settings.difficulty === 'regular'
          ? 0.88
          : this.settings.difficulty === 'professional'
            ? 1.0
            : 1.14;

    for (const p of this.players) {
      if (p.kickTimer > 0) p.kickTimer = Math.max(0, p.kickTimer - dt);
      if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
      if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);

      if (p.tackleTimer > 0) {
        p.tackleTimer = Math.max(0, p.tackleTimer - dt);
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
        this.checkTackleImpact(p);
        continue;
      }

      if (p.stunTimer > 0 || p.diveTimer > 0) {
        p.vx *= Math.pow(0.05, dt);
        p.vz *= Math.pow(0.05, dt);
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        continue;
      }

      const maxBaseSpeed = 6.2 + (p.profile.pace - 75) * 0.075;
      let targetVx = 0;
      let targetVz = 0;

      const isHumanHome = p === this.controlledPlayer;
      const isHumanAway = this.isHumanAwayEnabled && p === this.awayControlledPlayer;

      if (isHumanHome || isHumanAway) {
        const { mx, mz, sprinting } = this.getMoveVector(isHumanAway ? 'away' : 'home');
        const canSprint = sprinting && p.stamina > 8;
        if (canSprint && (Math.abs(mx) > 0.1 || Math.abs(mz) > 0.1)) {
          p.stamina = Math.max(0, p.stamina - dt * 22);
        } else {
          p.stamina = Math.min(100, p.stamina + dt * 14);
        }
        const speed = canSprint ? maxBaseSpeed * 1.32 : maxBaseSpeed;
        const dribblePenalty = this.ball.owner === p ? 0.92 : 1.0;
        targetVx = mx * speed * dribblePenalty;
        targetVz = mz * speed * dribblePenalty;
      } else if (p.profile.role === 'GK') {
        this.updateGoalkeeperAI(p, dt);
        continue;
      } else if (this.ball.owner === p) {
        // AI ball carrier
        this.updateAiBallCarrier(p, dt, maxBaseSpeed * diffScale);
        continue;
      } else {
        // Off-ball positioning or pressing
        const isChaser = p === homeChaser || p === awayChaser;
        let tx = p.x;
        let tz = p.z;
        let speedScale = 0.85;

        if (isChaser && this.mode !== 'training') {
          tx = this.ball.x;
          tz = this.ball.z;
          speedScale = p.team === 'away' ? 0.96 * diffScale : 0.94;
        } else if (isChaser && this.mode === 'training' && p.team === 'home' && !this.ball.owner) {
          tx = this.ball.x;
          tz = this.ball.z;
        } else {
          const form = this.getFormationPosition(p, this.ball.x, this.ball.z);
          tx = form.tx;
          tz = form.tz;
        }

        const dx = tx - p.x;
        const dz = tz - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          const spd = maxBaseSpeed * speedScale * Math.min(1, dist / 2.2);
          targetVx = (dx / dist) * spd;
          targetVz = (dz / dist) * spd;
        }
      }

      const accel = 11.5;
      p.vx = THREE.MathUtils.damp(p.vx, targetVx, accel, dt);
      p.vz = THREE.MathUtils.damp(p.vz, targetVz, accel, dt);
      p.x = THREE.MathUtils.clamp(p.x + p.vx * dt, -HALF_LENGTH - 2.5, HALF_LENGTH + 2.5);
      p.z = THREE.MathUtils.clamp(p.z + p.vz * dt, -HALF_WIDTH - 2.5, HALF_WIDTH + 2.5);

      const speedMag = Math.hypot(p.vx, p.vz);
      if (speedMag > 0.35) {
        const targetAngle = Math.atan2(p.vx, p.vz);
        p.facing = this.lerpAngle(p.facing, targetAngle, 12 * dt);
      }

      // Check ball pickup
      this.tryPickupBall(p);
    }

    // Soft player-to-player separation
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        const minDist = PLAYER_RADIUS * 1.9;
        if (dSq > 0.0001 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
        }
      }
    }
  }

  private updateGoalkeeperAI(gk: PlayerActor, dt: number) {
    const isHome = gk.team === 'home';
    const goalX = isHome ? -HALF_LENGTH + 1.4 : HALF_LENGTH - 1.4;
    const towardField = isHome ? 1 : -1;

    if (this.ball.owner === gk) {
      // GK distributes ball cleanly after brief hold
      gk.kickTimer += dt;
      if (gk.kickTimer > 0.75) {
        gk.kickTimer = 0;
        const mates = this.players.filter((m) => m.team === gk.team && m !== gk);
        const target = mates[Math.floor(Math.random() * Math.min(4, mates.length))] ?? null;
        this.executePass(gk, target, towardField, (Math.random() - 0.5) * 0.6, 'through');
      }
      return;
    }

    // Detect incoming shot toward this goal
    const ballMovingTowardGoal = isHome ? this.ball.vx < -9 : this.ball.vx > 9;
    const distToGoal = Math.abs(this.ball.x - goalX);

    if (ballMovingTowardGoal && distToGoal < 24 && gk.diveTimer <= 0) {
      const timeToLine = Math.abs((goalX - this.ball.x) / (this.ball.vx || 0.01));
      const predictedZ = this.ball.z + this.ball.vz * timeToLine;
      if (Math.abs(predictedZ) < HALF_GOAL_WIDTH + 1.5 && timeToLine < 0.75) {
        const dz = predictedZ - gk.z;
        if (Math.abs(dz) > 0.65) {
          gk.diveTimer = 0.55;
          gk.diveDir = Math.sign(dz);
          gk.vz = gk.diveDir * 7.5;
        }
      }
    }

    const desiredZ = THREE.MathUtils.clamp(this.ball.z * 0.34, -3.3, 3.3);
    const rushOut = distToGoal < 14 && !this.ball.owner ? Math.min(4.5, (14 - distToGoal) * 0.45) : 0;
    const desiredX = goalX + towardField * rushOut;

    const dx = desiredX - gk.x;
    const dz = desiredZ - gk.z;
    const d = Math.hypot(dx, dz);
    const spd = d > 0.2 ? Math.min(6.4, d * 5) : 0;
    gk.vx = d > 0.2 ? (dx / d) * spd : 0;
    gk.vz = d > 0.2 ? (dz / d) * spd : 0;
    gk.x += gk.vx * dt;
    gk.z += gk.vz * dt;
    gk.facing = isHome ? Math.PI / 2 : -Math.PI / 2;

    // GK save / catch radius (generous reach with gloves)
    const ballDist = Math.hypot(this.ball.x - gk.x, this.ball.z - gk.z);
    if (ballDist < 1.45 && this.ball.y < 2.25 && this.ball.pickupCooldown <= 0) {
      const shotSpeed = Math.hypot(this.ball.vx, this.ball.vz);
      if (shotSpeed > 18 && Math.random() < 0.55) {
        // Parry / deflect away!
        this.ball.vx = towardField * 9;
        this.ball.vz += (Math.random() - 0.5) * 10;
        this.ball.vy = 3.2;
        this.ball.pickupCooldown = 0.3;
        this.ball.lastTouchTeam = gk.team;
        soundEngine.playKick(0.5);
      } else {
        this.ball.owner = gk;
        this.ball.vx = 0;
        this.ball.vy = 0;
        this.ball.vz = 0;
        this.ball.y = 0.9;
        this.ball.lastTouchTeam = gk.team;
        gk.kickTimer = 0;
      }
    }
  }

  private updateAiBallCarrier(ai: PlayerActor, dt: number, maxSpeed: number) {
    const isHome = ai.team === 'home';
    const dir = isHome ? 1 : -1;
    const goalX = isHome ? HALF_LENGTH : -HALF_LENGTH;
    const distToGoal = Math.hypot(goalX - ai.x, -ai.z);

    // Shoot when within range
    if (distToGoal < 24 && Math.random() < dt * 2.4) {
      this.executeShot(ai, 0.55 + Math.random() * 0.35);
      return;
    }

    // Check if pressured by opponent -> pass to open teammate!
    const nearestOpp = this.players.find(
      (o) => o.team !== ai.team && Math.hypot(o.x - ai.x, o.z - ai.z) < 4.5,
    );
    if ((nearestOpp && Math.random() < dt * 3.2) || Math.random() < dt * 0.7) {
      const forwardMates = this.players.filter(
        (m) => m.team === ai.team && m !== ai && m.profile.role !== 'GK' && (m.x - ai.x) * dir > 2,
      );
      if (forwardMates.length > 0) {
        const pick = forwardMates[Math.floor(Math.random() * forwardMates.length)];
        this.executePass(ai, pick, dir, 0, Math.random() < 0.3 ? 'through' : 'ground');
        return;
      }
    }

    // Otherwise dribble toward goal
    const dx = goalX - ai.x;
    const dz = -ai.z * 0.6;
    const d = Math.max(1, Math.hypot(dx, dz));
    const targetVx = (dx / d) * maxSpeed * 0.88;
    const targetVz = (dz / d) * maxSpeed * 0.88;

    ai.vx = THREE.MathUtils.damp(ai.vx, targetVx, 9, dt);
    ai.vz = THREE.MathUtils.damp(ai.vz, targetVz, 9, dt);
    ai.x += ai.vx * dt;
    ai.z += ai.vz * dt;
    ai.facing = Math.atan2(ai.vx, ai.vz);
  }

  private tryPickupBall(p: PlayerActor) {
    if (this.ball.pickupCooldown > 0) return;
    if (this.ball.y > 1.25) return;

    const d = Math.hypot(this.ball.x - p.x, this.ball.z - p.z);
    if (d > 1.05) return;

    if (!this.ball.owner) {
      this.ball.owner = p;
      this.ball.lastTouchTeam = p.team;
      this.ball.lastTouchPlayer = p;
      this.ball.vy = 0;
      if (p.team === 'home' && p.profile.role !== 'GK') {
        this.setActivePlayer(p);
      } else if (this.isHumanAwayEnabled && p.team === 'away' && p.profile.role !== 'GK') {
        this.setAwayActivePlayer(p);
      }
    } else if (this.ball.owner.team !== p.team && d < 0.82) {
      // Tackle steal
      const prevOwner = this.ball.owner;
      prevOwner.stunTimer = 0.4;
      this.ball.owner = p;
      this.ball.pickupCooldown = 0.25;
      this.ball.lastTouchTeam = p.team;
      this.ball.lastTouchPlayer = p;
      if (p.team === 'home' && p.profile.role !== 'GK') {
        this.setActivePlayer(p);
      } else if (this.isHumanAwayEnabled && p.team === 'away' && p.profile.role !== 'GK') {
        this.setAwayActivePlayer(p);
      }
      soundEngine.playKick(0.25);
    }
  }

  private checkTackleImpact(tackler: PlayerActor) {
    // Win loose ball
    const ballD = Math.hypot(this.ball.x - tackler.x, this.ball.z - tackler.z);
    if (ballD < 1.35 && this.ball.y < 1.0) {
      this.ball.owner = null;
      this.ball.pickupCooldown = 0.2;
      this.ball.vx = Math.sin(tackler.facing) * 11;
      this.ball.vz = Math.cos(tackler.facing) * 11;
      this.ball.lastTouchTeam = tackler.team;
      soundEngine.playKick(0.45);
      return;
    }

    // Check clipping opponent player -> potential foul!
    for (const opp of this.players) {
      if (opp.team === tackler.team || opp.stunTimer > 0) continue;
      const d = Math.hypot(opp.x - tackler.x, opp.z - tackler.z);
      if (d < 0.95) {
        opp.stunTimer = 0.85;
        if (this.ball.owner === opp && ballD > 1.35) {
          this.triggerFoul(tackler, opp);
          return;
        }
      }
    }
  }

  private triggerFoul(offender: PlayerActor, victim: PlayerActor) {
    if (this.mode === 'training') return;

    if (offender.team === 'home') this.stats.homeFouls++;
    else this.stats.awayFouls++;

    soundEngine.playWhistle('short');
    this.callbacks.onHapticEvent?.('foul');
    this.ball.owner = null;

    const isInsideHomeBox =
      victim.x < -HALF_LENGTH + PENALTY_AREA_LENGTH && Math.abs(victim.z) < HALF_PENALTY_WIDTH;
    const isInsideAwayBox =
      victim.x > HALF_LENGTH - PENALTY_AREA_LENGTH && Math.abs(victim.z) < HALF_PENALTY_WIDTH;

    const isPenalty =
      (victim.team === 'home' && isInsideAwayBox) || (victim.team === 'away' && isInsideHomeBox);

    this.phase = 'set_piece_prep';
    this.phaseTimer = 1.4;
    this.setPieceTeam = victim.team;

    if (isPenalty) {
      this.setPiece = 'penalty';
      this.setPieceSpot = { x: victim.team === 'home' ? PENALTY_SPOT_X : -PENALTY_SPOT_X, z: 0 };
      this.bannerText = 'PENALTY KICK!';
      this.bannerSubtext = victim.team === 'home' ? this.homeTeam.name : this.awayTeam.name;
    } else {
      this.setPiece = 'free_kick';
      this.setPieceSpot = { x: victim.x, z: victim.z };
      this.bannerText = 'FREE KICK';
      this.bannerSubtext = victim.team === 'home' ? this.homeTeam.name : this.awayTeam.name;
    }

    this.placeBallForSetPiece();
  }

  private placeBallForSetPiece() {
    this.ball.x = this.setPieceSpot.x;
    this.ball.y = BALL_RADIUS;
    this.ball.z = this.setPieceSpot.z;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = null;

    if (this.setPiece === 'penalty' && this.setPieceTeam === 'home') {
      const taker = this.players.find((p) => p.team === 'home' && p.profile.number === 9) ?? this.controlledPlayer;
      taker.x = this.setPieceSpot.x - 1.2;
      taker.z = 0;
      taker.facing = Math.PI / 2;
      this.setActivePlayer(taker);
    } else if (
      this.setPiece === 'penalty' &&
      this.setPieceTeam === 'away' &&
      this.isHumanAwayEnabled
    ) {
      const taker =
        this.players.find((p) => p.team === 'away' && p.profile.number === 9) ??
        this.getTeamActor('away');
      taker.x = this.setPieceSpot.x + 1.2;
      taker.z = 0;
      taker.facing = -Math.PI / 2;
      this.setAwayActivePlayer(taker);
    }
  }

  private executeSetPieceResume() {
    const team = this.setPieceTeam ?? 'home';
    const taker =
      this.players.find((p) => p.team === team && p.profile.role !== 'GK') ?? this.players[0];

    taker.x = this.setPieceSpot.x - (team === 'home' ? 0.8 : -0.8);
    taker.z = this.setPieceSpot.z;

    if (this.setPiece === 'penalty') {
      this.executeShot(taker, 0.78);
    } else {
      const mates = this.players.filter((m) => m.team === team && m !== taker);
      const target = mates[Math.floor(Math.random() * mates.length)] ?? null;
      this.executePass(taker, target, team === 'home' ? 1 : -1, 0, this.setPiece === 'corner_kick' ? 'through' : 'ground');
    }

    this.phase = 'playing';
    this.setPiece = null;
    this.bannerText = null;
    this.bannerSubtext = null;
  }

  private updateBallPhysics(dt: number, checkBounds: boolean) {
    if (this.ball.pickupCooldown > 0) {
      this.ball.pickupCooldown = Math.max(0, this.ball.pickupCooldown - dt);
    }

    if (this.ball.owner) {
      const p = this.ball.owner;
      if (p.profile.role === 'GK') {
        this.ball.x = p.x + Math.sin(p.facing) * 0.55;
        this.ball.z = p.z + Math.cos(p.facing) * 0.55;
        this.ball.y = 0.85;
      } else {
        const dribbleDist = 0.62 + Math.sin(p.stridePhase * 2) * 0.08;
        this.ball.x = p.x + Math.sin(p.facing) * dribbleDist;
        this.ball.z = p.z + Math.cos(p.facing) * dribbleDist;
        this.ball.y = BALL_RADIUS;
        this.ballMesh.rotation.z -= (p.vx * dt) / BALL_RADIUS;
        this.ballMesh.rotation.x += (p.vz * dt) / BALL_RADIUS;
      }
      this.syncBallMesh();
      return;
    }

    // Free ball physics
    this.ball.vy -= GRAVITY * dt;
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
    this.ball.z += this.ball.vz * dt;

    // Subtle curve from spin
    this.ball.vz += this.ball.spinY * dt * 0.45;
    this.ball.spinY *= Math.pow(0.55, dt);

    // Ground bounce & turf friction
    if (this.ball.y <= BALL_RADIUS) {
      this.ball.y = BALL_RADIUS;
      if (Math.abs(this.ball.vy) > 1.5) {
        this.ball.vy = -this.ball.vy * 0.55;
      } else {
        this.ball.vy = 0;
      }
      const friction = Math.pow(0.32, dt);
      this.ball.vx *= friction;
      this.ball.vz *= friction;
    } else {
      const airDrag = Math.pow(0.84, dt);
      this.ball.vx *= airDrag;
      this.ball.vz *= airDrag;
    }

    // Spin ball visual mesh
    this.ballMesh.rotation.z -= (this.ball.vx * dt) / BALL_RADIUS;
    this.ballMesh.rotation.x += (this.ball.vz * dt) / BALL_RADIUS;

    // Goalpost & crossbar collisions
    for (const side of [-1, 1]) {
      const gx = side * HALF_LENGTH;
      for (const pz of [-HALF_GOAL_WIDTH, HALF_GOAL_WIDTH]) {
        if (this.ball.y < GOAL_HEIGHT + BALL_RADIUS) {
          const dx = this.ball.x - gx;
          const dz = this.ball.z - pz;
          const dist = Math.hypot(dx, dz);
          const minR = BALL_RADIUS + 0.08;
          if (dist < minR && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            this.ball.x = gx + nx * minR;
            this.ball.z = pz + nz * minR;
            const dot = this.ball.vx * nx + this.ball.vz * nz;
            if (dot < 0) {
              this.ball.vx = (this.ball.vx - 2 * dot * nx) * 0.72;
              this.ball.vz = (this.ball.vz - 2 * dot * nz) * 0.72;
              soundEngine.playPostHit();
            }
          }
        }
      }
    }

    // Check Goals & Out-of-bounds
    if (checkBounds) {
      const insideGoalMouth =
        Math.abs(this.ball.z) < HALF_GOAL_WIDTH - 0.08 && this.ball.y < GOAL_HEIGHT - 0.05;

      if (this.ball.x > HALF_LENGTH + BALL_RADIUS && insideGoalMouth) {
        this.handleGoal('home');
      } else if (this.ball.x < -HALF_LENGTH - BALL_RADIUS && insideGoalMouth) {
        this.handleGoal('away');
      } else if (Math.abs(this.ball.z) > HALF_WIDTH + BALL_RADIUS) {
        this.handleOutOfBounds('sideline');
      } else if (Math.abs(this.ball.x) > HALF_LENGTH + BALL_RADIUS && !insideGoalMouth) {
        this.handleOutOfBounds('endline');
      }
    } else {
      // Soft net damping during goal celebration
      if (Math.abs(this.ball.x) > HALF_LENGTH) {
        this.ball.vx *= 0.85;
        this.ball.vz *= 0.85;
      }
    }

    this.syncBallMesh();
  }

  private handleGoal(scoringTeam: 'home' | 'away') {
    if (this.mode === 'training') {
      this.bannerText = 'GOAL!';
      this.bannerSubtext = 'Great Strike!';
      this.phaseTimer = 1.6;
      soundEngine.playGoalRoar();
      this.resetPositionsForKickoff('home');
      return;
    }

    if (scoringTeam === 'home') this.homeScore++;
    else this.awayScore++;

    const minute = Math.max(1, Math.min(90, Math.ceil(this.matchClockSeconds / 60)));
    const scorerName =
      this.ball.lastTouchTeam === scoringTeam && this.ball.lastTouchPlayer
        ? this.ball.lastTouchPlayer.profile.name
        : scoringTeam === 'home'
          ? this.homeTeam.players[9].name
          : this.awayTeam.players[9].name;

    this.lastScorer = { name: scorerName, minute, team: scoringTeam };
    this.phase = 'goal_celebration';
    this.phaseTimer = 3.0;
    this.crowdExcitement = 1.0;
    this.bannerText = 'GOAL!';
    this.bannerSubtext = `${scorerName} (${minute}') · ${scoringTeam === 'home' ? this.homeTeam.name : this.awayTeam.name}`;

    for (const p of this.players) {
      if (p.team === scoringTeam) p.celebrateTimer = 3.0;
    }

    soundEngine.playWhistle('short');
    soundEngine.playGoalRoar();
    this.callbacks.onHapticEvent?.('goal');
    this.emitHud();
  }

  private handleOutOfBounds(edge: 'sideline' | 'endline') {
    if (this.mode === 'training') {
      this.ball.x = THREE.MathUtils.clamp(this.ball.x, -HALF_LENGTH + 2, HALF_LENGTH - 2);
      this.ball.z = THREE.MathUtils.clamp(this.ball.z, -HALF_WIDTH + 2, HALF_WIDTH - 2);
      this.ball.vx *= -0.5;
      this.ball.vz *= -0.5;
      return;
    }

    const lastTeam = this.ball.lastTouchTeam ?? 'home';
    const restartTeam: 'home' | 'away' = lastTeam === 'home' ? 'away' : 'home';

    soundEngine.playWhistle('short');
    this.phase = 'set_piece_prep';
    this.phaseTimer = 1.1;

    if (edge === 'sideline') {
      this.setPiece = 'throw_in';
      this.setPieceTeam = restartTeam;
      this.setPieceSpot = {
        x: THREE.MathUtils.clamp(this.ball.x, -HALF_LENGTH + 2, HALF_LENGTH - 2),
        z: Math.sign(this.ball.z) * (HALF_WIDTH - 0.3),
      };
      this.bannerText = 'THROW IN';
      this.bannerSubtext = restartTeam === 'home' ? this.homeTeam.name : this.awayTeam.name;
    } else {
      const exitedRight = this.ball.x > 0;
      const defendingTeam: 'home' | 'away' = exitedRight ? 'away' : 'home';

      if (lastTeam === defendingTeam) {
        this.setPiece = 'corner_kick';
        this.setPieceTeam = defendingTeam === 'home' ? 'away' : 'home';
        this.setPieceSpot = {
          x: exitedRight ? HALF_LENGTH - 0.6 : -HALF_LENGTH + 0.6,
          z: Math.sign(this.ball.z) * (HALF_WIDTH - 0.6),
        };
        if (this.setPieceTeam === 'home') this.stats.homeCorners++;
        else this.stats.awayCorners++;
        this.bannerText = 'CORNER KICK';
        this.bannerSubtext = this.setPieceTeam === 'home' ? this.homeTeam.name : this.awayTeam.name;
      } else {
        this.setPiece = 'goal_kick';
        this.setPieceTeam = defendingTeam;
        this.setPieceSpot = {
          x: exitedRight ? HALF_LENGTH - 5.5 : -HALF_LENGTH + 5.5,
          z: Math.sign(this.ball.z) * 4.5,
        };
        this.bannerText = 'GOAL KICK';
        this.bannerSubtext = defendingTeam === 'home' ? this.homeTeam.name : this.awayTeam.name;
      }
    }

    this.placeBallForSetPiece();
  }

  private syncBallMesh() {
    this.ballMesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    this.ballShadow.position.set(this.ball.x, 0.025, this.ball.z);
    const heightRatio = THREE.MathUtils.clamp(1 - (this.ball.y - BALL_RADIUS) / 8, 0.3, 1);
    this.ballShadow.scale.setScalar(heightRatio);
  }

  private syncVisualRigs(dt: number) {
    for (const p of this.players) {
      p.rig.root.position.set(p.x, p.y, p.z);
      p.rig.root.rotation.y = p.facing;

      const speed = Math.hypot(p.vx, p.vz);

      if (p.tackleTimer > 0) {
        // Sliding tackle pose
        p.rig.bodyGroup.position.y = -0.35;
        p.rig.bodyGroup.rotation.x = -0.95;
        p.rig.rightLeg.rotation.x = -0.7;
        p.rig.leftLeg.rotation.x = 0.3;
        continue;
      } else if (p.diveTimer > 0) {
        // GK diving stretch
        p.rig.bodyGroup.position.y = 0.25;
        p.rig.bodyGroup.rotation.z = p.diveDir * 1.15;
        p.rig.leftArm.rotation.z = -2.4;
        p.rig.rightArm.rotation.z = 2.4;
        continue;
      } else if (p.stunTimer > 0) {
        p.rig.bodyGroup.position.y = -0.18;
        p.rig.bodyGroup.rotation.x = 0.45;
        continue;
      }

      p.rig.bodyGroup.position.y = 0;
      p.rig.bodyGroup.rotation.x = THREE.MathUtils.damp(p.rig.bodyGroup.rotation.x, speed * 0.025, 10, dt);
      p.rig.bodyGroup.rotation.z = THREE.MathUtils.damp(p.rig.bodyGroup.rotation.z, 0, 10, dt);

      if (speed > 0.3) {
        p.stridePhase += dt * (4.5 + speed * 1.15);
        const swing = Math.sin(p.stridePhase) * Math.min(0.85, speed * 0.095);
        p.rig.leftLeg.rotation.x = swing;
        p.rig.rightLeg.rotation.x = -swing;
        p.rig.leftArm.rotation.x = -swing * 0.7;
        p.rig.rightArm.rotation.x = swing * 0.7;
        p.rig.bodyGroup.position.y = Math.abs(Math.sin(p.stridePhase)) * 0.045;
      } else {
        p.rig.leftLeg.rotation.x = THREE.MathUtils.damp(p.rig.leftLeg.rotation.x, 0, 10, dt);
        p.rig.rightLeg.rotation.x = THREE.MathUtils.damp(p.rig.rightLeg.rotation.x, 0, 10, dt);
        p.rig.leftArm.rotation.x = THREE.MathUtils.damp(p.rig.leftArm.rotation.x, 0, 10, dt);
        p.rig.rightArm.rotation.x = THREE.MathUtils.damp(p.rig.rightArm.rotation.x, 0, 10, dt);
      }

      if (p.kickTimer > 0) {
        p.rig.rightLeg.rotation.x = -1.05 * (p.kickTimer / 0.35);
      }

      if (p.celebrateTimer > 0) {
        p.celebrateTimer -= dt;
        p.rig.leftArm.rotation.z = -1.2;
        p.rig.rightArm.rotation.z = 1.2;
      } else {
        p.rig.leftArm.rotation.z = THREE.MathUtils.damp(p.rig.leftArm.rotation.z, 0, 8, dt);
        p.rig.rightArm.rotation.z = THREE.MathUtils.damp(p.rig.rightArm.rotation.z, 0, 8, dt);
      }

      // Spin selection ring slowly
      if (
        p === this.controlledPlayer ||
        (this.isHumanAwayEnabled && p === this.awayControlledPlayer)
      ) {
        p.rig.selectionRing.rotation.z += dt * 1.8;
      }
    }
  }

  private updateCamera(dt: number, snap = false) {
    const camCfg = this.settings.camera;
    const target = computeCameraTarget(
      camCfg,
      this.ball.x,
      this.ball.z,
      this.controlledPlayer.x,
      this.controlledPlayer.z,
    );

    _camTargetPos.set(target.posX, target.posY, target.posZ);
    _camTargetLook.set(target.lookX, target.lookY, target.lookZ);

    if (snap) {
      this.camera.position.copy(_camTargetPos);
      _currentLook.copy(_camTargetLook);
      this.camera.fov = target.fov;
      this.camera.updateProjectionMatrix();
    } else {
      const posLambda = target.lambda;
      const lookLambda = target.lambda + 1.4;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, posLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, posLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, posLambda, dt);

      _currentLook.x = THREE.MathUtils.damp(_currentLook.x, _camTargetLook.x, lookLambda, dt);
      _currentLook.y = THREE.MathUtils.damp(_currentLook.y, _camTargetLook.y, lookLambda, dt);
      _currentLook.z = THREE.MathUtils.damp(_currentLook.z, _camTargetLook.z, lookLambda, dt);

      const nextFov = THREE.MathUtils.damp(this.camera.fov, target.fov, 6.5, dt);
      if (Math.abs(this.camera.fov - nextFov) > 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.lookAt(_currentLook);
  }

  private updateCrowdAnimation() {
    if (this.isSoftwareGl) return;
    const time = this.clock.elapsedTime;
    const amp = 0.06 + this.crowdExcitement * 0.42;
    const freq = 3.0 + this.crowdExcitement * 8.0;

    // Animate a subset slice per frame for silky 60fps performance
    const total = this.stadium.crowdBaseMatrices.length;
    const step = 4;
    const offset = Math.floor(time * 60) % step;
    for (let i = offset; i < total; i += step) {
      _crowdDummyMat.copy(this.stadium.crowdBaseMatrices[i]);
      _crowdPos.setFromMatrixPosition(_crowdDummyMat);
      _crowdPos.y += Math.max(0, Math.sin(time * freq + i * 0.37)) * amp;
      _crowdDummyMat.setPosition(_crowdPos);
      this.stadium.crowdMesh.setMatrixAt(i, _crowdDummyMat);
    }
    this.stadium.crowdMesh.instanceMatrix.needsUpdate = true;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }

  private emitHud() {
    const awayActor = this.isHumanAwayEnabled ? this.awayControlledPlayer : null;
    const hud: MatchHudState = {
      phase: this.phase,
      half: this.half,
      matchClockSeconds: this.matchClockSeconds,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      activePlayerName: this.controlledPlayer.profile.name,
      activePlayerNumber: this.controlledPlayer.profile.number,
      activePlayerStamina: this.controlledPlayer.stamina,
      activePlayerRole: this.controlledPlayer.profile.role,
      awayActivePlayerName: awayActor?.profile.name,
      awayActivePlayerNumber: awayActor?.profile.number,
      awayActivePlayerRole: awayActor?.profile.role,
      shotPower: this.shotPower,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      setPiece: this.setPiece,
      setPieceTeam: this.setPieceTeam,
      lastScorer: this.lastScorer,
      stats: { ...this.stats },
      radarPlayers: this.players.map((p) => ({
        x: p.x / HALF_LENGTH,
        z: p.z / HALF_WIDTH,
        team: p.team,
        isControlled:
          p === this.controlledPlayer ||
          (this.isHumanAwayEnabled && p === this.awayControlledPlayer),
      })),
      radarBall: {
        x: this.ball.x / HALF_LENGTH,
        z: this.ball.z / HALF_WIDTH,
      },
    };
    this.callbacks.onHudUpdate(hud);
  }

  public dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    soundEngine.stopCrowdAmbience();

    for (const p of this.players) {
      p.rig.dispose();
    }
    this.stadium.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
