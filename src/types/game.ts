export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type GameMode = 'campaign' | 'free' | 'combat' | 'explore';

export type ViewMode =
  | 'external'
  | 'first_person'
  | 'walk'
  | 'periscope'
  | 'sonar'
  | 'torpedo'
  | 'tactical';

export type RoomId =
  | 'captain'
  | 'comms'
  | 'sonar'
  | 'helm'
  | 'weapons'
  | 'torpedo_bay'
  | 'engine'
  | 'quarters';

export interface RoomMeta {
  id: RoomId;
  name: string;
  zMin: number;
  zMax: number;
  zCenter: number;
  description: string;
}

export const SUBMARINE_ROOMS: RoomMeta[] = [
  { id: 'captain', name: '艦長室', zMin: -28.8, zMax: -21.6, zCenter: -25.2, description: '作戦立案と指揮官待機区画' },
  { id: 'comms', name: '通信室', zMin: -21.6, zMax: -14.4, zCenter: -18.0, description: '無線・暗号通信・電測監視' },
  { id: 'sonar', name: 'ソナー室', zMin: -14.4, zMax: -7.2, zCenter: -10.8, description: '音響探知・接触解析区画' },
  { id: 'helm', name: '操縦室', zMin: -7.2, zMax: 0.0, zCenter: -3.6, description: '中央指揮所・操舵・潜望鏡' },
  { id: 'weapons', name: '武器管制室', zMin: 0.0, zMax: 7.2, zCenter: 3.6, description: '魚雷・ミサイル射撃指揮' },
  { id: 'torpedo_bay', name: '魚雷室', zMin: 7.2, zMax: 14.4, zCenter: 10.8, description: '発射管・予備魚雷格納区画' },
  { id: 'engine', name: '機関室', zMin: 14.4, zMax: 21.6, zCenter: 18.0, description: '動力炉・推進タービン区画' },
  { id: 'quarters', name: '乗組員居住区', zMin: 21.6, zMax: 28.8, zCenter: 25.2, description: '寝台・食堂・休憩区画' },
];

export type ThrottleStep = -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5;

export const THROTTLE_LABELS: Record<ThrottleStep, { label: string; targetKnots: number }> = {
  [-2]: { label: '後進強', targetKnots: -8 },
  [-1]: { label: '後進微', targetKnots: -4 },
  [0]: { label: '停止', targetKnots: 0 },
  [1]: { label: '微速', targetKnots: 5 },
  [2]: { label: '半速', targetKnots: 10 },
  [3]: { label: '原速', targetKnots: 16 },
  [4]: { label: '強速', targetKnots: 23 },
  [5]: { label: '最大戦速', targetKnots: 30 },
};

export type WeatherType = 'clear' | 'fog' | 'rain' | 'storm';

export const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: '晴天',
  fog: '濃霧',
  rain: '雨天',
  storm: '嵐・雷雨',
};

export type VesselClass =
  | 'enemy_sub'
  | 'destroyer'
  | 'frigate'
  | 'cruiser'
  | 'supply'
  | 'transport'
  | 'ally_escort';

export const VESSEL_CLASS_NAMES: Record<VesselClass, string> = {
  enemy_sub: '敵潜水艦',
  destroyer: '敵駆逐艦',
  frigate: '敵フリゲート',
  cruiser: '敵巡洋艦',
  supply: '敵補給艦',
  transport: '敵輸送船',
  ally_escort: '友軍輸送船',
};

export type EnemyAIState =
  | 'patrol'
  | 'alert'
  | 'search'
  | 'pursue'
  | 'engage'
  | 'evade'
  | 'damaged'
  | 'destroyed';

export const AI_STATE_LABELS: Record<EnemyAIState, string> = {
  patrol: '通常航行',
  alert: '警戒',
  search: '探索',
  pursue: '追跡',
  engage: '交戦',
  evade: '離脱',
  damaged: '損傷',
  destroyed: '任務終了',
};

export type ContactCategory =
  | 'unknown'
  | 'submarine'
  | 'surface_warship'
  | 'merchant'
  | 'ally'
  | 'fish_school'
  | 'whale'
  | 'shipwreck'
  | 'seamount'
  | 'torpedo';

export type SonarMode = 'passive' | 'active';

