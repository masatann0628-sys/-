import { SoundEngine } from '../audio/soundEngine';
import { CrewDialoguePicker, faultEventKey } from '../data/crewDialogue';
import { CAMPAIGN_MISSIONS, getMissionById, VESSEL_SPECS } from '../data/missions';
import {
  ActivePingWave,
  AmbientEntity,
  ContactCategory,
  CountermeasureEntity,
  CREW_ROLE_NAMES,
  CrewMessage,
  CrewRole,
  EnemyAIState,
  ExplosionEffect,
  GameMode,
  GamePhase,
  InteriorInteractable,
  MessagePriority,
  MissileType,
  MissionDefinition,
  MissionStats,
  MissionWaypoint,
  ObjectiveItem,
  RoomId,
  SedimentPlume,
  SonarContact,
  SonarHistoryEntry,
  SonarMode,
  SUBMARINE_ROOMS,
  SystemKey,
  SystemState,
  THROTTLE_LABELS,
  ThrottleStep,
  TorpedoTube,
  TorpedoType,
  UISnapshot,
  VESSEL_CLASS_NAMES,
  VesselEntity,
  ViewMode,
  WeaponEntity,
  WeatherType,
} from '../types/game';
import {
  bearingBetween,
  computeTerrainOcclusion,
  headingToDir,
  normalizeAngle,
  SEAMOUNT_FEATURES,
  seabedHeightAt,
  shortestAngleDiff,
  WORLD_HALF_SIZE,
} from './terrain';

const KNOTS_TO_MPS = 0.85; // Slightly brisker than 0.5144 for engaging ocean traversal while preserving heavy mass
const TORPEDO_SPEED_MPS = 45;
const TORPEDO_MAX_RANGE = 1750;
const TORPEDO_MAX_LIFE = 46;
const MISSILE_CRUISE_SPEED = 118;
const MISSILE_MAX_DEPTH = 65;

const SYSTEM_META: Array<{ key: SystemKey; label: string; room: RoomId }> = [
  { key: 'engine', label: 'エンジン', room: 'engine' },
  { key: 'power', label: '電力系統', room: 'engine' },
  { key: 'sonar', label: 'ソナー', room: 'sonar' },
  { key: 'comms', label: '通信系統', room: 'comms' },
  { key: 'hull', label: '船体構造', room: 'torpedo_bay' },
  { key: 'flooding', label: '排水・止水', room: 'torpedo_bay' },
  { key: 'steering', label: '操縦系統', room: 'helm' },
];

export interface PilotInput {
  turnLeft: boolean;
  turnRight: boolean;
  turnAuxLeft: boolean;
  turnAuxRight: boolean;
  ascend: boolean;
  dive: boolean;
}

export class AbyssSimulation {
  phase: GamePhase = 'title';
  mode: GameMode = 'campaign';
  mission: MissionDefinition = CAMPAIGN_MISSIONS[0];
  viewMode: ViewMode = 'external';
  weather: WeatherType = 'clear';
  timeOfDay = 10.5;
  simTime = 0;
  weatherChangeTimer = 110;
  lightningFlash = 0;
  private lightningTimer = 11;

  // Player submarine state
  player = {
    x: 0,
    y: -34,
    z: 120,
    heading: 0,
    autopilotHeading: null as number | null,
    autopilotPoint: null as { x: number; z: number } | null,
    targetDepth: null as number | null,
    pitch: 0, // rad (+ nose up)
    roll: 0, // rad (+ roll right)
    rudder: 0, // -1..1
    diveCmd: 0, // -1..1
    throttle: 1 as ThrottleStep,
    speedKnots: 5,
    engineRpm: 0.22,
    hull: 100,
    power: 100,
    fuel: 100,
    noiseDb: 54,
    ambientNoiseDb: 40,
    noiseBreakdown: { base: 28, propulsion: 14, machinery: 12, faults: 0, transient: 0 },
    transientNoise: 0,
    silentRunning: false,
    emergencyBlowTimer: 0,
    emergencyBlowCooldown: 0,
    sonarMode: 'passive' as SonarMode,
    pingCooldown: 0,
    periscopeBearing: 0,
    periscopeZoom: 1,
    periscopeNightVision: false,
    propAngle: 0,
    ammo: {
      torpedoWire: 8,
      torpedoAcoustic: 8,
      missileExplosive: 6,
      missileChaff: 4,
      flare: 10,
      chaff: 10,
    },
    tubes: [] as TorpedoTube[],
    missileCooldown: 0,
    flareCooldown: 0,
    chaffCooldown: 0,
    selectedTorpedoType: 'wire' as TorpedoType,
    selectedMissileType: 'explosive' as MissileType,
    systems: [] as SystemState[],
    chaffInterference: 0,
    sedimentTurbidity: 0,
    currentRoom: 'helm' as RoomId,
    nearbyInteractable: null as InteriorInteractable | null,
    walkX: 0,
    walkZ: -2.9,
    walkYaw: 0,
    walkPitch: -0.05,
    periscopeTarget: null as { name: string; bearing: number; range: number; isHostile: boolean } | null,
    wireGuidedCount: 0,
  };

  playerTrail: Array<{ x: number; z: number }> = [];
  private trailTimer = 0;

  vessels: VesselEntity[] = [];
  ambients: AmbientEntity[] = [];
  weapons: WeaponEntity[] = [];
  countermeasures: CountermeasureEntity[] = [];
  sedimentPlumes: SedimentPlume[] = [];
  pingWaves: ActivePingWave[] = [];
  explosions: ExplosionEffect[] = [];
  waypoints: MissionWaypoint[] = [];
  contacts: SonarContact[] = [];
  sonarHistory: SonarHistoryEntry[] = [];
  messages: CrewMessage[] = [];

  // Rolling passive bearing-time waterfall history rows (72 bearing bins * 80 rows)
  readonly btrBins = 72;
  btrRows: Float32Array[] = [];
  private btrTimer = 0;

  selectedContactId: string | null = null;
  selectedWeaponId: string | null = null;

  stats: MissionStats = {
    elapsedSec: 0,
    enemiesSunk: 0,
    contactsClassified: 0,
    wrecksInspected: 0,
    distanceKm: 0,
    torpedoesFired: 0,
    missilesFired: 0,
    reason: '',
  };

  private nextId = 1;
  private nextTrackNum = 1;
  private trackCodes = new Map<string, string>();
  private dialogue = new CrewDialoguePicker();
  private routineReportTimer = 28;
  private hadSedimentTurbidity = false;
  private hadChaffActive = false;
  private sound: SoundEngine;
  private onMissionComplete?: (missionId: string, victory: boolean, stats: MissionStats) => void;
  private delayedTimers: Array<{ at: number; fn: () => void }> = [];

  constructor(
    sound: SoundEngine,
    onMissionComplete?: (missionId: string, victory: boolean, stats: MissionStats) => void,
  ) {
    this.sound = sound;
    this.onMissionComplete = onMissionComplete;
    this.initTitleShowcase();
  }

  private uid(prefix: string): string {
    return `${prefix}-${this.nextId++}`;
  }

  private createFreshSystems(): SystemState[] {
    return SYSTEM_META.map((m) => ({
      key: m.key,
      label: m.label,
      room: m.room,
      integrity: 100,
      faulted: false,
      repairing: false,
      repairProgress: 0,
    }));
  }

  private createFreshTubes(): TorpedoTube[] {
    return [
      { index: 0, loadedType: 'wire', reloadProgress: 1, state: 'ready', activeWeaponId: null },
      { index: 1, loadedType: 'wire', reloadProgress: 1, state: 'ready', activeWeaponId: null },
      { index: 2, loadedType: 'acoustic', reloadProgress: 1, state: 'ready', activeWeaponId: null },
      { index: 3, loadedType: 'acoustic', reloadProgress: 1, state: 'ready', activeWeaponId: null },
    ];
  }

  initTitleShowcase(): void {
    this.phase = 'title';
    this.viewMode = 'external';
    this.mission = CAMPAIGN_MISSIONS[0];
    this.weather = 'clear';
    this.timeOfDay = 10.6;
    this.simTime = 0;
    this.weapons = [];
    this.countermeasures = [];
    this.sedimentPlumes = [];
    this.pingWaves = [];
    this.explosions = [];
    this.contacts = [];
    this.sonarHistory = [];
    this.messages = [];
    this.delayedTimers = [];
    this.player.x = 0;
    this.player.y = -24;
    this.player.z = 80;
    this.player.heading = 18;
    this.player.pitch = 0.02;
    this.player.roll = 0;
    this.player.speedKnots = 8;
    this.player.engineRpm = 0.4;
    this.player.silentRunning = false;
    this.player.systems = this.createFreshSystems();
    this.player.tubes = this.createFreshTubes();
    this.vessels = [];
    this.spawnAmbients(this.mission);
  }

  startMission(missionId: string): void {
    const def = getMissionById(missionId);
    this.mission = def;
    this.mode = def.mode;
    this.phase = 'playing';
    this.viewMode = 'external';
    this.weather = def.weather;
    this.timeOfDay = def.timeOfDay;
    this.simTime = 0;
    this.weatherChangeTimer = 95 + Math.random() * 55;
    this.lightningFlash = 0;
    this.lightningTimer = 7 + Math.random() * 8;
    this.routineReportTimer = 26;
    this.hadSedimentTurbidity = false;
    this.hadChaffActive = false;
    this.nextTrackNum = 1;
    this.trackCodes.clear();
    this.dialogue.reset();
    this.delayedTimers = [];

    this.player = {
      x: def.playerStart.x,
      y: -def.playerStart.depth,
      z: def.playerStart.z,
      heading: def.playerStart.heading,
      autopilotHeading: null,
      autopilotPoint: null,
      targetDepth: def.playerStart.depth,
      pitch: 0,
      roll: 0,
      rudder: 0,
      diveCmd: 0,
      throttle: 1,
      speedKnots: 5,
      engineRpm: 0.22,
      hull: 100,
      power: def.initialPower ?? 100,
      fuel: def.initialFuel ?? 100,
      noiseDb: 52,
      ambientNoiseDb: 40,
      noiseBreakdown: { base: 26, propulsion: 14, machinery: 12, faults: 0, transient: 0 },
      transientNoise: 0,
      silentRunning: false,
      emergencyBlowTimer: 0,
      emergencyBlowCooldown: 0,
      sonarMode: 'passive',
      pingCooldown: 0,
      periscopeBearing: def.playerStart.heading,
      periscopeZoom: 1,
      periscopeNightVision: def.timeOfDay < 6 || def.timeOfDay > 19,
      propAngle: 0,
      ammo: {
        torpedoWire: 8,
        torpedoAcoustic: 8,
        missileExplosive: 6,
        missileChaff: 4,
        flare: 10,
        chaff: 10,
      },
      tubes: this.createFreshTubes(),
      missileCooldown: 0,
      flareCooldown: 0,
      chaffCooldown: 0,
      selectedTorpedoType: 'wire',
      selectedMissileType: 'explosive',
      systems: this.createFreshSystems(),
      chaffInterference: 0,
      sedimentTurbidity: 0,
      currentRoom: 'helm',
      nearbyInteractable: null,
      walkX: 0,
      walkZ: -2.9,
      walkYaw: 0,
      walkPitch: -0.05,
      periscopeTarget: null,
      wireGuidedCount: 0,
    };

    this.playerTrail = [{ x: this.player.x, z: this.player.z }];
    this.trailTimer = 0;
    this.weapons = [];
    this.countermeasures = [];
    this.sedimentPlumes = [];
    this.pingWaves = [];
    this.explosions = [];
    this.contacts = [];
    this.sonarHistory = [];
    this.messages = [];
    this.selectedContactId = null;
    this.selectedWeaponId = null;
    this.btrRows = [];
    for (let i = 0; i < 64; i++) {
      this.btrRows.push(new Float32Array(this.btrBins));
    }

    this.stats = {
      elapsedSec: 0,
      enemiesSunk: 0,
      contactsClassified: 0,
      wrecksInspected: 0,
      distanceKm: 0,
      torpedoesFired: 0,
      missilesFired: 0,
      reason: '',
    };

    this.waypoints = def.waypoints.map((w) => ({ ...w, reached: false }));

    this.vessels = def.vessels.map((sv) => {
      const spec = VESSEL_SPECS[sv.vesselClass];
      const depth = spec.isSubmarine ? (sv.depth ?? 76) : 0;
      return {
        id: this.uid('vsl'),
        name: sv.name,
        vesselClass: sv.vesselClass,
        isHostile: sv.vesselClass !== 'ally_escort',
        isAlly: sv.vesselClass === 'ally_escort',
        x: sv.x,
        y: -depth,
        z: sv.z,
        heading: sv.heading ?? 0,
        targetHeading: sv.heading ?? 0,
        speedKnots: spec.cruiseKnots,
        targetKnots: spec.cruiseKnots,
        maxKnots: spec.maxKnots,
        depth,
        targetDepth: depth,
        pitch: 0,
        roll: 0,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        baseNoiseDb: spec.baseNoiseDb,
        currentNoiseDb: spec.baseNoiseDb,
        aiState: 'patrol',
        suspicion: 0,
        lastKnownPlayerX: null,
        lastKnownPlayerZ: null,
        lastKnownPlayerTime: -999,
        patrolPoints: sv.patrolPoints.length > 0 ? sv.patrolPoints.map((p) => ({ ...p })) : [{ x: sv.x, z: sv.z }],
        patrolIndex: sv.patrolPoints.length > 1 ? 1 : 0,
        torpedoesWire: spec.torpedoesWire,
        torpedoesAcoustic: spec.torpedoesAcoustic,
        missilesExplosive: spec.missilesExplosive,
        missilesChaff: spec.missilesChaff,
        flares: spec.flares,
        chaffs: spec.chaffs,
        weaponCooldown: 9 + Math.random() * 6,
        pingCooldown: 14 + Math.random() * 14,
        cmCooldown: 0,
        stateTimer: 0,
        sinkTilt: 0,
        sinkRoll: 0,
        silentMode: false,
        jammedFactor: 0,
        propAngle: 0,
        radarAngle: Math.random() * Math.PI * 2,
      };
    });

    this.spawnAmbients(def);

    // Apply scripted initial faults (e.g. Mission 07 emergency)
    if (def.initialFaults && def.initialFaults.length > 0) {
      this.player.hull = 76;
      for (const fk of def.initialFaults) {
        const sys = this.getSystem(fk);
        if (sys) {
          sys.faulted = true;
          sys.integrity = 38;
        }
      }
      this.pushEvent('fault_flooding', 0);
      this.schedule(2.4, () => this.pushEvent('fault_engine', 0));
      this.schedule(4.6, () => this.pushEvent('fault_sonar', 0));
    } else {
      this.pushEvent('mission_start', 0);
      this.schedule(2.8, () => this.pushEvent('engine_ok', 0));
      this.schedule(5.2, () => this.pushEvent('weapons_ok', 0));
    }
  }