export interface SonarContact {
  id: string;
  trackCode: string;
  entityId: string;
  isHostile: boolean;
  isAlly: boolean;
  category: ContactCategory;
  trueCategory: ContactCategory;
  vesselClass?: VesselClass;
  displayName: string;
  trueName: string;
  bearing: number; // 0-359 deg (estimated with noise error)
  estimatedRange: number; // meters
  trueX: number;
  trueY: number;
  trueZ: number;
  estX: number;
  estZ: number;
  course: number | null; // deg if confident enough
  speedKnots: number | null;
  signalStrength: number; // 0-100
  confidence: number; // 0-100
  noiseDb: number;
  aiState?: EnemyAIState;
  detectedActive: boolean;
  currentlyDetected: boolean;
  lastSeenTime: number;
  depth: number;
  inspected?: boolean;
}

export interface SonarHistoryEntry {
  id: string;
  trackCode: string;
  entityId: string;
  name: string;
  firstSeen: number;
  lastSeen: number;
  lastBearing: number;
  lastRange: number;
  peakStrength: number;
  bestConfidence: number;
  active: boolean;
}

export type TorpedoType = 'wire' | 'acoustic';
export type MissileType = 'explosive' | 'chaff';
export type Faction = 'player' | 'enemy';

export type TorpedoSeekerState =
  | 'arming'
  | 'wire_guided'
  | 'searching'
  | 'tracking'
  | 'lost'
  | 'decoyed'
  | 'terminating';

export interface WeaponEntity {
  id: string;
  kind: 'torpedo' | 'missile';
  faction: Faction;
  ownerId: string;
  torpedoType?: TorpedoType;
  missileType?: MissileType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // deg
  pitch: number; // rad
  speed: number; // m/s
  targetHeading: number;
  targetDepth: number;
  targetEntityId: string | null;
  targetX: number;
  targetZ: number;
  distanceTraveled: number;
  maxRange: number;
  life: number;
  maxLife: number;
  wireConnected: boolean;
  wireIntegrity: number; // 0-100
  wireLossReason?: string;
  seekerState: TorpedoSeekerState;
  seekerConfidence: number; // 0-100
  missilePhase?: 'breach' | 'boost' | 'cruise' | 'terminal' | 'disperse';
  alive: boolean;
  terminateTimer: number;
  jammedErrorX: number;
  jammedErrorZ: number;
}

export interface TorpedoTube {
  index: number; // 0..3
  loadedType: TorpedoType;
  reloadProgress: number; // 0..1 (1 = ready)
  state: 'ready' | 'reloading' | 'empty';
  activeWeaponId: string | null;
}

export type CountermeasureKind = 'flare' | 'chaff';

export interface CountermeasureEntity {
  id: string;
  kind: CountermeasureKind;
  faction: Faction;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  radius: number;
  strength: number;
}

export interface SedimentPlume {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  maxRadius: number;
  intensity: number; // 0..1
  age: number;
  duration: number;
}

export interface ActivePingWave {
  id: string;
  faction: Faction;
  originX: number;
  originZ: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

export interface ExplosionEffect {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'underwater' | 'surface' | 'self_destruct' | 'chaff_burst' | 'splash';
  age: number;
  duration: number;
  scale: number;
}

export type SystemKey =
  | 'engine'
  | 'power'
  | 'sonar'
  | 'comms'
  | 'hull'
  | 'flooding'
  | 'steering';

export interface SystemState {
  key: SystemKey;
  label: string;
  room: RoomId;
  integrity: number; // 0-100
  faulted: boolean;
  repairing: boolean;
  repairProgress: number; // 0-100
}

export type CrewRole =
  | 'xo'
  | 'sonar'
  | 'helm'
  | 'engineer'
  | 'weapons'
  | 'comms'
  | 'mechanic';

export const CREW_ROLE_NAMES: Record<CrewRole, string> = {
  xo: '副長',
  sonar: 'ソナー員',
  helm: '航海士',
  engineer: '機関員',
  weapons: '武器管制員',
  comms: '通信員',
  mechanic: '整備員',
};

export type MessagePriority = 'routine' | 'info' | 'warning' | 'urgent';

export interface CrewMessage {
  id: number;
  role: CrewRole;
  roleName: string;
  text: string;
  timestamp: number;
  priority: MessagePriority;
  whispered: boolean;
}

export interface VesselEntity {
  id: string;
  name: string;
  vesselClass: VesselClass;
  isHostile: boolean;
  isAlly: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  targetHeading: number;
  speedKnots: number;
  targetKnots: number;
  maxKnots: number;
  depth: number;
  targetDepth: number;
  pitch: number;
  roll: number;
  hp: number;
  maxHp: number;
  baseNoiseDb: number;
  currentNoiseDb: number;
  aiState: EnemyAIState;
  suspicion: number; // 0-100
  lastKnownPlayerX: number | null;
  lastKnownPlayerZ: number | null;
  lastKnownPlayerTime: number;
  patrolPoints: Array<{ x: number; z: number }>;
  patrolIndex: number;
  torpedoesWire: number;
  torpedoesAcoustic: number;
  missilesExplosive: number;
  missilesChaff: number;
  flares: number;
  chaffs: number;
  weaponCooldown: number;
  pingCooldown: number;
  cmCooldown: number;
  stateTimer: number;
  sinkTilt: number;
  sinkRoll: number;
  silentMode: boolean;
  jammedFactor: number; // 0-1
  propAngle: number;
  radarAngle: number;
}

export interface AmbientEntity {
  id: string;
  kind: 'fish_school' | 'whale' | 'shipwreck' | 'seamount';
  name: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  radius: number;
  noiseDb: number;
  homeX: number;
  homeZ: number;
  phase: number;
  inspected: boolean;
}

export interface MissionWaypoint {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  reached: boolean;
  kind: 'patrol' | 'escort_goal' | 'extract' | 'wreck';
}

export interface MissionSpawnVessel {
  vesselClass: VesselClass;
  name: string;
  x: number;
  z: number;
  depth?: number;
  heading?: number;
  patrolPoints: Array<{ x: number; z: number }>;
}

export interface MissionDefinition {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  briefing: string;
  mode: GameMode;
  weather: WeatherType;
  timeOfDay: number; // 0..24
  playerStart: { x: number; z: number; depth: number; heading: number };
  initialFuel?: number;
  initialPower?: number;
  initialFaults?: SystemKey[];
  waypoints: Array<{ id: string; label: string; x: number; z: number; radius: number; kind: MissionWaypoint['kind'] }>;
  vessels: MissionSpawnVessel[];
  wrecks: Array<{ id: string; name: string; x: number; z: number }>;
  requiredClassifications?: number;
  requiredKills?: number;
  requiredWrecks?: number;
  requiredRepairs?: boolean;
  escortVesselName?: string;
}

export interface ObjectiveItem {
  label: string;
  detail: string;
  completed: boolean;
}

export interface InteriorInteractable {
  id: string;
  room: RoomId;
  label: string;
  hint: string;
  x: number;
  y: number;
  z: number;
  action: 'periscope' | 'sonar' | 'torpedo' | 'tactical' | 'repair' | 'report' | 'silent';
}

export type ActionKey =
  | 'throttleUp'
  | 'throttleDown'
  | 'turnLeft'
  | 'turnRight'
  | 'turnAuxLeft'
  | 'turnAuxRight'
  | 'ascend'
  | 'dive'
  | 'speedBoost'
  | 'interact'
  | 'silentToggle'
  | 'activePing'
  | 'launchFlare'
  | 'launchChaff'
  | 'emergencyBlow'
  | 'viewExternal'
  | 'viewFirstPerson'
  | 'viewWalk'
  | 'viewPeriscope'
  | 'viewSonar'
  | 'viewTorpedo'
  | 'viewTactical'
  | 'toggleHud'
  | 'menu';

export type KeyBindings = Record<ActionKey, string>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  throttleUp: 'KeyW',
  throttleDown: 'KeyS',
  turnLeft: 'KeyA',
  turnRight: 'KeyD',
  turnAuxLeft: 'KeyQ',
  turnAuxRight: 'KeyE',
  ascend: 'KeyR',
  dive: 'KeyF',
  speedBoost: 'ShiftLeft',
  interact: 'KeyE',
  silentToggle: 'KeyX',
  activePing: 'Space',
  launchFlare: 'KeyC',
  launchChaff: 'KeyV',
  emergencyBlow: 'KeyB',
  viewExternal: 'Digit1',
  viewFirstPerson: 'Digit2',
  viewWalk: 'Digit3',
  viewPeriscope: 'Digit4',
  viewSonar: 'Digit5',
  viewTorpedo: 'Digit6',
  viewTactical: 'Digit7',
  toggleHud: 'KeyH',
  menu: 'Escape',
};