  private spawnAmbients(def: MissionDefinition): void {
    const amb: AmbientEntity[] = [];
    // Shipwrecks grounded flush on seabed
    for (const w of def.wrecks) {
      const groundY = seabedHeightAt(w.x, w.z);
      amb.push({
        id: w.id,
        kind: 'shipwreck',
        name: w.name,
        x: w.x,
        y: groundY,
        z: w.z,
        heading: ((w.x * 13 + w.z * 7) % 360 + 360) % 360,
        speed: 0,
        radius: 36,
        noiseDb: 38, // faint metallic current creak for passive sonar at short range
        homeX: w.x,
        homeZ: w.z,
        phase: 0,
        inspected: false,
      });
    }

    // Swimming schooling fish near start & across basin
    const schoolCenters = [
      { x: 48, z: 22, y: -22 },
      { x: -72, z: -18, y: -32 },
      { x: 185, z: -165, y: -42 },
      { x: -290, z: -310, y: -36 },
      { x: 340, z: 260, y: -48 },
      { x: -480, z: 180, y: -30 },
    ];
    schoolCenters.forEach((sc, i) => {
      amb.push({
        id: `fish-${i + 1}`,
        kind: 'fish_school',
        name: `魚群-${i + 1}`,
        x: sc.x,
        y: Math.max(seabedHeightAt(sc.x, sc.z) + 18, sc.y),
        z: sc.z,
        heading: i * 62,
        speed: 4.5,
        radius: 26,
        noiseDb: 62,
        homeX: sc.x,
        homeZ: sc.z,
        phase: i * 1.3,
        inspected: false,
      });
    });

    // Whales gliding majestically through deeper ocean layers
    const whaleSpots = [
      { x: -165, z: -140, y: -44, name: 'ザトウクジラ' },
      { x: 420, z: -80, y: -62, name: 'シロナガスクジラ' },
      { x: -380, z: 420, y: -56, name: 'マッコウクジラ' },
    ];
    whaleSpots.forEach((ws, i) => {
      amb.push({
        id: `whale-${i + 1}`,
        kind: 'whale',
        name: ws.name,
        x: ws.x,
        y: Math.max(seabedHeightAt(ws.x, ws.z) + 22, ws.y),
        z: ws.z,
        heading: i * 115 + 30,
        speed: 6.2,
        radius: 18,
        noiseDb: 74,
        homeX: ws.x,
        homeZ: ws.z,
        phase: i * 2.1,
        inspected: false,
      });
    });

    // Major seamount acoustic landmarks
    for (const sm of SEAMOUNT_FEATURES) {
      amb.push({
        id: sm.id,
        kind: 'seamount',
        name: sm.name,
        x: sm.x,
        y: seabedHeightAt(sm.x, sm.z),
        z: sm.z,
        heading: 0,
        speed: 0,
        radius: sm.radius * 0.45,
        noiseDb: 24, // primarily picked up via active ping echoes
        homeX: sm.x,
        homeZ: sm.z,
        phase: 0,
        inspected: false,
      });
    }

    this.ambients = amb;
  }

  private schedule(delaySec: number, fn: () => void): void {
    this.delayedTimers.push({ at: this.simTime + delaySec, fn });
  }

  getSystem(key: SystemKey): SystemState | undefined {
    return this.player.systems.find((s) => s.key === key);
  }

  private isFaulted(key: SystemKey): boolean {
    return Boolean(this.getSystem(key)?.faulted);
  }

  private getTrackCode(entityId: string, prefix: 'S' | 'T' | 'B' | 'L'): string {
    const existing = this.trackCodes.get(entityId);
    if (existing) return existing;
    const label =
      prefix === 'T' ? 'TORP' : prefix === 'B' ? 'BIO' : prefix === 'L' ? 'GEO' : 'SIERRA';
    const code = `${label}-${String(this.nextTrackNum++).padStart(2, '0')}`;
    this.trackCodes.set(entityId, code);
    return code;
  }

  pushMessage(role: CrewRole, text: string, priority: MessagePriority = 'info', whispered = false): void {
    const msg: CrewMessage = {
      id: this.nextId++,
      role,
      roleName: CREW_ROLE_NAMES[role],
      text,
      timestamp: this.simTime,
      priority,
      whispered,
    };
    this.messages.unshift(msg);
    if (this.messages.length > 48) this.messages.length = 48;
    if (this.phase === 'playing') {
      this.sound.playCrewBroadcast(text, priority, whispered);
    }
  }

  private pushEvent(eventKey: string, cooldownSec = 8, vars?: Record<string, string>): boolean {
    const picked = this.dialogue.pick(eventKey, this.simTime, {
      silent: this.player.silentRunning,
      cooldownSec,
      vars,
    });
    if (!picked) return false;
    this.pushMessage(picked.role, picked.text, picked.priority, picked.whispered);
    return true;
  }

  // --- Player Command Actions (every HUD button delegates here) ---

  setViewMode(mode: ViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    if (mode === 'periscope') {
      this.player.periscopeBearing = this.player.heading;
    }
    if (mode === 'first_person') {
      this.player.walkX = 0;
      this.player.walkZ = -2.25;
      this.player.walkYaw = 0;
      this.player.walkPitch = -0.04;
      this.player.currentRoom = 'helm';
    }
    this.sound.playSwitch();
  }

  setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.sound.playSwitch();
  }

  teleportToRoom(roomId: RoomId): void {
    const meta = SUBMARINE_ROOMS.find((r) => r.id === roomId);
    if (!meta) return;
    this.player.walkX = 0;
    this.player.walkZ = meta.zCenter + 0.65;
    this.player.walkYaw = 0;
    this.player.walkPitch = -0.04;
    this.player.currentRoom = roomId;
    this.sound.playSwitch();
  }

  adjustThrottle(delta: number): void {
    const maxStep: ThrottleStep = this.player.silentRunning ? 2 : 5;
    const next = Math.max(-2, Math.min(maxStep, this.player.throttle + delta)) as ThrottleStep;
    if (next !== this.player.throttle) {
      this.player.throttle = next;
      this.sound.playSwitch();
    }
  }

  setThrottle(step: ThrottleStep): void {
    const maxStep: ThrottleStep = this.player.silentRunning && step > 2 ? 2 : step;
    this.player.throttle = maxStep;
    this.sound.playSwitch();
  }

  cycleSpeedStep(): void {
    const maxStep: ThrottleStep = this.player.silentRunning ? 2 : 5;
    const next = this.player.throttle >= maxStep ? 1 : ((Math.max(0, this.player.throttle) + 1) as ThrottleStep);
    this.player.throttle = next;
    this.sound.playSwitch();
  }

  allStop(): void {
    this.player.throttle = 0;
    this.player.autopilotHeading = null;
    this.player.autopilotPoint = null;
    this.sound.playSwitch();
  }

  setTargetDepth(depth: number): void {
    const clamped = Math.max(0, Math.min(340, Math.round(depth)));
    this.player.targetDepth = clamped;
    this.sound.playSwitch();
  }

  setAutopilotPoint(x: number, z: number): void {
    this.player.autopilotPoint = { x, z };
    this.player.autopilotHeading = bearingBetween(this.player.x, this.player.z, x, z);
    this.sound.playSwitch();
  }

  clearAutopilot(): void {
    this.player.autopilotPoint = null;
    this.player.autopilotHeading = null;
    this.sound.playSwitch();
  }

  toggleSilentRunning(): void {
    this.player.silentRunning = !this.player.silentRunning;
    this.sound.playSwitch();
    if (this.player.silentRunning) {
      if (this.player.throttle > 2) this.player.throttle = 2;
      if (this.player.throttle < -1) this.player.throttle = -1;
      this.player.sonarMode = 'passive';
      this.pushEvent('silent_on', 1);
    } else {
      this.pushEvent('silent_off', 1);
    }
  }

  triggerEmergencyBlow(): void {
    if (this.player.emergencyBlowCooldown > 0) return;
    if (this.player.silentRunning) {
      this.player.silentRunning = false;
    }
    this.player.emergencyBlowTimer = 7.5;
    this.player.emergencyBlowCooldown = 28;
    this.player.targetDepth = 0;
    this.player.transientNoise = Math.max(this.player.transientNoise, 46);
    this.sound.playEmergencyBlow();
    this.pushEvent('emergency_blow', 2);
  }

  setSonarMode(mode: SonarMode): void {
    if (mode === 'active' && this.player.silentRunning) {
      this.pushMessage('sonar', '静粛航行中はアクティブソナーが制限されています。解除してから切替えてください。', 'warning', true);
      return;
    }
    this.player.sonarMode = mode;
    this.sound.playSwitch();
    if (mode === 'active' && this.player.pingCooldown <= 0) {
      this.triggerActivePing();
    }
  }

  triggerActivePing(): void {
    if (this.player.silentRunning) {
      this.pushMessage('sonar', '静粛航行中のため音波発振は封止されています。', 'warning', true);
      return;
    }
    if (this.player.pingCooldown > 0) return;
    if (this.player.power < 3) {
      this.pushEvent('power_low', 4);
      return;
    }
    this.player.sonarMode = 'active';
    this.player.pingCooldown = this.isFaulted('sonar') ? 9.5 : 5.2;
    this.player.power = Math.max(0, this.player.power - 2.2);
    this.player.transientNoise = Math.max(this.player.transientNoise, 42);
    this.pingWaves.push({
      id: this.uid('png'),
      faction: 'player',
      originX: this.player.x,
      originZ: this.player.z,
      radius: 12,
      maxRadius: this.isFaulted('sonar') ? 1050 : 1850,
      alpha: 1,
    });

    // Compute nearest solid echo delay for realistic underwater reflection sound
    let nearest = Infinity;
    for (const v of this.vessels) {
      if (v.aiState === 'destroyed') continue;
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      if (d < nearest) nearest = d;
    }
    const echoDelay = nearest < 1800 ? (nearest * 2) / 1150 : undefined;
    this.sound.playSonarPing(echoDelay, false);
    this.pushEvent('active_ping', 9);

    // Every living hostile vessel hears active ping wave depending on range
    for (const v of this.vessels) {
      if (!v.isHostile || v.aiState === 'destroyed') continue;
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      const occ = computeTerrainOcclusion(this.player.x, this.player.y, this.player.z, v.x, v.y, v.z);
      const spec = VESSEL_SPECS[v.vesselClass];
      if (d < 1750 * spec.sensorRating && occ < 0.78) {
        const gain = (1 - d / 1900) * 58 * (1 - occ * 0.6) * (1 - v.jammedFactor * 0.45);
        v.suspicion = Math.min(100, v.suspicion + Math.max(12, gain));
        const err = (1 - v.suspicion / 100) * 140 + v.jammedFactor * 220;
        v.lastKnownPlayerX = this.player.x + (Math.random() - 0.5) * err;
        v.lastKnownPlayerZ = this.player.z + (Math.random() - 0.5) * err;
        v.lastKnownPlayerTime = this.simTime;
      }
    }
  }

  selectContact(id: string | null): void {
    this.selectedContactId = id;
    this.sound.playSwitch();
  }

  selectWeapon(id: string | null): void {
    this.selectedWeaponId = id;
    this.sound.playSwitch();
  }

  setSelectedTorpedoType(type: TorpedoType): void {
    this.player.selectedTorpedoType = type;
    this.sound.playSwitch();
  }

  setSelectedMissileType(type: MissileType): void {
    this.player.selectedMissileType = type;
    this.sound.playSwitch();
  }

  reloadTubeWithType(tubeIndex: number, type: TorpedoType): void {
    const tube = this.player.tubes[tubeIndex];
    if (!tube || tube.state === 'reloading') return;
    const stock = type === 'wire' ? this.player.ammo.torpedoWire : this.player.ammo.torpedoAcoustic;
    if (stock <= 0) return;
    tube.loadedType = type;
    tube.reloadProgress = 0.25;
    tube.state = 'reloading';
    this.sound.playSwitch();
  }

  fireTorpedo(typeOverride?: TorpedoType, tubeIndexOverride?: number): boolean {
    const desiredType = typeOverride ?? this.player.selectedTorpedoType;
    const stockKey = desiredType === 'wire' ? 'torpedoWire' : 'torpedoAcoustic';
    if (this.player.ammo[stockKey] <= 0) {
      this.pushMessage('weapons', `${desiredType === 'wire' ? '有線誘導' : '音響追跡'}魚雷の残弾がありません。`, 'warning', this.player.silentRunning);
      return false;
    }

    let tube: TorpedoTube | undefined;
    if (tubeIndexOverride !== undefined) {
      const candidate = this.player.tubes[tubeIndexOverride];
      if (candidate && candidate.state === 'ready') tube = candidate;
    } else {
      tube =
        this.player.tubes.find((t) => t.state === 'ready' && t.loadedType === desiredType) ??
        this.player.tubes.find((t) => t.state === 'ready');
    }

    if (!tube) {
      this.pushMessage('weapons', '発射可能な魚雷発射管がありません。装填完了まで待機してください。', 'warning', this.player.silentRunning);
      return false;
    }

    this.player.ammo[stockKey] -= 1;
    tube.loadedType = desiredType;
    tube.state = 'reloading';
    tube.reloadProgress = 0;

    const selected = this.contacts.find((c) => c.id === this.selectedContactId);
    const launchHeading = selected ? selected.bearing : this.player.heading;
    const launchDepth = selected ? Math.max(4, Math.min(280, selected.depth)) : Math.max(6, -this.player.y);
    const dir = headingToDir(this.player.heading);

    const w: WeaponEntity = {
      id: this.uid('trp'),
      kind: 'torpedo',
      faction: 'player',
      ownerId: 'player',
      torpedoType: desiredType,
      x: this.player.x + dir.x * 32,
      y: Math.min(-3.5, this.player.y),
      z: this.player.z + dir.z * 32,
      vx: dir.x * TORPEDO_SPEED_MPS,
      vy: 0,
      vz: dir.z * TORPEDO_SPEED_MPS,
      heading: this.player.heading,
      pitch: 0,
      speed: TORPEDO_SPEED_MPS,
      targetHeading: launchHeading,
      targetDepth: launchDepth,
      targetEntityId: desiredType === 'wire' && selected ? selected.entityId : null,
      targetX: selected ? selected.estX : this.player.x + dir.x * 1200,
      targetZ: selected ? selected.estZ : this.player.z + dir.z * 1200,
      distanceTraveled: 0,
      maxRange: TORPEDO_MAX_RANGE,
      life: 0,
      maxLife: TORPEDO_MAX_LIFE,
      wireConnected: desiredType === 'wire',
      wireIntegrity: desiredType === 'wire' ? 100 : 0,
      seekerState: desiredType === 'wire' ? 'wire_guided' : 'arming',
      seekerConfidence: desiredType === 'wire' ? 100 : 60,
      alive: true,
      terminateTimer: 0,
      jammedErrorX: 0,
      jammedErrorZ: 0,
    };

    tube.activeWeaponId = w.id;
    this.weapons.push(w);
    this.selectedWeaponId = w.id;
    this.stats.torpedoesFired += 1;
    this.player.transientNoise = Math.max(this.player.transientNoise, 24);
    this.sound.playTorpedoLaunch();
    this.pushEvent(desiredType === 'wire' ? 'torpedo_launch_wire' : 'torpedo_launch_acoustic', 1);
    return true;
  }

  steerWireTorpedo(weaponId: string, headingDeg: number, depthMeters: number): void {
    const w = this.weapons.find((item) => item.id === weaponId);
    if (!w || w.faction !== 'player' || w.kind !== 'torpedo' || w.torpedoType !== 'wire' || !w.wireConnected) {
      return;
    }
    w.targetHeading = normalizeAngle(headingDeg);
    w.targetDepth = Math.max(2, Math.min(310, depthMeters));
    w.targetEntityId = null; // Manual wire helm override
  }

  guideWireTorpedoToSelected(weaponId: string): void {
    const w = this.weapons.find((item) => item.id === weaponId);
    const c = this.contacts.find((item) => item.id === this.selectedContactId);
    if (!w || !c || !w.wireConnected) return;
    w.targetEntityId = c.entityId;
    w.targetHeading = bearingBetween(w.x, w.z, c.estX, c.estZ);
    w.targetDepth = Math.max(3, c.depth);
    this.sound.playSwitch();
  }

  selfDestructTorpedo(weaponId: string, reason = '手動指令による任務終了'): void {
    const w = this.weapons.find((item) => item.id === weaponId);
    if (!w || w.faction !== 'player' || w.kind !== 'torpedo' || !w.alive) return;
    if (w.seekerState === 'terminating') return;
    w.wireConnected = false;
    w.wireIntegrity = 0;
    w.wireLossReason = reason;
    w.seekerState = 'terminating';
    w.terminateTimer = 1.6;
    this.sound.playSwitch();
    this.pushMessage('weapons', `魚雷 ${w.id.toUpperCase()} の通信を解除、安全自爆処理に入ります。`, 'warning', this.player.silentRunning);
  }

  fireMissile(typeOverride?: MissileType): boolean {
    const mType = typeOverride ?? this.player.selectedMissileType;
    if (this.player.missileCooldown > 0) return false;
    const currentDepth = -this.player.y;
    if (currentDepth > MISSILE_MAX_DEPTH) {
      this.pushMessage(
        'weapons',
        `ミサイル発射には深度${MISSILE_MAX_DEPTH}m以浅が必要です（現在 ${Math.round(currentDepth)}m）。`,
        'warning',
        this.player.silentRunning,
      );
      return false;
    }
    const stockKey = mType === 'explosive' ? 'missileExplosive' : 'missileChaff';
    if (this.player.ammo[stockKey] <= 0) {
      this.pushMessage(
        'weapons',
        `${mType === 'explosive' ? '爆発型' : '非爆発型妨害(チャフ)'}ミサイルの残弾がありません。`,
        'warning',
        this.player.silentRunning,
      );
      return false;
    }

    const selected = this.contacts.find((c) => c.id === this.selectedContactId);
    let targetX: number;
    let targetZ: number;
    let targetEntityId: string | null = null;
    if (selected) {
      targetX = selected.estX;
      targetZ = selected.estZ;
      targetEntityId = selected.entityId;
    } else if (this.player.autopilotPoint) {
      targetX = this.player.autopilotPoint.x;
      targetZ = this.player.autopilotPoint.z;
    } else {
      const dir = headingToDir(this.viewMode === 'periscope' ? this.player.periscopeBearing : this.player.heading);
      targetX = this.player.x + dir.x * 780;
      targetZ = this.player.z + dir.z * 780;
    }

    this.player.ammo[stockKey] -= 1;
    this.player.missileCooldown = 7.5;
    if (this.player.silentRunning) {
      this.player.silentRunning = false;
    }

    const bearing = bearingBetween(this.player.x, this.player.z, targetX, targetZ);
    const m: WeaponEntity = {
      id: this.uid('msl'),
      kind: 'missile',
      faction: 'player',
      ownerId: 'player',
      missileType: mType,
      x: this.player.x,
      y: this.player.y + 4.5,
      z: this.player.z,
      vx: 0,
      vy: 34,
      vz: 0,
      heading: bearing,
      pitch: Math.PI / 2,
      speed: 34,
      targetHeading: bearing,
      targetDepth: 0,
      targetEntityId,
      targetX,
      targetZ,
      distanceTraveled: 0,
      maxRange: 2500,
      life: 0,
      maxLife: 34,
      wireConnected: false,
      wireIntegrity: 0,
      seekerState: 'tracking',
      seekerConfidence: 92,
      missilePhase: currentDepth > 3 ? 'breach' : 'boost',
      alive: true,
      terminateTimer: 0,
      jammedErrorX: 0,
      jammedErrorZ: 0,
    };

    this.weapons.push(m);
    this.selectedWeaponId = m.id;
    this.stats.missilesFired += 1;
    this.player.transientNoise = Math.max(this.player.transientNoise, 38);
    this.sound.playMissileLaunch();
    this.pushEvent(mType === 'explosive' ? 'missile_launch_explosive' : 'missile_launch_chaff', 1);
    return true;
  }

  deployCountermeasure(kind: 'flare' | 'chaff'): boolean {
    if (kind === 'flare') {
      if (this.player.flareCooldown > 0 || this.player.ammo.flare <= 0) return false;
      this.player.ammo.flare -= 1;
      this.player.flareCooldown = 5.5;
    } else {
      if (this.player.chaffCooldown > 0 || this.player.ammo.chaff <= 0) return false;
      this.player.ammo.chaff -= 1;
      this.player.chaffCooldown = 6.5;
    }

    const dir = headingToDir(this.player.heading + 180 + (Math.random() - 0.5) * 40);
    this.spawnCountermeasure(
      kind,
      'player',
      this.player.x + dir.x * 20,
      kind === 'chaff' ? Math.max(-24, this.player.y + 8) : this.player.y + 1,
      this.player.z + dir.z * 20,
      dir.x * 7,
      kind === 'chaff' ? 3.5 : 0.4,
      dir.z * 7,
      kind === 'flare' ? 16 : 19,
      kind === 'flare' ? 95 : 185,
    );
    this.sound.playCountermeasure(kind);
    if (kind === 'flare') {
      this.pushEvent('flare_deploy', 1);
    } else {
      this.pushEvent('chaff_disperse', 1);
      this.pushEvent('sonar_noise_spike', 5);
    }
    return true;
  }

  private spawnCountermeasure(
    kind: 'flare' | 'chaff',
    faction: 'player' | 'enemy',
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    radius: number,
  ): void {
    this.countermeasures.push({
      id: this.uid(kind === 'flare' ? 'flr' : 'chf'),
      kind,
      faction,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      life: 0,
      maxLife,
      radius,
      strength: 1,
    });
  }

  startRepair(key: SystemKey): void {
    const sys = this.getSystem(key);
    if (!sys || (!sys.faulted && sys.integrity >= 100) || sys.repairing) return;
    sys.repairing = true;
    this.sound.playSwitch();
    this.pushEvent('repair_started', 1, { name: sys.label });
  }

  startRepairInRoom(room: RoomId): void {
    const localFault = this.player.systems.find((s) => s.room === room && s.faulted && !s.repairing);
    const anyFault = localFault ?? this.player.systems.find((s) => s.faulted && !s.repairing);
    if (anyFault) {
      this.startRepair(anyFault.key);
    } else {
      this.pushMessage('mechanic', '現在修理が必要な故障区画はありません。全系統正常です。', 'routine', this.player.silentRunning);
    }
  }

  requestCrewStatusReport(): void {
    this.sound.playSwitch();
    const faulted = this.player.systems.filter((s) => s.faulted);
    if (faulted.length > 0) {
      this.pushMessage(
        'xo',
        `現在、${faulted.map((f) => f.label).join('・')}に異常が発生中。至急修理を進めます。`,
        'warning',
        this.player.silentRunning,
      );
    } else {
      this.pushEvent('engine_ok', 0);
      this.schedule(1.5, () => this.pushEvent('helm_ok', 0));
      this.schedule(3.0, () => this.pushEvent('comms_ok', 0));
    }
  }

  setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.sound.playSwitch();
    if (weather === 'storm') this.pushEvent('weather_storm', 3);
    if (weather === 'fog') this.pushEvent('weather_fog', 3);
  }

  setTimeOfDay(hour: number): void {
    this.timeOfDay = ((hour % 24) + 24) % 24;
    this.sound.playSwitch();
  }

  adjustPeriscope(deltaBearing: number, zoomStep?: number): void {
    this.player.periscopeBearing = normalizeAngle(this.player.periscopeBearing + deltaBearing);
    if (zoomStep !== undefined) {
      const levels = [1, 2.5, 6];
      const idx = levels.indexOf(this.player.periscopeZoom);
      const nextIdx = Math.max(0, Math.min(levels.length - 1, (idx === -1 ? 0 : idx) + zoomStep));
      if (levels[nextIdx] !== this.player.periscopeZoom) {
        this.player.periscopeZoom = levels[nextIdx];
        this.sound.playSwitch();
      }
    }
  }

  setPeriscopeZoom(zoom: number): void {
    this.player.periscopeZoom = zoom;
    this.sound.playSwitch();
  }

  togglePeriscopeNightVision(): void {
    this.player.periscopeNightVision = !this.player.periscopeNightVision;
    this.sound.playSwitch();
  }

  // --- Per-Frame Step ---

  step(rawDt: number, input: PilotInput): void {
    const dt = Math.min(0.08, Math.max(0.001, rawDt));

    if (this.phase === 'title') {
      this.simTime += dt;
      this.player.propAngle += dt * 4.5;
      this.player.heading = normalizeAngle(18 + Math.sin(this.simTime * 0.08) * 14);
      this.player.pitch = Math.sin(this.simTime * 0.35) * 0.028;
      this.player.roll = Math.cos(this.simTime * 0.28) * 0.03;
      this.updateAmbients(dt);
      this.sound.updateContinuous(dt, false, {
        rpm: 0.25,
        depth: 24,
        silent: false,
        inInterior: false,
        weather: this.weather,
        incomingTorpedo: false,
        hasFault: false,
        flooding: false,
        engineFault: false,
      });
      return;
    }

    if (this.phase !== 'playing') {
      this.sound.updateContinuous(dt, false, {
        rpm: 0,
        depth: -this.player.y,
        silent: this.player.silentRunning,
        inInterior: false,
        weather: this.weather,
        incomingTorpedo: false,
        hasFault: false,
        flooding: false,
        engineFault: false,
      });
      return;
    }

    this.simTime += dt;
    this.stats.elapsedSec += dt;

    // Delayed crew follow-up events
    for (let i = this.delayedTimers.length - 1; i >= 0; i--) {
      if (this.simTime >= this.delayedTimers[i].at) {
        const fn = this.delayedTimers[i].fn;
        this.delayedTimers.splice(i, 1);
        fn();
      }
    }

    // Slow continuous 24h day-night cycle (1 game hour ≈ 48 real seconds)
    this.timeOfDay = (this.timeOfDay + dt / 48) % 24;
    this.updateWeather(dt);
    this.updatePlayer(dt, input);
    this.updateSystemsAndRepairs(dt);
    this.updateAmbients(dt);
    this.updateVesselsAI(dt);
    this.updateWeapons(dt);
    this.updateCountermeasuresAndPlumes(dt);
    this.updateSonarAndDetection(dt);
    this.updatePeriscopeTarget();
    this.updateObjectivesAndOutcome();

    // Periodic ambient crew check-in so bridge feels alive without spamming
    this.routineReportTimer -= dt;
    if (this.routineReportTimer <= 0) {
      this.routineReportTimer = this.player.silentRunning ? 52 : 36;
      const pool = ['engine_ok', 'helm_ok', 'comms_ok', 'weapons_ok'];
      this.pushEvent(pool[Math.floor(Math.random() * pool.length)], 32);
    }

    const incomingTorpedo = this.countIncomingTorpedoes() > 0;
    const hasFault = this.player.systems.some((s) => s.faulted);
    this.sound.updateContinuous(dt, true, {
      rpm: this.player.engineRpm,
      depth: -this.player.y,
      silent: this.player.silentRunning,
      inInterior: this.viewMode === 'first_person' || this.viewMode === 'walk',
      weather: this.weather,
      incomingTorpedo,
      hasFault,
      flooding: this.isFaulted('flooding'),
      engineFault: this.isFaulted('engine'),
    });
  }

  private updateWeather(dt: number): void {
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    }
    if (this.weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 7 + Math.random() * 11;
        if (-this.player.y < 60 || this.viewMode === 'periscope') {
          this.sound.playThunder();
        }
      }
    }

    // Dynamic ambient sea noise floor
    const weatherNoise =
      this.weather === 'storm' ? 60 : this.weather === 'rain' ? 49 : this.weather === 'fog' ? 41 : 37;
    this.player.ambientNoiseDb = weatherNoise + this.player.sedimentTurbidity * 22 + this.player.chaffInterference * 16;

    // Gentle organic weather shift every ~2 minutes in free/explore modes
    if (this.mode === 'free' || this.mode === 'explore') {
      this.weatherChangeTimer -= dt;
      if (this.weatherChangeTimer <= 0) {
        this.weatherChangeTimer = 110 + Math.random() * 70;
        const seq: WeatherType[] = ['clear', 'fog', 'rain', 'storm'];
        const next = seq[Math.floor(Math.random() * seq.length)];
        if (next !== this.weather) {
          this.weather = next;
          if (next === 'storm') this.pushEvent('weather_storm', 30);
          if (next === 'fog') this.pushEvent('weather_fog', 30);
        }
      }
    }
  }

  private updatePlayer(dt: number, input: PilotInput): void {
    const p = this.player;
    const walking = this.viewMode === 'walk';

    // Cooldowns
    p.pingCooldown = Math.max(0, p.pingCooldown - dt);
    p.missileCooldown = Math.max(0, p.missileCooldown - dt);
    p.flareCooldown = Math.max(0, p.flareCooldown - dt);
    p.chaffCooldown = Math.max(0, p.chaffCooldown - dt);
    p.emergencyBlowCooldown = Math.max(0, p.emergencyBlowCooldown - dt);
    p.transientNoise = Math.max(0, p.transientNoise - dt * 6.5);

    // Reloading torpedo tubes
    for (const tube of p.tubes) {
      if (tube.state === 'reloading') {
        const stock = tube.loadedType === 'wire' ? p.ammo.torpedoWire : p.ammo.torpedoAcoustic;
        const otherStock = tube.loadedType === 'wire' ? p.ammo.torpedoAcoustic : p.ammo.torpedoWire;
        if (stock <= 0 && otherStock > 0) {
          tube.loadedType = tube.loadedType === 'wire' ? 'acoustic' : 'wire';
        }
        const activeStock = tube.loadedType === 'wire' ? p.ammo.torpedoWire : p.ammo.torpedoAcoustic;
        if (activeStock <= 0) {
          tube.state = 'empty';
          tube.reloadProgress = 0;
        } else {
          const speedMul = p.silentRunning ? 0.55 : 1.0;
          tube.reloadProgress = Math.min(1, tube.reloadProgress + (dt / 10.5) * speedMul);
          if (tube.reloadProgress >= 1) {
            tube.state = 'ready';
          }
        }
      } else if (tube.state === 'empty') {
        if (p.ammo.torpedoWire > 0) {
          tube.loadedType = 'wire';
          tube.state = 'reloading';
        } else if (p.ammo.torpedoAcoustic > 0) {
          tube.loadedType = 'acoustic';
          tube.state = 'reloading';
        }
      }
    }

    // Steering / Rudder input
    let rudderTarget = 0;
    if (!walking && this.viewMode !== 'periscope') {
      if (input.turnLeft) rudderTarget -= 1;
      if (input.turnRight) rudderTarget += 1;
      if (input.turnAuxLeft) rudderTarget -= 0.45;
      if (input.turnAuxRight) rudderTarget += 0.45;
      if (rudderTarget !== 0) {
        p.autopilotHeading = null;
        p.autopilotPoint = null;
      }
    }

    if (rudderTarget === 0 && p.autopilotPoint) {
      const distWp = Math.hypot(p.autopilotPoint.x - p.x, p.autopilotPoint.z - p.z);
      if (distWp < 38) {
        p.autopilotPoint = null;
        p.autopilotHeading = null;
      } else {
        p.autopilotHeading = bearingBetween(p.x, p.z, p.autopilotPoint.x, p.autopilotPoint.z);
      }
    }

    if (rudderTarget === 0 && p.autopilotHeading !== null) {
      const diff = shortestAngleDiff(p.heading, p.autopilotHeading);
      rudderTarget = Math.max(-1, Math.min(1, diff / 28));
    }

    if (this.isFaulted('steering')) {
      rudderTarget = rudderTarget * 0.45 + Math.sin(this.simTime * 0.7) * 0.24;
    }

    p.rudder += (rudderTarget - p.rudder) * (1 - Math.exp(-3.2 * dt));

    // Propulsion speed & heavy submarine inertia
    let targetKnots = THROTTLE_LABELS[p.throttle].targetKnots;
    if (p.silentRunning && targetKnots > 10) targetKnots = 10;
    if (this.isFaulted('engine')) targetKnots *= 0.48;
    if (p.fuel <= 0.1) targetKnots = Math.max(-3, Math.min(6, targetKnots));
    if (p.power <= 0.1) targetKnots *= 0.45;

    const prevKnots = p.speedKnots;
    p.speedKnots += (targetKnots - p.speedKnots) * (1 - Math.exp(-0.55 * dt));
    const accelMag = Math.abs(p.speedKnots - prevKnots) / dt;
    const targetRpm = targetKnots / 30;
    p.engineRpm += (targetRpm - p.engineRpm) * (1 - Math.exp(-1.1 * dt));
    p.propAngle += dt * (p.engineRpm * 24 + (Math.abs(p.speedKnots) > 0.2 ? 0.6 : 0));

    // Turn authority scales naturally with water flow over stern rudder (plus gentle bow thruster at zero speed)
    const flowFactor = 0.28 + Math.min(1, Math.abs(p.speedKnots) / 14) * 0.92;
    const reverseSign = p.speedKnots < -0.5 ? -1 : 1;
    const turnRateDeg = p.rudder * 16.5 * flowFactor * reverseSign;
    p.heading = normalizeAngle(p.heading + turnRateDeg * dt);

    // Subtle realistic inward/outward banking roll on turn
    const targetRoll = -p.rudder * Math.min(1, Math.abs(p.speedKnots) / 22) * 0.17;
    p.roll += (targetRoll - p.roll) * (1 - Math.exp(-2.4 * dt));

    // Diving & surfacing vertical inertia
    let manualDive = 0;
    if (!walking) {
      if (input.ascend) manualDive += 1;
      if (input.dive) manualDive -= 1;
      if (manualDive !== 0) {
        p.targetDepth = null;
      }
    }
    let desiredVy = 0;
    if (p.emergencyBlowTimer > 0) {
      p.emergencyBlowTimer = Math.max(0, p.emergencyBlowTimer - dt);
      desiredVy = 15.5;
    } else if (manualDive !== 0) {
      desiredVy = manualDive * (4.4 + Math.min(1, Math.abs(p.speedKnots) / 18) * 5.0);
    } else if (p.targetDepth !== null) {
      const currentDepth = -p.y;
      const err = currentDepth - p.targetDepth; // >0 means too deep, need +vy
      desiredVy = Math.max(-7.6, Math.min(7.6, err * 0.34));
    }

    // Active flooding pulls submarine down steadily
    if (this.isFaulted('flooding')) {
      desiredVy -= 4.2;
      p.hull = Math.max(0, p.hull - dt * 0.92);
    }

    p.diveCmd += (Math.max(-1, Math.min(1, desiredVy / 8)) - p.diveCmd) * (1 - Math.exp(-3.0 * dt));
    const targetPitch = Math.max(-0.36, Math.min(0.42, desiredVy * 0.036));
    p.pitch += (targetPitch - p.pitch) * (1 - Math.exp(-2.2 * dt));

    // Horizontal displacement
    const dir = headingToDir(p.heading);
    const moveDist = p.speedKnots * KNOTS_TO_MPS * dt;
    p.x = Math.max(-WORLD_HALF_SIZE, Math.min(WORLD_HALF_SIZE, p.x + dir.x * moveDist));
    p.z = Math.max(-WORLD_HALF_SIZE, Math.min(WORLD_HALF_SIZE, p.z + dir.z * moveDist));
    p.y = Math.min(0, p.y + desiredVy * dt);
    this.stats.distanceKm += Math.abs(moveDist) / 1000;

    // Seabed ground collision
    const floorY = seabedHeightAt(p.x, p.z);
    if (p.y < floorY + 5.2) {
      const impactSpeed = Math.abs(desiredVy) + Math.abs(p.speedKnots) * 0.25;
      p.y = floorY + 5.2;
      if (p.targetDepth !== null && p.targetDepth > -(floorY + 12)) {
        p.targetDepth = Math.max(10, Math.round(-(floorY + 18)));
      }
      if (impactSpeed > 2.4) {
        p.hull = Math.max(0, p.hull - Math.min(12, impactSpeed * 0.9) * dt * 4.2);
        this.spawnSedimentPlume(p.x, floorY + 2, p.z, 78, 0.72);
        this.pushEvent('seabed_scrape', 9);
      }
    }

    // Crush depth hull stress
    const depth = -p.y;
    if (depth > 290) {
      this.pushEvent('crush_depth', 10);
      if (depth > 335) {
        p.hull = Math.max(0, p.hull - ((depth - 335) * 0.14 + 1.2) * dt);
      }
    }

    // Fuel & Battery/Power model
    const throttleRatio = Math.abs(p.engineRpm);
    const fuelDrain = (0.012 + throttleRatio * throttleRatio * 0.24) * (this.mode === 'campaign' && this.mission.id === 'm06' ? 1.45 : 0.72);
    p.fuel = Math.max(0, p.fuel - fuelDrain * dt);
    if (p.fuel < 20 && p.fuel > 0) this.pushEvent('fuel_low', 40);

    const snorkeling = depth <= 16 && !p.silentRunning && p.fuel > 0.2 && !this.isFaulted('power');
    if (snorkeling) {
      p.power = Math.min(100, p.power + 2.4 * dt);
      if (p.power < 75) this.pushEvent('snorkel_charge', 45);
    } else {
      const drain =
        (p.silentRunning ? 0.035 : 0.065) +
        throttleRatio * throttleRatio * 0.14 +
        (this.isFaulted('power') ? 0.45 : 0) +
        (this.isFaulted('flooding') ? 0.18 : 0);
      p.power = Math.max(0, p.power - drain * dt);
    }
    if (p.power < 22 && p.power > 0) this.pushEvent('power_low', 40);

    // Acoustic noise level calculation (dB)
    const base = p.silentRunning ? 22 : 30;
    const machinery = p.silentRunning ? 7 : snorkeling ? 24 : 15;
    const speedAbs = Math.abs(p.speedKnots);
    const cavitation = speedAbs > 15 ? Math.pow(speedAbs - 15, 1.55) * 1.18 : 0;
    const propulsion = speedAbs * (p.silentRunning ? 1.05 : 1.45) + cavitation + accelMag * 1.8;
    const faultCount = p.systems.filter((s) => s.faulted).length;
    const faults = faultCount * 11 + (this.isFaulted('engine') ? 9 : 0) + (this.isFaulted('flooding') ? 8 : 0);
    const transient = p.transientNoise;
    p.noiseBreakdown = {
      base: Math.round(base),
      propulsion: Math.round(propulsion),
      machinery: Math.round(machinery),
      faults: Math.round(faults),
      transient: Math.round(transient),
    };
    p.noiseDb = Math.max(30, Math.min(150, base + machinery + propulsion + faults + transient));

    // Breadcrumb trail for tactical sea chart
    this.trailTimer += dt;
    if (this.trailTimer >= 2.2) {
      this.trailTimer = 0;
      const last = this.playerTrail[this.playerTrail.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 16) {
        this.playerTrail.push({ x: p.x, z: p.z });
        if (this.playerTrail.length > 180) this.playerTrail.shift();
      }
    }

    // Track if ship hull dropped to zero
    if (p.hull <= 0) {
      this.finishMission(false, '船体耐久度が限界を下回り、艦は圧壊・沈没しました。');
    }
  }

  private updateSystemsAndRepairs(dt: number): void {
    for (const sys of this.player.systems) {
      if (!sys.repairing) continue;
      // Being physically inside the matching compartment during free-walk doubles repair speed!
      const inRoomBonus = this.viewMode === 'walk' && this.player.currentRoom === sys.room ? 2.0 : 1.0;
      const silentPenalty = this.player.silentRunning ? 0.65 : 1.0;
      sys.repairProgress += dt * 9.5 * inRoomBonus * silentPenalty;
      sys.integrity = Math.min(100, sys.integrity + dt * 7.2 * inRoomBonus * silentPenalty);
      if (sys.repairProgress >= 100) {
        sys.repairProgress = 0;
        sys.repairing = false;
        sys.faulted = false;
        sys.integrity = 100;
        if (sys.key === 'hull') {
          this.player.hull = Math.min(100, this.player.hull + 14);
        }
        this.pushEvent('repair_done', 0, { name: sys.label });
      }
    }
  }

  private triggerRandomFault(): void {
    const healthy = this.player.systems.filter((s) => !s.faulted);
    if (healthy.length === 0) return;
    const chosen = healthy[Math.floor(Math.random() * healthy.length)];
    chosen.faulted = true;
    chosen.integrity = 30 + Math.floor(Math.random() * 32);
    chosen.repairProgress = 0;
    this.pushEvent(faultEventKey(chosen.key), 2);
  }

  private updateAmbients(dt: number): void {
    for (const a of this.ambients) {
      if (a.kind === 'fish_school' || a.kind === 'whale') {
        a.phase += dt * (a.kind === 'whale' ? 0.16 : 0.34);
        const orbitR = a.kind === 'whale' ? 210 : 68;
        const targetX = a.homeX + Math.cos(a.phase) * orbitR;
        const targetZ = a.homeZ + Math.sin(a.phase) * orbitR;
        a.heading = bearingBetween(a.x, a.z, targetX, targetZ);
        const dir = headingToDir(a.heading);
        a.x += dir.x * a.speed * dt;
        a.z += dir.z * a.speed * dt;
      } else if (a.kind === 'shipwreck' && !a.inspected && this.phase === 'playing') {
        const d = Math.hypot(a.x - this.player.x, a.z - this.player.z);
        if (d <= 125) {
          a.inspected = true;
          this.stats.wrecksInspected += 1;
          this.sound.playContactBlip();
          this.pushEvent('wreck_inspected', 1, { name: a.name });
        }
      }
    }
  }

  private getTurbidityAlong(x1: number, z1: number, x2: number, z2: number): number {
    let total = 0;
    for (const pl of this.sedimentPlumes) {
      // Closest point on segment
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((pl.x - x1) * dx + (pl.z - z1) * dz) / len2));
      const cx = x1 + dx * t;
      const cz = z1 + dz * t;
      const d = Math.hypot(cx - pl.x, cz - pl.z);
      if (d < pl.radius) {
        total += (1 - d / pl.radius) * pl.intensity;
      }
    }
    return Math.min(1, total);
  }

  private getChaffAlong(x1: number, z1: number, x2: number, z2: number): number {
    let total = 0;
    for (const cm of this.countermeasures) {
      if (cm.kind !== 'chaff') continue;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((cm.x - x1) * dx + (cm.z - z1) * dz) / len2));
      const d = Math.hypot(x1 + dx * t - cm.x, z1 + dz * t - cm.z);
      if (d < cm.radius) {
        total += (1 - d / cm.radius) * cm.strength;
      }
    }
    return Math.min(1, total);
  }

  private updateVesselsAI(dt: number): void {
    const p = this.player;
    const playerDepth = -p.y;
    const ally = this.vessels.find((v) => v.isAlly && v.aiState !== 'destroyed');

    for (const v of this.vessels) {
      const spec = VESSEL_SPECS[v.vesselClass];
      v.radarAngle += dt * 1.9;
      v.propAngle += dt * (Math.abs(v.speedKnots) * 0.9 + 0.5);

      if (v.aiState === 'destroyed') {
        const floorY = seabedHeightAt(v.x, v.z);
        if (v.y > floorY + 2) {
          v.y -= dt * 7.5;
          v.sinkTilt = Math.min(0.62, v.sinkTilt + dt * 0.08);
          v.sinkRoll = Math.min(0.95, v.sinkRoll + dt * 0.11);
          if (v.y <= floorY + 2) {
            this.spawnSedimentPlume(v.x, floorY + 2, v.z, 128, 0.95);
          }
        }
        v.currentNoiseDb = 20;
        continue;
      }

      v.weaponCooldown = Math.max(0, v.weaponCooldown - dt);
      v.pingCooldown = Math.max(0, v.pingCooldown - dt);
      v.cmCooldown = Math.max(0, v.cmCooldown - dt);
      v.stateTimer += dt;

      // Enemy sensor interference from active player chaff clouds / chaff missiles
      const chaff = this.getChaffAlong(v.x, v.z, p.x, p.z);
      v.jammedFactor += (chaff - v.jammedFactor) * (1 - Math.exp(-3.0 * dt));

      // Symmetric acoustic noise emitted by vessel (submarines can also run quiet!)
      const ratio = v.speedKnots / Math.max(1, v.maxKnots);
      const cav = v.speedKnots > 17 ? (v.speedKnots - 17) * 1.8 : 0;
      const dmgNoise = v.hp < v.maxHp * 0.5 ? 12 : 0;
      const quietFactor = v.silentMode ? 0.72 : 1.0;
      v.currentNoiseDb = (v.baseNoiseDb + ratio * 28 + cav + dmgNoise) * quietFactor;

      if (v.isAlly) {
        const wp = v.patrolPoints[v.patrolIndex];
        if (wp) {
          const dist = Math.hypot(wp.x - v.x, wp.z - v.z);
          if (dist > 35) {
            v.targetHeading = bearingBetween(v.x, v.z, wp.x, wp.z);
            v.targetKnots = spec.cruiseKnots;
          } else if (v.patrolIndex < v.patrolPoints.length - 1) {
            v.patrolIndex += 1;
          } else {
            v.targetKnots = 0;
          }
        }
        this.integrateVesselMotion(v, dt);
        continue;
      }

      // Check incoming player threat weapon (triggers enemy evasive state + flare/chaff!)
      let incomingThreat: WeaponEntity | null = null;
      for (const w of this.weapons) {
        if (!w.alive || w.faction !== 'player') continue;
        const d = Math.hypot(w.x - v.x, w.z - v.z);
        if (d < (w.kind === 'missile' ? 540 : 410)) {
          incomingThreat = w;
          break;
        }
      }

      if (incomingThreat) {
        if (v.cmCooldown <= 0) {
          if (incomingThreat.kind === 'torpedo' && v.flares > 0) {
            v.flares -= 1;
            v.cmCooldown = 11;
            const back = headingToDir(v.heading + 180);
            this.spawnCountermeasure('flare', 'enemy', v.x + back.x * 22, v.y - 2, v.z + back.z * 22, back.x * 5, 0, back.z * 5, 14, 90);
          } else if (incomingThreat.kind === 'missile' && v.chaffs > 0) {
            v.chaffs -= 1;
            v.cmCooldown = 12;
            this.spawnCountermeasure('chaff', 'enemy', v.x, 16, v.z, (Math.random() - 0.5) * 8, 2, (Math.random() - 0.5) * 8, 16, 170);
          }
        }
        v.aiState = 'evade';
        const threatBrg = bearingBetween(v.x, v.z, incomingThreat.x, incomingThreat.z);
        v.targetHeading = normalizeAngle(threatBrg + 122);
        v.targetKnots = v.maxKnots;
        v.silentMode = false;
        this.integrateVesselMotion(v, dt);
        continue;
      }

      // Acoustic + surface radar detection of player
      const distP = Math.hypot(p.x - v.x, p.z - v.z);
      const occ = computeTerrainOcclusion(v.x, v.y, v.z, p.x, p.y, p.z);
      const turb = this.getTurbidityAlong(v.x, v.z, p.x, p.z);
      const receivedDb = p.noiseDb - distP * 0.036 - occ * 28 - turb * 19 - v.jammedFactor * 18;
      const noiseMargin = receivedDb - (p.ambientNoiseDb - 8);
      const radarExposed =
        !spec.isSubmarine &&
        distP < 1250 * (1 - v.jammedFactor * 0.65) &&
        (playerDepth < 6 || (playerDepth < 19 && this.viewMode === 'periscope')) &&
        this.weather !== 'fog';

      if (noiseMargin > 0 || radarExposed) {
        const gain =
          (Math.max(0, noiseMargin) * 0.44 * spec.sensorRating + (radarExposed ? 22 : 0)) *
          (1 - v.jammedFactor * 0.55);
        v.suspicion = Math.min(100, v.suspicion + gain * dt);
        const scatter = (1 - v.suspicion / 100) * 160 + v.jammedFactor * 260;
        v.lastKnownPlayerX = p.x + (Math.random() - 0.5) * scatter;
        v.lastKnownPlayerZ = p.z + (Math.random() - 0.5) * scatter;
        v.lastKnownPlayerTime = this.simTime;
      } else {
        v.suspicion = Math.max(0, v.suspicion - dt * (p.silentRunning ? 5.6 : 2.8));
      }

      // Also check escort target awareness in Mission 03
      const distAlly = ally ? Math.hypot(ally.x - v.x, ally.z - v.z) : Infinity;

      // Damaged state override
      if (v.hp < v.maxHp * 0.34) {
        v.aiState = 'damaged';
        if (!spec.isCombatant) {
          const away = bearingBetween(p.x, p.z, v.x, v.z);
          v.targetHeading = away;
          v.targetKnots = v.maxKnots * 0.65;
        } else {
          v.targetKnots = v.maxKnots * 0.55;
        }
      } else if (!spec.isCombatant) {
        if (v.suspicion > 35 || v.hp < v.maxHp) {
          v.aiState = 'evade';
          v.targetHeading = bearingBetween(p.x, p.z, v.x, v.z);
          v.targetKnots = v.maxKnots;
        } else {
          v.aiState = 'patrol';
        }
      } else {
        // Combatant 8-state transitions
        if (v.suspicion >= 76) {
          v.aiState = distP < 1220 ? 'engage' : 'pursue';
        } else if (v.suspicion >= 46) {
          v.aiState = 'search';
        } else if (v.suspicion >= 20) {
          v.aiState = 'alert';
        } else {
          v.aiState = 'patrol';
        }
      }

      // Execute behavior per state
      if (v.aiState === 'patrol') {
        v.silentMode = spec.isSubmarine && Math.sin(this.simTime * 0.08 + v.x) > 0.3;
        const wp = v.patrolPoints[v.patrolIndex];
        if (wp) {
          if (Math.hypot(wp.x - v.x, wp.z - v.z) < 75) {
            v.patrolIndex = (v.patrolIndex + 1) % v.patrolPoints.length;
          }
          v.targetHeading = bearingBetween(v.x, v.z, wp.x, wp.z);
        }
        v.targetKnots = spec.cruiseKnots;
        // Engage nearby escorted friendly convoy in escort mission
        if (spec.isCombatant && ally && distAlly < 680 && v.weaponCooldown <= 0) {
          this.enemyFireTorpedoAt(v, ally.x, ally.z, 5, ally.id);
        }
      } else if (v.aiState === 'alert') {
        v.silentMode = spec.isSubmarine;
        v.targetKnots = spec.cruiseKnots * 0.85;
        if (v.lastKnownPlayerX !== null && v.lastKnownPlayerZ !== null) {
          v.targetHeading = bearingBetween(v.x, v.z, v.lastKnownPlayerX, v.lastKnownPlayerZ);
        }
        if (v.pingCooldown <= 0 && distP < 1550) {
          this.emitEnemyPing(v);
        }
      } else if (v.aiState === 'search') {
        v.silentMode = false;
        v.targetKnots = spec.cruiseKnots * 1.15;
        if (v.lastKnownPlayerX !== null && v.lastKnownPlayerZ !== null) {
          const offsetAngle = this.simTime * 0.35;
          v.targetHeading = bearingBetween(
            v.x,
            v.z,
            v.lastKnownPlayerX + Math.cos(offsetAngle) * 140,
            v.lastKnownPlayerZ + Math.sin(offsetAngle) * 140,
          );
        }
        if (v.pingCooldown <= 0) {
          this.emitEnemyPing(v);
        }
      } else if (v.aiState === 'pursue') {
        v.silentMode = false;
        v.targetKnots = spec.maxKnots * 0.88;
        if (v.lastKnownPlayerX !== null && v.lastKnownPlayerZ !== null) {
          v.targetHeading = bearingBetween(v.x, v.z, v.lastKnownPlayerX, v.lastKnownPlayerZ);
        }
        if (v.pingCooldown <= 0) this.emitEnemyPing(v);
      } else if (v.aiState === 'engage' || (v.aiState === 'damaged' && spec.isCombatant)) {
        v.silentMode = false;
        const aimX = v.lastKnownPlayerX ?? p.x;
        const aimZ = v.lastKnownPlayerZ ?? p.z;
        const brg = bearingBetween(v.x, v.z, aimX, aimZ);
        // Keep slight tactical offset instead of ramming straight onto the player
        v.targetHeading = distP < 360 ? normalizeAngle(brg + 85) : normalizeAngle(brg + Math.sin(this.simTime * 0.4) * 24);
        v.targetKnots = v.aiState === 'damaged' ? spec.maxKnots * 0.55 : spec.maxKnots * 0.78;
        if (spec.isSubmarine) {
          v.targetDepth = Math.max(30, Math.min(180, playerDepth + (v.id.charCodeAt(4) % 2 === 0 ? 18 : -16)));
        }

        if (v.weaponCooldown <= 0 && distP < 1280) {
          if (!spec.isSubmarine && playerDepth < 14 && v.missilesExplosive > 0 && Math.random() < 0.45) {
            this.enemyFireMissileAt(v, aimX, aimZ, false);
          } else if (v.missilesChaff > 0 && distP < 950 && Math.random() < 0.14) {
            this.enemyFireMissileAt(v, aimX, aimZ, true);
          } else if (v.torpedoesAcoustic > 0 || v.torpedoesWire > 0) {
            const scatter = v.jammedFactor * 160;
            this.enemyFireTorpedoAt(
              v,
              aimX + (Math.random() - 0.5) * scatter,
              aimZ + (Math.random() - 0.5) * scatter,
              Math.max(8, playerDepth + (Math.random() - 0.5) * 18),
              'player',
            );
          }
        }
      }

      this.integrateVesselMotion(v, dt);
    }
  }

  private integrateVesselMotion(v: VesselEntity, dt: number): void {
    const spec = VESSEL_SPECS[v.vesselClass];
    const diff = shortestAngleDiff(v.heading, v.targetHeading);
    const maxTurn = spec.isSubmarine ? 12.5 : spec.isCombatant ? 9.5 : 5.5;
    const step = Math.max(-maxTurn * dt, Math.min(maxTurn * dt, diff));
    v.heading = normalizeAngle(v.heading + step);
    v.roll += ((-step / Math.max(0.01, maxTurn * dt)) * 0.08 - v.roll) * (1 - Math.exp(-2 * dt));
    v.speedKnots += (v.targetKnots - v.speedKnots) * (1 - Math.exp(-0.5 * dt));

    const dir = headingToDir(v.heading);
    v.x = Math.max(-WORLD_HALF_SIZE + 120, Math.min(WORLD_HALF_SIZE - 120, v.x + dir.x * v.speedKnots * KNOTS_TO_MPS * dt));
    v.z = Math.max(-WORLD_HALF_SIZE + 120, Math.min(WORLD_HALF_SIZE - 120, v.z + dir.z * v.speedKnots * KNOTS_TO_MPS * dt));

    const floorY = seabedHeightAt(v.x, v.z);
    if (floorY > (spec.isSubmarine ? -v.depth - 14 : -14)) {
      v.targetHeading = normalizeAngle(v.heading + 110);
    }

    if (spec.isSubmarine) {
      const safeDepth = Math.min(v.targetDepth, Math.max(18, -floorY - 14));
      v.depth += (safeDepth - v.depth) * (1 - Math.exp(-0.35 * dt));
      v.y = -v.depth;
    } else {
      v.depth = 0;
      v.y = 0;
    }
  }

  private emitEnemyPing(v: VesselEntity): void {
    v.pingCooldown = 14 + Math.random() * 10;
    v.currentNoiseDb += 30;
    this.pingWaves.push({
      id: this.uid('epng'),
      faction: 'enemy',
      originX: v.x,
      originZ: v.z,
      radius: 10,
      maxRadius: 1550,
      alpha: 0.9,
    });
    const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
    if (d < 1650) {
      this.sound.playSonarPing(undefined, true);
      const occ = computeTerrainOcclusion(v.x, v.y, v.z, this.player.x, this.player.y, this.player.z);
      if (occ < 0.72) {
        const gain = (1 - d / 1700) * 28 * (1 - v.jammedFactor * 0.6);
        v.suspicion = Math.min(100, v.suspicion + gain);
        v.lastKnownPlayerX = this.player.x + (Math.random() - 0.5) * (90 + v.jammedFactor * 220);
        v.lastKnownPlayerZ = this.player.z + (Math.random() - 0.5) * (90 + v.jammedFactor * 220);
        this.pushEvent('enemy_alerted', 22);
      }
    }
  }

  private enemyFireTorpedoAt(
    v: VesselEntity,
    tx: number,
    tz: number,
    tDepth: number,
    targetEntityId: string,
  ): void {
    const useWire = v.torpedoesWire > 0 && (v.torpedoesAcoustic <= 0 || Math.random() < 0.35);
    if (useWire) v.torpedoesWire -= 1;
    else if (v.torpedoesAcoustic > 0) v.torpedoesAcoustic -= 1;
    else return;

    v.weaponCooldown = 19 + Math.random() * 10;
    const brg = bearingBetween(v.x, v.z, tx, tz);
    const dir = headingToDir(brg);
    const w: WeaponEntity = {
      id: this.uid('etrp'),
      kind: 'torpedo',
      faction: 'enemy',
      ownerId: v.id,
      torpedoType: useWire ? 'wire' : 'acoustic',
      x: v.x + dir.x * 34,
      y: Math.min(-4, v.y - 2),
      z: v.z + dir.z * 34,
      vx: dir.x * TORPEDO_SPEED_MPS,
      vy: 0,
      vz: dir.z * TORPEDO_SPEED_MPS,
      heading: brg,
      pitch: 0,
      speed: TORPEDO_SPEED_MPS,
      targetHeading: brg,
      targetDepth: tDepth,
      targetEntityId: useWire ? targetEntityId : null,
      targetX: tx,
      targetZ: tz,
      distanceTraveled: 0,
      maxRange: TORPEDO_MAX_RANGE,
      life: 0,
      maxLife: TORPEDO_MAX_LIFE,
      wireConnected: useWire,
      wireIntegrity: useWire ? 100 : 0,
      seekerState: useWire ? 'wire_guided' : 'arming',
      seekerConfidence: 80,
      alive: true,
      terminateTimer: 0,
      jammedErrorX: 0,
      jammedErrorZ: 0,
    };
    this.weapons.push(w);
    if (targetEntityId === 'player') {
      this.pushEvent('torpedo_incoming', 5);
    }
  }

  private enemyFireMissileAt(v: VesselEntity, tx: number, tz: number, isChaff: boolean): void {
    if (isChaff) {
      if (v.missilesChaff <= 0) return;
      v.missilesChaff -= 1;
    } else {
      if (v.missilesExplosive <= 0) return;
      v.missilesExplosive -= 1;
    }
    v.weaponCooldown = 21 + Math.random() * 9;
    const brg = bearingBetween(v.x, v.z, tx, tz);
    this.weapons.push({
      id: this.uid('emsl'),
      kind: 'missile',
      faction: 'enemy',
      ownerId: v.id,
      missileType: isChaff ? 'chaff' : 'explosive',
      x: v.x,
      y: 8,
      z: v.z,
      vx: 0,
      vy: 34,
      vz: 0,
      heading: brg,
      pitch: Math.PI / 2,
      speed: 34,
      targetHeading: brg,
      targetDepth: 0,
      targetEntityId: 'player',
      targetX: tx,
      targetZ: tz,
      distanceTraveled: 0,
      maxRange: 2500,
      life: 0,
      maxLife: 34,
      wireConnected: false,
      wireIntegrity: 0,
      seekerState: 'tracking',
      seekerConfidence: 82,
      missilePhase: 'boost',
      alive: true,
      terminateTimer: 0,
      jammedErrorX: 0,
      jammedErrorZ: 0,
    });
    if (!isChaff) {
      this.pushMessage('comms', '警戒！敵艦より対艦ミサイル発射を探知！潜航またはチャフを展開してください！', 'urgent', false);
    }
  }

  private updateWeapons(dt: number): void {
    let activeWire = 0;

    for (let i = this.weapons.length - 1; i >= 0; i--) {
      const w = this.weapons[i];
      if (!w.alive) {
        this.weapons.splice(i, 1);
        continue;
      }

      w.life += dt;
      if (w.kind === 'torpedo') {
        this.stepTorpedo(w, dt);
        if (w.faction === 'player' && w.torpedoType === 'wire' && w.wireConnected && w.alive) {
          activeWire += 1;
        }
      } else {
        this.stepMissile(w, dt);
      }

      if (!w.alive) {
        this.weapons.splice(i, 1);
      }
    }

    this.player.wireGuidedCount = activeWire;
  }

  private stepTorpedo(w: WeaponEntity, dt: number): void {
    // Termination safe self-destruct countdown (requirement §7A)
    if (w.seekerState === 'terminating') {
      w.terminateTimer -= dt;
      w.speed = Math.max(8, w.speed - dt * 18);
      const dir = headingToDir(w.heading);
      w.x += dir.x * w.speed * dt;
      w.z += dir.z * w.speed * dt;
      if (w.terminateTimer <= 0) {
        w.alive = false;
        this.triggerExplosion(w.x, w.y, w.z, 'self_destruct', 0, 0.7);
      }
      return;
    }

    // Battery / range expiry applies symmetrically to BOTH player and enemy
    if (w.life >= w.maxLife || w.distanceTraveled >= w.maxRange) {
      w.wireConnected = false;
      w.wireIntegrity = 0;
      w.wireLossReason = '最大射程／稼働時間到達';
      w.seekerState = 'terminating';
      w.terminateTimer = 0.8;
      return;
    }

    if (w.torpedoType === 'wire') {
      const owner =
        w.ownerId === 'player'
          ? {
              x: this.player.x,
              z: this.player.z,
              alive: this.player.hull > 0,
              sharpHighSpeedTurn: Math.abs(this.player.speedKnots) > 22 && Math.abs(this.player.rudder) > 0.78,
              commsFault: this.isFaulted('comms'),
            }
          : (() => {
              const v = this.vessels.find((item) => item.id === w.ownerId);
              return {
                x: v?.x ?? w.x,
                z: v?.z ?? w.z,
                alive: Boolean(v && v.aiState !== 'destroyed'),
                sharpHighSpeedTurn: false,
                commsFault: Boolean(v && v.jammedFactor > 0.72),
              };
            })();

      const wireDist = Math.hypot(w.x - owner.x, w.z - owner.z);
      const rangeFactor = 1 - wireDist / w.maxRange;
      if (owner.sharpHighSpeedTurn) w.wireIntegrity -= dt * 36;
      if (owner.commsFault) w.wireIntegrity -= dt * 14;
      w.wireIntegrity = Math.max(0, Math.min(w.wireIntegrity, Math.round(rangeFactor * 120)));

      if (!owner.alive || wireDist >= w.maxRange * 0.96 || w.wireIntegrity <= 2) {
        // Wire severed -> mission termination & safe self-destruct
        w.wireConnected = false;
        w.wireIntegrity = 0;
        w.wireLossReason = !owner.alive
          ? '母艦通信喪失'
          : owner.sharpHighSpeedTurn
            ? '高速急旋回による断線'
            : owner.commsFault
              ? '通信系統障害／妨害'
              : '最大誘導線長超過';
        w.seekerState = 'terminating';
        w.terminateTimer = 1.65;
        if (w.faction === 'player') {
          this.pushEvent('torpedo_wire_cut', 1);
        }
        return;
      }

      w.seekerState = 'wire_guided';
      w.seekerConfidence = Math.round(w.wireIntegrity);
      if (w.targetEntityId) {
        if (w.faction === 'player') {
          const contact = this.contacts.find((c) => c.entityId === w.targetEntityId);
          if (contact) {
            w.targetHeading = bearingBetween(w.x, w.z, contact.estX, contact.estZ);
            w.targetDepth = Math.max(2.5, contact.depth);
          }
        } else {
          const tv =
            w.targetEntityId === 'player'
              ? { x: this.player.x, z: this.player.z, depth: -this.player.y }
              : this.vessels.find((item) => item.id === w.targetEntityId);
          if (tv) {
            w.targetHeading = bearingBetween(w.x, w.z, tv.x, tv.z);
            w.targetDepth = Math.max(2.5, tv.depth);
          }
        }
      }
    } else {
      // Acoustic Homing Torpedo (symmetric acoustic signature tracker)
      if (w.distanceTraveled < 78) {
        w.seekerState = 'arming';
      } else {
        const prevState = w.seekerState;
        let bestScore = 0;
        let bestTarget: { x: number; y: number; z: number; isFlare: boolean } | null = null;
        const maxSeekerRange = 920;

        // Evaluate active decoy FLARES first (bright acoustic/thermal attractor!)
        for (const cm of this.countermeasures) {
          if (cm.kind !== 'flare') continue;
          const d = Math.hypot(cm.x - w.x, cm.z - w.z);
          if (d > 580) continue;
          const brg = bearingBetween(w.x, w.z, cm.x, cm.z);
          if (Math.abs(shortestAngleDiff(w.heading, brg)) > 62) continue;
          const score = 132 * cm.strength - d * 0.095;
          if (score > bestScore) {
            bestScore = score;
            bestTarget = { x: cm.x, y: Math.min(-3, cm.y), z: cm.z, isFlare: true };
          }
        }

        // Evaluate acoustic vessels
        if (w.faction === 'player') {
          for (const v of this.vessels) {
            if (!v.isHostile || v.aiState === 'destroyed') continue;
            const d = Math.hypot(v.x - w.x, v.z - w.z);
            if (d > maxSeekerRange) continue;
            const brg = bearingBetween(w.x, w.z, v.x, v.z);
            if (Math.abs(shortestAngleDiff(w.heading, brg)) > 46) continue;
            const occ = computeTerrainOcclusion(w.x, w.y, w.z, v.x, v.y, v.z);
            const turb = this.getTurbidityAlong(w.x, w.z, v.x, v.z);
            const score = v.currentNoiseDb - d * 0.052 - occ * 44 - turb * 34 - (this.player.ambientNoiseDb - 36) * 0.45;
            if (score > 26 && score > bestScore) {
              bestScore = score;
              bestTarget = { x: v.x, y: v.y - 1.5, z: v.z, isFlare: false };
            }
          }
        } else {
          // Enemy acoustic torpedo evaluates player & ally
          const candidates: Array<{ x: number; y: number; z: number; noise: number }> = [
            { x: this.player.x, y: this.player.y, z: this.player.z, noise: this.player.noiseDb },
          ];
          const ally = this.vessels.find((v) => v.isAlly && v.aiState !== 'destroyed');
          if (ally) candidates.push({ x: ally.x, y: ally.y, z: ally.z, noise: ally.currentNoiseDb });

          for (const c of candidates) {
            const d = Math.hypot(c.x - w.x, c.z - w.z);
            if (d > maxSeekerRange) continue;
            const brg = bearingBetween(w.x, w.z, c.x, c.z);
            if (Math.abs(shortestAngleDiff(w.heading, brg)) > 46) continue;
            const occ = computeTerrainOcclusion(w.x, w.y, w.z, c.x, c.y, c.z);
            const turb = this.getTurbidityAlong(w.x, w.z, c.x, c.z);
            const score = c.noise - d * 0.052 - occ * 44 - turb * 36 - (this.player.ambientNoiseDb - 36) * 0.45;
            if (score > 28 && score > bestScore) {
              bestScore = score;
              bestTarget = { x: c.x, y: c.y, z: c.z, isFlare: false };
            }
          }
        }

        if (bestTarget) {
          w.targetHeading = bearingBetween(w.x, w.z, bestTarget.x, bestTarget.z);
          w.targetDepth = Math.max(2, -bestTarget.y);
          w.seekerConfidence = Math.max(15, Math.min(100, Math.round(bestScore * 1.15)));
          w.seekerState = bestTarget.isFlare ? 'decoyed' : 'tracking';
          if (bestTarget.isFlare && prevState !== 'decoyed') {
            if (w.faction === 'player') this.pushEvent('torpedo_acoustic_decoyed', 4);
            else this.pushEvent('torpedo_spoofed', 4);
          }
        } else {
          w.seekerConfidence = Math.max(0, w.seekerConfidence - dt * 28);
          w.seekerState = prevState === 'tracking' || prevState === 'lost' ? 'lost' : 'searching';
          // Gentle serpentine search weave
          w.targetHeading = normalizeAngle(w.heading + Math.sin(w.life * 2.2) * 32);
          if (prevState === 'tracking') {
            if (w.faction === 'player') this.pushEvent('torpedo_acoustic_lost', 5);
            else this.pushEvent('torpedo_spoofed', 5);
          }
        }
      }
    }

    // Turn & move torpedo in 3D space
    const maxTurn = 46; // deg/s
    const diff = shortestAngleDiff(w.heading, w.targetHeading);
    w.heading = normalizeAngle(w.heading + Math.max(-maxTurn * dt, Math.min(maxTurn * dt, diff)));
    const targetY = Math.min(-2, -w.targetDepth);
    const vy = Math.max(-15, Math.min(15, (targetY - w.y) * 1.8));
    const dir = headingToDir(w.heading);
    const stepLen = w.speed * dt;
    w.vx = dir.x * w.speed;
    w.vy = vy;
    w.vz = dir.z * w.speed;
    w.x += w.vx * dt;
    w.y = Math.min(-1.5, w.y + vy * dt);
    w.z += w.vz * dt;
    w.pitch = Math.atan2(vy, w.speed);
    w.distanceTraveled += stepLen;

    // Seabed collision -> detonates & throws up big sediment plume!
    const floorY = seabedHeightAt(w.x, w.z);
    if (w.y <= floorY + 1.4) {
      w.alive = false;
      this.triggerExplosion(w.x, floorY + 2, w.z, 'underwater', 0, 1.0);
      return;
    }

    // Impact hit checks (arming safety distance 48m)
    if (w.distanceTraveled < 48) return;

    for (const v of this.vessels) {
      if (v.aiState === 'destroyed') continue;
      if (w.ownerId === v.id) continue;
      if (w.faction === 'player' && v.isAlly) continue;
      const spec = VESSEL_SPECS[v.vesselClass];
      const hitHoriz = Math.max(18, spec.length * 0.28);
      const d = Math.hypot(w.x - v.x, w.z - v.z);
      const dy = Math.abs(w.y - v.y);
      if (d < hitHoriz && dy < (spec.isSubmarine ? 15 : 18)) {
        w.alive = false;
        this.damageVessel(v, w.torpedoType === 'wire' ? 102 : 84, w.x, w.y, w.z, 'underwater');
        return;
      }
    }

    if (w.faction === 'enemy') {
      const d = Math.hypot(w.x - this.player.x, w.z - this.player.z);
      const dy = Math.abs(w.y - this.player.y);
      if (d < 20 && dy < 13) {
        w.alive = false;
        this.damagePlayer(28, w.x, w.y, w.z);
      }
    }
  }

  private stepMissile(w: WeaponEntity, dt: number): void {
    const isChaff = w.missileType === 'chaff';
    const distTarget = Math.hypot(w.targetX - w.x, w.targetZ - w.z);

    if (w.missilePhase === 'breach') {
      w.speed = 38;
      w.vy = 38;
      w.vx = 0;
      w.vz = 0;
      w.y += w.vy * dt;
      w.pitch = Math.PI / 2;
      if (w.y >= 0) {
        w.missilePhase = 'boost';
        this.explosions.push({
          id: this.uid('spl'),
          x: w.x,
          y: 0.5,
          z: w.z,
          kind: 'splash',
          age: 0,
          duration: 1.5,
          scale: 0.9,
        });
      }
      return;
    }

    if (w.missilePhase === 'boost') {
      w.speed = Math.min(MISSILE_CRUISE_SPEED, w.speed + dt * 56);
      const dir = headingToDir(w.heading);
      w.vx = dir.x * w.speed * 0.55;
      w.vz = dir.z * w.speed * 0.55;
      w.vy = w.speed * 0.84;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.z += w.vz * dt;
      w.pitch = Math.atan2(w.vy, Math.hypot(w.vx, w.vz));
      w.distanceTraveled += w.speed * dt;
      if (w.y >= (isChaff ? 62 : 84)) {
        w.missilePhase = 'cruise';
      }
      return;
    }

    // Track moving target surface vessel if radar isn't jammed by chaff
    const chaff = this.getChaffAlong(w.x, w.z, w.targetX, w.targetZ);
    if (chaff > 0.28 && w.jammedErrorX === 0 && w.jammedErrorZ === 0) {
      w.jammedErrorX = (Math.random() - 0.5) * 280;
      w.jammedErrorZ = (Math.random() - 0.5) * 280;
      w.seekerConfidence = 22;
    }

    if (!isChaff && chaff < 0.28 && w.targetEntityId) {
      if (w.faction === 'player') {
        const tv = this.vessels.find((v) => v.id === w.targetEntityId && v.aiState !== 'destroyed' && v.depth < 14);
        if (tv) {
          w.targetX = tv.x;
          w.targetZ = tv.z;
        }
      } else if (-this.player.y < 14) {
        w.targetX = this.player.x;
        w.targetZ = this.player.z;
      }
    }

    const aimX = w.targetX + w.jammedErrorX;
    const aimZ = w.targetZ + w.jammedErrorZ;
    w.heading = bearingBetween(w.x, w.z, aimX, aimZ);
    const dir = headingToDir(w.heading);
    w.speed = MISSILE_CRUISE_SPEED;

    if (isChaff) {
      // Non-explosive jamming missile disperses chaff cloud directly above target sector (NO damage!)
      w.vx = dir.x * w.speed;
      w.vz = dir.z * w.speed;
      w.vy = (48 - w.y) * 1.4;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.z += w.vz * dt;
      w.pitch = Math.atan2(w.vy, w.speed);
      if (distTarget < 60 || w.life > w.maxLife) {
        w.alive = false;
        for (let k = 0; k < 3; k++) {
          const ang = (k / 3) * Math.PI * 2;
          this.spawnCountermeasure(
            'chaff',
            w.faction,
            w.x + Math.cos(ang) * 48,
            26 + k * 8,
            w.z + Math.sin(ang) * 48,
            Math.cos(ang) * 5,
            -0.35,
            Math.sin(ang) * 5,
            24,
            260,
          );
        }
        this.explosions.push({
          id: this.uid('chb'),
          x: w.x,
          y: w.y,
          z: w.z,
          kind: 'chaff_burst',
          age: 0,
          duration: 2.2,
          scale: 1.8,
        });
        this.sound.playCountermeasure('chaff');
        this.pushEvent('chaff_disperse', 2);
      }
      return;
    }

    // Explosive cruise missile terminal dive
    const targetAlt = distTarget < 270 ? 1 : 82;
    const horizDist = Math.max(1, Math.hypot(aimX - w.x, aimZ - w.z));
    const slopeVy = distTarget < 270 ? ((targetAlt - w.y) / (horizDist / w.speed)) : (targetAlt - w.y) * 1.6;
    w.vx = dir.x * w.speed;
    w.vz = dir.z * w.speed;
    w.vy = Math.max(-96, Math.min(40, slopeVy));
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    w.z += w.vz * dt;
    w.pitch = Math.atan2(w.vy, w.speed);
    w.distanceTraveled += w.speed * dt;

    if (w.y <= 1.8 || w.distanceTraveled >= w.maxRange || w.life >= w.maxLife) {
      w.alive = false;
      this.triggerExplosion(w.x, 1.5, w.z, 'surface', 1, 1.35);
      // Surface splash blast radius check
      if (w.faction === 'player') {
        for (const v of this.vessels) {
          if (!v.isHostile || v.aiState === 'destroyed' || v.depth > 14) continue;
          const d = Math.hypot(w.x - v.x, w.z - v.z);
          if (d < 56) {
            this.damageVessel(v, 96 * (1 - d / 80), w.x, 2, w.z, 'surface');
          }
        }
      } else if (-this.player.y < 14) {
        const d = Math.hypot(w.x - this.player.x, w.z - this.player.z);
        if (d < 48) {
          this.damagePlayer(24, w.x, 1, w.z);
        }
      }
    }
  }

  private damageVessel(
    v: VesselEntity,
    amount: number,
    ex: number,
    ey: number,
    ez: number,
    kind: 'underwater' | 'surface',
  ): void {
    v.hp = Math.max(0, v.hp - amount);
    v.suspicion = 100;
    this.triggerExplosion(ex, ey, ez, kind, 0, kind === 'surface' ? 1.45 : 1.25);

    if (v.hp <= 0) {
      v.aiState = 'destroyed';
      v.speedKnots = 0;
      if (v.isHostile) {
        this.stats.enemiesSunk += 1;
        this.pushEvent('enemy_sunk', 0, { name: v.name });
      } else if (v.isAlly) {
        this.finishMission(false, `${v.name}が撃沈されました。護衛任務失敗。`);
      }
    } else if (v.isHostile) {
      this.pushEvent('enemy_hit', 2);
    } else if (v.isAlly) {
      this.pushMessage('comms', `警告！${v.name}が被弾（残耐久 ${Math.round((v.hp / v.maxHp) * 100)}%）！`, 'urgent', false);
    }
  }

  private damagePlayer(amount: number, ex: number, ey: number, ez: number): void {
    this.player.hull = Math.max(0, this.player.hull - amount);
    this.triggerExplosion(ex, ey, ez, 'underwater', 0, 1.3);
    this.pushEvent('hull_hit', 2);
    this.triggerRandomFault();
    if (this.player.hull <= 0) {
      this.finishMission(false, '敵の攻撃により致命的損傷を受け、艦は沈没しました。');
    }
  }

  private triggerExplosion(
    x: number,
    y: number,
    z: number,
    kind: ExplosionEffect['kind'],
    _unused: number,
    scale: number,
  ): void {
    this.explosions.push({
      id: this.uid('exp'),
      x,
      y,
      z,
      kind,
      age: 0,
      duration: kind === 'surface' ? 3.2 : 2.6,
      scale,
    });
    const dist = Math.hypot(x - this.player.x, z - this.player.z);
    this.sound.playExplosion(dist, scale);

    // Requirement §10: Any explosion near seabed kicks up a persistent brown-gray sediment plume!
    const floorY = seabedHeightAt(x, z);
    if (y - floorY < 88) {
      this.spawnSedimentPlume(x, floorY + 3, z, 118 * scale, 0.92);
    }
  }

  private spawnSedimentPlume(x: number, y: number, z: number, maxRadius: number, intensity: number): void {
    this.sedimentPlumes.push({
      id: this.uid('sed'),
      x,
      y,
      z,
      radius: 18,
      maxRadius,
      intensity,
      age: 0,
      duration: 34,
    });
    if (this.sedimentPlumes.length > 10) {
      this.sedimentPlumes.shift();
    }
    const d = Math.hypot(x - this.player.x, z - this.player.z);
    if (d < 780) {
      this.pushEvent('sediment_plume', 10);
    }
  }

  private updateCountermeasuresAndPlumes(dt: number): void {
    for (let i = this.pingWaves.length - 1; i >= 0; i--) {
      const pw = this.pingWaves[i];
      pw.radius += dt * 760;
      pw.alpha = Math.max(0, 1 - pw.radius / pw.maxRadius);
      if (pw.radius >= pw.maxRadius) this.pingWaves.splice(i, 1);
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      if (ex.age >= ex.duration) this.explosions.splice(i, 1);
    }

    let anyChaff = false;
    let playerChaffNoise = 0;
    for (let i = this.countermeasures.length - 1; i >= 0; i--) {
      const cm = this.countermeasures[i];
      cm.life += dt;
      if (cm.life >= cm.maxLife) {
        this.countermeasures.splice(i, 1);
        continue;
      }
      cm.x += cm.vx * dt;
      cm.y += cm.vy * dt;
      cm.z += cm.vz * dt;
      cm.vx *= 1 - Math.min(0.95, dt * 0.7);
      cm.vz *= 1 - Math.min(0.95, dt * 0.7);
      cm.strength = Math.min(1, (1 - cm.life / cm.maxLife) * 1.4);
      if (cm.kind === 'chaff') {
        anyChaff = true;
        const d = Math.hypot(cm.x - this.player.x, cm.z - this.player.z);
        if (d < cm.radius * 1.65) {
          playerChaffNoise = Math.max(playerChaffNoise, (1 - d / (cm.radius * 1.65)) * cm.strength);
        }
      }
    }

    if (this.hadChaffActive && !anyChaff) {
      this.pushEvent('chaff_expired', 4);
    }
    this.hadChaffActive = anyChaff;

    const faultNoise = this.isFaulted('sonar') ? 0.42 : 0;
    this.player.chaffInterference = Math.min(1, playerChaffNoise + faultNoise);

    // Update seabed sediment plumes
    let localTurbidity = 0;
    for (let i = this.sedimentPlumes.length - 1; i >= 0; i--) {
      const pl = this.sedimentPlumes[i];
      pl.age += dt;
      if (pl.age >= pl.duration) {
        this.sedimentPlumes.splice(i, 1);
        continue;
      }
      const growT = Math.min(1, pl.age / 5.5);
      pl.radius = 18 + (pl.maxRadius - 18) * (1 - Math.pow(1 - growT, 2));
      pl.intensity = pl.age < 10 ? 0.92 : Math.max(0, 0.92 * (1 - (pl.age - 10) / (pl.duration - 10)));

      const d = Math.hypot(pl.x - this.player.x, pl.z - this.player.z);
      const dy = Math.abs(this.player.y - pl.y);
      if (d < pl.radius * 1.3 && dy < 72) {
        const factor = (1 - d / (pl.radius * 1.3)) * (1 - dy / 72) * pl.intensity;
        localTurbidity = Math.max(localTurbidity, factor);
      }
    }
    if (this.hadSedimentTurbidity && localTurbidity < 0.08 && this.sedimentPlumes.length === 0) {
      this.pushEvent('sediment_clear', 8);
    }
    this.hadSedimentTurbidity = localTurbidity > 0.14 || this.sedimentPlumes.length > 0;
    this.player.sedimentTurbidity = localTurbidity;
  }

  private updateSonarAndDetection(dt: number): void {
    const p = this.player;
    const prevMap = new Map(this.contacts.map((c) => [c.entityId, c]));
    const nextContacts: SonarContact[] = [];
    const sonarPenalty = this.isFaulted('sonar') ? 26 : 0;
    const selfMask = Math.max(0, (p.noiseDb - 58) * 0.34);

    const evaluateTarget = (params: {
      entityId: string;
      prefix: 'S' | 'T' | 'B' | 'L';
      trueName: string;
      trueCategory: ContactCategory;
      vesselClass?: VesselEntity['vesselClass'];
      aiState?: EnemyAIState;
      isHostile: boolean;
      isAlly: boolean;
      x: number;
      y: number;
      z: number;
      noiseDb: number;
      course: number;
      speedKnots: number;
      inspected?: boolean;
      reflectiveSize: number;
    }) => {
      const dist = Math.hypot(params.x - p.x, params.z - p.z);
      if (dist > 2050) return;

      const occ = computeTerrainOcclusion(p.x, p.y, p.z, params.x, params.y, params.z);
      const turb = this.getTurbidityAlong(p.x, p.z, params.x, params.z);
      const chaff = this.getChaffAlong(p.x, p.z, params.x, params.z);

      // Check if an expanding player active ping wave is sweeping across target
      let activeHit = false;
      for (const pw of this.pingWaves) {
        if (pw.faction === 'player' && Math.abs(pw.radius - dist) < 62 && occ < 0.85) {
          activeHit = true;
          break;
        }
      }

      const passiveSnr =
        params.noiseDb -
        dist * 0.032 -
        occ * 26 -
        turb * 22 -
        chaff * 14 -
        sonarPenalty -
        selfMask -
        (p.ambientNoiseDb - 36) * 0.42;

      const detectedNow = passiveSnr > 4 || activeHit || params.isAlly;
      const prev = prevMap.get(params.entityId);

      if (!detectedNow) {
        if (prev && this.simTime - prev.lastSeenTime < 9.0) {
          nextContacts.push({
            ...prev,
            currentlyDetected: false,
            signalStrength: Math.max(8, prev.signalStrength - dt * 10),
          });
        } else if (prev && prev.isHostile && prev.confidence >= 40) {
          this.pushEvent('contact_lost', 18);
        }
        return;
      }

      const trueBearing = bearingBetween(p.x, p.z, params.x, params.z);
      const rawStrength = activeHit
        ? Math.min(100, 74 + params.reflectiveSize * 12 - dist * 0.025)
        : Math.max(14, Math.min(100, passiveSnr * 1.95));

      // Confidence builds smoothly over observation time (jumps sharply on active ping!)
      let conf = prev ? prev.confidence : params.isAlly ? 100 : params.trueCategory === 'torpedo' ? 88 : activeHit ? 48 : 18;
      const gainRate = (activeHit ? 260 : 4.2 + (rawStrength / 100) * 10.5) * (1 - turb * 0.55) * (1 - chaff * 0.45);
      conf = Math.min(100, conf + (activeHit ? 34 : gainRate * dt));

      // Periscope optical proximity or wreck close approach guarantees identification
      if (params.inspected || (dist < 165 && occ < 0.3)) {
        conf = Math.max(conf, 96);
      }

      const trackCode = this.getTrackCode(params.entityId, params.prefix);
      const wasIdentified = (prev?.confidence ?? 0) >= 70;
      const isIdentified = conf >= 70;

      // Progressive contact classification (Starts unknown -> broad class -> exact name)
      let category: ContactCategory = 'unknown';
      let displayName = `不明反応 (${trackCode})`;
      if (params.isAlly) {
        category = 'ally';
        displayName = params.trueName;
      } else if (params.trueCategory === 'torpedo') {
        category = 'torpedo';
        displayName = '接近魚雷反応';
      } else if (isIdentified) {
        category = params.trueCategory;
        displayName = params.trueName;
      } else if (conf >= 42) {
        category = params.trueCategory;
        if (params.trueCategory === 'submarine') displayName = '潜水艦らしい反応';
        else if (params.trueCategory === 'surface_warship') displayName = '水上戦闘艦の反応';
        else if (params.trueCategory === 'merchant') displayName = '大型船舶の反応';
        else if (params.trueCategory === 'fish_school' || params.trueCategory === 'whale') displayName = '海洋生物の反応';
        else if (params.trueCategory === 'shipwreck') displayName = '金属構造物(海底)';
        else if (params.trueCategory === 'seamount') displayName = '海底隆起地形';
      }

      // Deterministic smooth noise wobble that shrinks as confidence rises
      const errScale = Math.max(0, (1 - conf / 100)) * (1 + chaff * 1.4 + turb);
      const seed = params.entityId.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
      const brgErr = Math.sin(this.simTime * 0.6 + seed) * errScale * 11;
      const rngErr = Math.cos(this.simTime * 0.5 + seed * 1.7) * errScale * 145;
      const estBearing = normalizeAngle(trueBearing + brgErr);
      const estRange = Math.max(25, Math.round(dist + rngErr));
      const estDir = headingToDir(estBearing);

      const contact: SonarContact = {
        id: trackCode,
        trackCode,
        entityId: params.entityId,
        isHostile: params.isHostile,
        isAlly: params.isAlly,
        category,
        trueCategory: params.trueCategory,
        vesselClass: params.vesselClass,
        displayName,
        trueName: params.trueName,
        bearing: Math.round(estBearing),
        estimatedRange: estRange,
        trueX: params.x,
        trueY: params.y,
        trueZ: params.z,
        estX: p.x + estDir.x * estRange,
        estZ: p.z + estDir.z * estRange,
        course: conf >= 45 && params.speedKnots > 0.5 ? Math.round(params.course) : null,
        speedKnots: conf >= 52 ? Math.round(params.speedKnots) : null,
        signalStrength: Math.round(rawStrength),
        confidence: Math.round(conf),
        noiseDb: Math.round(params.noiseDb),
        aiState: params.aiState,
        detectedActive: activeHit,
        currentlyDetected: true,
        lastSeenTime: this.simTime,
        depth: Math.max(0, Math.round(-params.y)),
        inspected: params.inspected,
      };
      nextContacts.push(contact);

      // Update persistent sonar history log
      const existingHist = this.sonarHistory.find((h) => h.entityId === params.entityId);
      if (existingHist) {
        existingHist.name = displayName;
        existingHist.lastSeen = this.simTime;
        existingHist.lastBearing = contact.bearing;
        existingHist.lastRange = estRange;
        existingHist.peakStrength = Math.max(existingHist.peakStrength, contact.signalStrength);
        existingHist.bestConfidence = Math.max(existingHist.bestConfidence, contact.confidence);
        existingHist.active = true;
      } else {
        this.sonarHistory.unshift({
          id: trackCode,
          trackCode,
          entityId: params.entityId,
          name: displayName,
          firstSeen: this.simTime,
          lastSeen: this.simTime,
          lastBearing: contact.bearing,
          lastRange: estRange,
          peakStrength: contact.signalStrength,
          bestConfidence: contact.confidence,
          active: true,
        });
        if (this.sonarHistory.length > 60) this.sonarHistory.length = 60;
      }

      // Crew announcements on brand-new or newly-identified contacts
      if (!prev && !params.isAlly && params.trueCategory !== 'seamount' && params.trueCategory !== 'torpedo') {
        const rel = shortestAngleDiff(p.heading, trueBearing);
        const key =
          Math.abs(rel) < 35
            ? 'contact_new_bow'
            : Math.abs(rel) > 145
              ? 'contact_new_stern'
              : rel > 0
                ? 'contact_new_right'
                : 'contact_new_left';
        const spoke = this.pushEvent(key, 11);
        if (spoke) {
          this.sound.playContactBlip();
          if (Math.random() < 0.6) {
            this.schedule(2.0, () => this.pushEvent('xo_check_contact', 22));
          }
        }
      }

      if (!wasIdentified && isIdentified && !params.isAlly && params.trueCategory !== 'torpedo') {
        if (params.isHostile) {
          this.stats.contactsClassified += 1;
        }
        this.pushEvent('contact_identified', 4, {
          name: params.vesselClass ? `${VESSEL_CLASS_NAMES[params.vesselClass]} (${params.trueName})` : params.trueName,
        });
      }
    };

    for (const v of this.vessels) {
      if (v.aiState === 'destroyed') continue;
      const spec = VESSEL_SPECS[v.vesselClass];
      evaluateTarget({
        entityId: v.id,
        prefix: 'S',
        trueName: v.name,
        trueCategory: v.isAlly
          ? 'ally'
          : spec.isSubmarine
            ? 'submarine'
            : spec.isCombatant
              ? 'surface_warship'
              : 'merchant',
        vesselClass: v.vesselClass,
        aiState: v.aiState,
        isHostile: v.isHostile,
        isAlly: v.isAlly,
        x: v.x,
        y: v.y,
        z: v.z,
        noiseDb: v.currentNoiseDb,
        course: v.heading,
        speedKnots: v.speedKnots,
        reflectiveSize: spec.length / 45,
      });
    }

    for (const a of this.ambients) {
      evaluateTarget({
        entityId: a.id,
        prefix: a.kind === 'fish_school' || a.kind === 'whale' ? 'B' : 'L',
        trueName: a.name,
        trueCategory: a.kind,
        isHostile: false,
        isAlly: false,
        x: a.x,
        y: a.y,
        z: a.z,
        noiseDb: a.noiseDb,
        course: a.heading,
        speedKnots: a.speed,
        inspected: a.inspected,
        reflectiveSize: a.kind === 'seamount' ? 2.4 : a.kind === 'shipwreck' ? 1.8 : 0.9,
      });
    }

    // Active enemy torpedoes show prominently on sonar
    for (const w of this.weapons) {
      if (!w.alive || w.faction !== 'enemy' || w.kind !== 'torpedo') continue;
      evaluateTarget({
        entityId: w.id,
        prefix: 'T',
        trueName: '敵魚雷',
        trueCategory: 'torpedo',
        isHostile: true,
        isAlly: false,
        x: w.x,
        y: w.y,
        z: w.z,
        noiseDb: 118,
        course: w.heading,
        speedKnots: 42,
        reflectiveSize: 0.7,
      });
    }

    const activeIds = new Set(nextContacts.map((c) => c.entityId));
    for (const h of this.sonarHistory) {
      h.active = activeIds.has(h.entityId);
    }

    nextContacts.sort((a, b) => {
      if (a.category === 'torpedo' && b.category !== 'torpedo') return -1;
      if (b.category === 'torpedo' && a.category !== 'torpedo') return 1;
      return a.estimatedRange - b.estimatedRange;
    });
    this.contacts = nextContacts;

    // Sample BTR passive waterfall row every 0.35s
    this.btrTimer += dt;
    if (this.btrTimer >= 0.35) {
      this.btrTimer = 0;
      const row = new Float32Array(this.btrBins);
      const baseNoise = 0.08 + p.chaffInterference * 0.45 + p.sedimentTurbidity * 0.25;
      for (let b = 0; b < this.btrBins; b++) {
        row[b] = Math.min(1, baseNoise * (0.4 + Math.random() * 0.95));
      }
      for (const c of this.contacts) {
        const bin = Math.floor((c.bearing / 360) * this.btrBins) % this.btrBins;
        const amp = c.signalStrength / 100;
        row[bin] = Math.max(row[bin], amp);
        row[(bin + 1) % this.btrBins] = Math.max(row[(bin + 1) % this.btrBins], amp * 0.55);
        row[(bin + this.btrBins - 1) % this.btrBins] = Math.max(row[(bin + this.btrBins - 1) % this.btrBins], amp * 0.55);
      }
      this.btrRows.unshift(row);
      if (this.btrRows.length > 64) this.btrRows.pop();
    }
  }

  private updatePeriscopeTarget(): void {
    if (-this.player.y > 24) {
      this.player.periscopeTarget = null;
      return;
    }
    const visMax = this.weather === 'fog' ? 760 : this.weather === 'storm' ? 1150 : 1950;
    let best: { name: string; bearing: number; range: number; isHostile: boolean } | null = null;
    let bestAng = 9 / Math.max(1, this.player.periscopeZoom * 0.55);

    for (const v of this.vessels) {
      if (v.aiState === 'destroyed' || v.depth > 10) continue;
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      if (d > visMax) continue;
      const brg = bearingBetween(this.player.x, this.player.z, v.x, v.z);
      const diff = Math.abs(shortestAngleDiff(this.player.periscopeBearing, brg));
      if (diff < bestAng) {
        bestAng = diff;
        best = { name: v.name, bearing: Math.round(brg), range: Math.round(d), isHostile: v.isHostile };
        // Visually sighting a ship through the periscope confirms its sonar classification
        const sc = this.contacts.find((c) => c.entityId === v.id);
        if (sc && sc.confidence < 82) {
          sc.confidence = 85;
          if (v.isHostile) this.stats.contactsClassified += 1;
        }
      }
    }
    this.player.periscopeTarget = best;
  }

  private buildObjectives(): ObjectiveItem[] {
    const items: ObjectiveItem[] = [];
    const m = this.mission;

    if (m.mode === 'free') {
      items.push({
        label: '自由哨戒・海洋運用',
        detail: `航行 ${this.stats.distanceKm.toFixed(1)} km`,
        completed: false,
      });
      return items;
    }

    if (m.requiredRepairs) {
      const remaining = this.player.systems.filter((s) => s.faulted).length;
      items.push({
        label: '緊急故障系統の復旧',
        detail: remaining === 0 ? '全復旧' : `残り ${remaining} 箇所`,
        completed: remaining === 0,
      });
    }

    for (const wp of this.waypoints) {
      if (wp.kind === 'escort_goal') {
        const ally = this.vessels.find((v) => v.isAlly);
        const dist = ally ? Math.round(Math.hypot(ally.x - wp.x, ally.z - wp.z)) : 0;
        items.push({
          label: `${m.escortVesselName ?? '友軍艦'}の護衛到達`,
          detail: wp.reached ? '到達済' : `残 ${dist}m`,
          completed: wp.reached,
        });
      } else {
        const dist = Math.round(Math.hypot(this.player.x - wp.x, this.player.z - wp.z));
        items.push({
          label: `${wp.label} を通過`,
          detail: wp.reached ? '通過済' : `残 ${dist}m`,
          completed: wp.reached,
        });
      }
    }

    if (m.requiredClassifications) {
      const identifiedHostiles = this.sonarHistory.filter((h) => {
        const v = this.vessels.find((item) => item.id === h.entityId && item.isHostile);
        return Boolean(v && h.bestConfidence >= 70);
      }).length;
      items.push({
        label: `敵艦艇のソナー識別`,
        detail: `${Math.min(identifiedHostiles, m.requiredClassifications)} / ${m.requiredClassifications}`,
        completed: identifiedHostiles >= m.requiredClassifications,
      });
    }

    if (m.requiredKills) {
      items.push({
        label: `敵艦艇の無力化`,
        detail: `${Math.min(this.stats.enemiesSunk, m.requiredKills)} / ${m.requiredKills}`,
        completed: this.stats.enemiesSunk >= m.requiredKills,
      });
    }

    if (m.requiredWrecks) {
      const done = this.ambients.filter((a) => a.kind === 'shipwreck' && a.inspected).length;
      items.push({
        label: `沈没船の精密調査 (125m以内)`,
        detail: `${Math.min(done, m.requiredWrecks)} / ${m.requiredWrecks}`,
        completed: done >= m.requiredWrecks,
      });
    }

    return items;
  }

  private updateObjectivesAndOutcome(): void {
    const ally = this.vessels.find((v) => v.isAlly && v.aiState !== 'destroyed');
    for (const wp of this.waypoints) {
      if (wp.reached) continue;
      if (wp.kind === 'escort_goal') {
        if (ally && Math.hypot(ally.x - wp.x, ally.z - wp.z) <= wp.radius) {
          wp.reached = true;
          this.sound.playContactBlip();
          this.pushEvent('waypoint_reached', 0, { name: wp.label });
        }
      } else if (Math.hypot(this.player.x - wp.x, this.player.z - wp.z) <= wp.radius) {
        wp.reached = true;
        this.sound.playContactBlip();
        this.pushEvent('waypoint_reached', 0, { name: wp.label });
      }
    }

    if (this.mode === 'free') return;
    const objs = this.buildObjectives();
    if (objs.length > 0 && objs.every((o) => o.completed)) {
      this.finishMission(true, `${this.mission.title} の全作戦目標を達成しました。`);
    }
  }

  private finishMission(victory: boolean, reason: string): void {
    if (this.phase === 'victory' || this.phase === 'defeat') return;
    this.phase = victory ? 'victory' : 'defeat';
    this.stats.reason = reason;
    this.onMissionComplete?.(this.mission.id, victory, { ...this.stats });
  }

  countIncomingTorpedoes(): number {
    let n = 0;
    for (const w of this.weapons) {
      if (!w.alive || w.faction !== 'enemy' || w.kind !== 'torpedo') continue;
      const d = Math.hypot(w.x - this.player.x, w.z - this.player.z);
      if (d < 920) n += 1;
    }
    return n;
  }

  getHighestEnemyAlert(): EnemyAIState {
    const order: EnemyAIState[] = ['patrol', 'alert', 'search', 'pursue', 'engage'];
    let maxIdx = 0;
    for (const v of this.vessels) {
      if (!v.isHostile || v.aiState === 'destroyed') continue;
      const idx = order.indexOf(v.aiState);
      if (idx > maxIdx) maxIdx = idx;
    }
    return order[maxIdx];
  }

  getSnapshot(): UISnapshot {
    const p = this.player;
    const floorY = seabedHeightAt(p.x, p.z);
    const depth = Math.max(0, -p.y);
    const seabedDepth = Math.max(0, Math.round(-floorY));
    const ally = this.vessels.find((v) => v.isAlly);

    return {
      phase: this.phase,
      mode: this.mode,
      missionId: this.mission.id,
      missionNumber: this.mission.number,
      missionTitle: this.mission.title,
      viewMode: this.viewMode,
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      simTime: this.simTime,
      player: {
        x: p.x,
        y: p.y,
        z: p.z,
        depth,
        targetDepth: p.targetDepth,
        seabedDepth,
        clearance: Math.max(0, Math.round(seabedDepth - depth)),
        heading: Math.round(p.heading) % 360,
        autopilotHeading: p.autopilotHeading !== null ? Math.round(p.autopilotHeading) : null,
        autopilotPoint: p.autopilotPoint ? { ...p.autopilotPoint } : null,
        pitchDeg: Math.round((p.pitch * 180) / Math.PI),
        rollDeg: Math.round((p.roll * 180) / Math.PI),
        rudder: p.rudder,
        throttle: p.throttle,
        throttleLabel: THROTTLE_LABELS[p.throttle].label,
        speedKnots: p.speedKnots,
        engineRpm: p.engineRpm,
        hull: Math.round(p.hull),
        power: Math.round(p.power),
        fuel: Math.round(p.fuel),
        noiseDb: Math.round(p.noiseDb),
        ambientNoiseDb: Math.round(p.ambientNoiseDb),
        noiseBreakdown: { ...p.noiseBreakdown },
        silentRunning: p.silentRunning,
        emergencyBlowActive: p.emergencyBlowTimer > 0,
        emergencyBlowCooldown: Math.ceil(p.emergencyBlowCooldown),
        sonarMode: p.sonarMode,
        pingCooldown: Number(p.pingCooldown.toFixed(1)),
        periscopeAvailable: depth <= 24,
        periscopeBearing: Math.round(p.periscopeBearing) % 360,
        periscopeZoom: p.periscopeZoom,
        periscopeNightVision: p.periscopeNightVision,
        periscopeTarget: p.periscopeTarget ? { ...p.periscopeTarget } : null,
        ammo: { ...p.ammo },
        tubes: p.tubes.map((t) => ({ ...t })),
        missileCooldown: Number(p.missileCooldown.toFixed(1)),
        flareCooldown: Number(p.flareCooldown.toFixed(1)),
        chaffCooldown: Number(p.chaffCooldown.toFixed(1)),
        selectedTorpedoType: p.selectedTorpedoType,
        selectedMissileType: p.selectedMissileType,
        systems: p.systems.map((s) => ({ ...s })),
        chaffInterference: p.chaffInterference,
        sedimentTurbidity: p.sedimentTurbidity,
        enemyJamActive: this.vessels.some((v) => v.isHostile && v.jammedFactor > 0.25),
        incomingTorpedoCount: this.countIncomingTorpedoes(),
        highestEnemyAlert: this.getHighestEnemyAlert(),
        currentRoom: p.currentRoom,
        nearbyInteractable: p.nearbyInteractable,
        crushWarning: depth > 290,
        depthAlert: seabedDepth - depth < 16 && depth > 10,
        floodingActive: this.isFaulted('flooding'),
        snorkeling: depth <= 16 && !p.silentRunning && p.fuel > 0.2 && !this.isFaulted('power'),
        wireGuidedCount: p.wireGuidedCount,
      },
      contacts: this.contacts,
      sonarHistory: this.sonarHistory.slice(0, 32),
      selectedContactId: this.selectedContactId,
      selectedWeaponId: this.selectedWeaponId,
      weapons: this.weapons.map((w) => ({ ...w })),
      countermeasures: this.countermeasures.map((c) => ({ ...c })),
      sedimentPlumes: this.sedimentPlumes.map((s) => ({ ...s })),
      waypoints: this.waypoints.map((w) => ({ ...w })),
      objectives: this.buildObjectives(),
      messages: this.messages.slice(0, 24),
      stats: { ...this.stats },
      allyHpPercent: ally ? Math.round((ally.hp / ally.maxHp) * 100) : null,
    };
  }
}