export const ACTION_KEY_LABELS: Record<ActionKey, string> = {
  throttleUp: '前進 / 艦内前進',
  throttleDown: '後退 / 艦内後退',
  turnLeft: '左旋回 / 艦内左移動',
  turnRight: '右旋回 / 艦内右移動',
  turnAuxLeft: '左旋回補助',
  turnAuxRight: '右旋回補助',
  ascend: '上昇 (浮上)',
  dive: '潜航',
  speedBoost: '速度段階切替 / 艦内早歩き',
  interact: '艦内機器操作',
  silentToggle: '静粛航行モード切替',
  activePing: 'アクティブソナー発振',
  launchFlare: 'フレア射出',
  launchChaff: 'チャフ射出',
  emergencyBlow: '緊急浮上',
  viewExternal: '外部視点 (三人称)',
  viewFirstPerson: '艦橋視点 (一人称)',
  viewWalk: '艦内自由歩行視点',
  viewPeriscope: '潜望鏡視点',
  viewSonar: 'ソナー画面',
  viewTorpedo: '魚雷管制画面',
  viewTactical: '作戦状況画面',
  toggleHud: 'HUD格納 / 展開',
  menu: 'メニュー / 一時停止',
};

export interface GameSettings {
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  voiceVolume: number;
  voiceEnabled: boolean;
  mouseSensitivity: number;
  keyBindings: KeyBindings;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.75,
  sfxVolume: 0.85,
  ambientVolume: 0.65,
  voiceVolume: 0.8,
  voiceEnabled: false,
  mouseSensitivity: 1.0,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

export interface SaveData {
  completedMissionIds: string[];
  lastMissionId: string;
  totalSunk: number;
  totalWrecksFound: number;
  totalDistanceKm: number;
  settings: GameSettings;
}

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  depth: number;
  targetDepth: number | null;
  seabedDepth: number;
  clearance: number;
  heading: number;
  autopilotHeading: number | null;
  autopilotPoint: { x: number; z: number } | null;
  pitchDeg: number;
  rollDeg: number;
  rudder: number;
  throttle: ThrottleStep;
  throttleLabel: string;
  speedKnots: number;
  engineRpm: number;
  hull: number;
  power: number;
  fuel: number;
  noiseDb: number;
  ambientNoiseDb: number;
  noiseBreakdown: {
    base: number;
    propulsion: number;
    machinery: number;
    faults: number;
    transient: number;
  };
  silentRunning: boolean;
  emergencyBlowActive: boolean;
  emergencyBlowCooldown: number;
  sonarMode: SonarMode;
  pingCooldown: number;
  periscopeAvailable: boolean;
  periscopeBearing: number;
  periscopeZoom: number;
  periscopeNightVision: boolean;
  periscopeTarget: { name: string; bearing: number; range: number; isHostile: boolean } | null;
  ammo: {
    torpedoWire: number;
    torpedoAcoustic: number;
    missileExplosive: number;
    missileChaff: number;
    flare: number;
    chaff: number;
  };
  tubes: TorpedoTube[];
  missileCooldown: number;
  flareCooldown: number;
  chaffCooldown: number;
  selectedTorpedoType: TorpedoType;
  selectedMissileType: MissileType;
  systems: SystemState[];
  chaffInterference: number; // 0..1
  sedimentTurbidity: number; // 0..1
  enemyJamActive: boolean;
  incomingTorpedoCount: number;
  highestEnemyAlert: EnemyAIState;
  currentRoom: RoomId;
  nearbyInteractable: InteriorInteractable | null;
  crushWarning: boolean;
  depthAlert: boolean;
  floodingActive: boolean;
  snorkeling: boolean;
  wireGuidedCount: number;
}

export interface MissionStats {
  elapsedSec: number;
  enemiesSunk: number;
  contactsClassified: number;
  wrecksInspected: number;
  distanceKm: number;
  torpedoesFired: number;
  missilesFired: number;
  reason: string;
}

export interface UISnapshot {
  phase: GamePhase;
  mode: GameMode;
  missionId: string;
  missionNumber: string;
  missionTitle: string;
  viewMode: ViewMode;
  weather: WeatherType;
  timeOfDay: number;
  simTime: number;
  player: PlayerSnapshot;
  contacts: SonarContact[];
  sonarHistory: SonarHistoryEntry[];
  selectedContactId: string | null;
  selectedWeaponId: string | null;
  weapons: WeaponEntity[];
  countermeasures: CountermeasureEntity[];
  sedimentPlumes: SedimentPlume[];
  waypoints: MissionWaypoint[];
  objectives: ObjectiveItem[];
  messages: CrewMessage[];
  stats: MissionStats;
  allyHpPercent: number | null;
}
