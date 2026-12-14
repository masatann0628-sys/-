import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from '../audio/soundEngine';
import { GameSettings, KeyBindings, UISnapshot } from '../types/game';
import { matchesBinding } from '../utils/storage';
import { buildInteriorScene, InteriorRig } from './interiorScene';
import {
  buildMissileModel,
  buildPlayerSubmarine,
  buildShipwreckModel,
  buildTorpedoModel,
  buildVesselModel,
  buildWhaleModel,
  PlayerSubRig,
  VesselRig,
  WhaleRig,
} from './models';
import { AbyssSimulation, PilotInput } from './simulation';
import { headingToDir, seabedHeightAt, TERRAIN_EXTENT } from './terrain';
import { createProceduralTextures, ProceduralTexturePack } from './textures';

interface TrailParticle {
  alive: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
}

const MAX_TRAIL_PARTICLES = 640;
const MAX_CHAFF_PARTICLES = 420;
const MAX_SEDIMENT_PARTICLES = 360;
const MARINE_SNOW_COUNT = 420;
const RAIN_COUNT = 340;
const KELP_COUNT = 240;
const ROCK_COUNT = 200;
const FISH_PER_SCHOOL = 32;

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorC = new THREE.Color();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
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

export class WorldRenderer {
  private container: HTMLElement;
  private sim: AbyssSimulation;
  private sound: SoundEngine;
  private settings: GameSettings;
  private onSnapshot: (snap: UISnapshot) => void;
  private onToggleHud: () => void;
  private onContextError: (msg: string | null) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private envMap: THREE.Texture | null = null;

  private oceanScene: THREE.Scene;
  private interior: InteriorRig;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private subSpotLight: THREE.PointLight;
  private flareLightA: THREE.PointLight;
  private flareLightB: THREE.PointLight;

  private waterMesh: THREE.Mesh;
  private waterBaseY: Float32Array;
  private sunShaftGroup: THREE.Group;
  private playerRig: PlayerSubRig;

  private vesselRigs = new Map<string, VesselRig>();
  private wreckMeshes = new Map<string, THREE.Group>();
  private whaleRigs = new Map<string, WhaleRig>();
  private weaponMeshes = new Map<string, THREE.Group>();
  private wireLines = new Map<string, THREE.Line>();
  private pingRings = new Map<string, THREE.Mesh>();
  private flareSprites = new Map<string, THREE.Sprite>();
  private explosionGroups = new Map<string, { group: THREE.Group; flash: THREE.Mesh; ring: THREE.Mesh; smoke: THREE.Mesh; spray: THREE.Mesh }>();

  private fishInstanced: THREE.InstancedMesh;
  private kelpInstanced: THREE.InstancedMesh;
  private kelpBase: Array<{ x: number; y: number; z: number; sx: number; sy: number; phase: number }> = [];

  // Particle pools
  private marineSnow: THREE.Points;
  private rainPoints: THREE.Points;

  private trailPool: TrailParticle[] = [];
  private trailCursor = 0;
  private trailGeo: THREE.BufferGeometry;
  private trailPos: Float32Array;
  private trailCol: Float32Array;

  private chaffGeo: THREE.BufferGeometry;
  private chaffPos: Float32Array;

  private sedimentGeo: THREE.BufferGeometry;
  private sedimentPos: Float32Array;

  // Orbit camera state
  private orbitYaw = 0.58;
  private orbitPitch = 0.24;
  private orbitDist = 66;
  private curCamPos = new THREE.Vector3(38, -8, 134);
  private curCamLook = new THREE.Vector3(0, -22, 80);

  // Input state
  private heldCodes = new Set<string>();
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private bubbleSpawnAccum = 0;
  private snapshotAccum = 0;
  private lastFrameMs = performance.now();
  private frameId = 0;
  private disposed = false;
  private contextLost = false;

  constructor(options: {
    container: HTMLElement;
    sim: AbyssSimulation;
    sound: SoundEngine;
    settings: GameSettings;
    onSnapshot: (snap: UISnapshot) => void;
    onToggleHud: () => void;
    onContextError: (msg: string | null) => void;
  }) {
    this.container = options.container;
    this.sim = options.sim;
    this.sound = options.sound;
    this.settings = options.settings;
    this.onSnapshot = options.onSnapshot;
    this.onToggleHud = options.onToggleHud;
    this.onContextError = options.onContextError;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Mandatory procedural RoomEnvironment for PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.camera = new THREE.PerspectiveCamera(
      56,
      (this.container.clientWidth || window.innerWidth) / Math.max(1, this.container.clientHeight || window.innerHeight),
      0.2,
      3400,
    );

    // Build ocean scene with balanced warm key / cool hemisphere / crisp rim lights
    this.oceanScene = new THREE.Scene();
    this.oceanScene.background = new THREE.Color(0x0b3a4a);
    this.oceanScene.fog = new THREE.FogExp2(0x0b3a4a, 0.0042);
    this.oceanScene.environment = this.envMap;

    this.hemiLight = new THREE.HemisphereLight(0x7fd4e6, 0x0d2633, 1.35);
    this.oceanScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    this.sunLight.position.set(180, 320, 140);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.left = -95;
      this.sunLight.shadow.camera.right = 95;
      this.sunLight.shadow.camera.top = 95;
      this.sunLight.shadow.camera.bottom = -95;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.oceanScene.add(this.sunLight);
    this.oceanScene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x5eead4, 0.9);
    this.rimLight.position.set(-160, 80, -210);
    this.oceanScene.add(this.rimLight);

    this.subSpotLight = new THREE.PointLight(0xa7f3d0, 18, 95, 1.4);
    this.oceanScene.add(this.subSpotLight);

    this.flareLightA = new THREE.PointLight(0xfde68a, 0, 260, 1.3);
    this.flareLightB = new THREE.PointLight(0xfef08a, 0, 260, 1.3);
    this.oceanScene.add(this.flareLightA, this.flareLightB);

    // 1. Seabed + distant islands displaced from terrain.ts
    this.buildSeabedMesh();

    // 2. Animated double-sided ocean surface
    const wGeo = new THREE.PlaneGeometry(3600, 3600, 44, 44);
    wGeo.rotateX(-Math.PI / 2);
    this.waterBaseY = new Float32Array(wGeo.attributes.position.count);
    const wMat = new THREE.MeshStandardMaterial({
      color: 0x165e73,
      emissive: 0x082a36,
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.58,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    this.waterMesh = new THREE.Mesh(wGeo, wMat);
    this.waterMesh.receiveShadow = true;
    this.oceanScene.add(this.waterMesh);

    // 3. Soft translucent underwater sunlight god-ray cones near shallow depths
    this.sunShaftGroup = this.buildSunShafts();
    this.oceanScene.add(this.sunShaftGroup);

    // 4. Instanced rocks, kelp stalks, and schooling fish
    this.buildRocksInstanced();
    this.kelpInstanced = this.buildKelpInstanced();
    this.oceanScene.add(this.kelpInstanced);
    this.fishInstanced = this.buildFishInstanced();
    this.oceanScene.add(this.fishInstanced);

    // 5. Hero submarine SS-901 ABYSS
    this.playerRig = buildPlayerSubmarine(this.textures);
    this.oceanScene.add(this.playerRig.group);

    // 6. Pooled dynamic particle buffers
    this.marineSnow = this.buildMarineSnow();
    this.oceanScene.add(this.marineSnow);

    this.rainPoints = this.buildRainPoints();
    this.oceanScene.add(this.rainPoints);

    this.trailPos = new Float32Array(MAX_TRAIL_PARTICLES * 3);
    this.trailCol = new Float32Array(MAX_TRAIL_PARTICLES * 3);
    for (let i = 0; i < MAX_TRAIL_PARTICLES; i++) {
      this.trailPool.push({ alive: false, age: 0, maxAge: 1, x: 0, y: -9999, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });
      this.trailPos[i * 3 + 1] = -9999;
    }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    const trailPts = new THREE.Points(
      this.trailGeo,
      new THREE.PointsMaterial({
        size: 3.6,
        map: this.textures.particleSoftMap,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    trailPts.frustumCulled = false;
    this.oceanScene.add(trailPts);

    this.chaffPos = new Float32Array(MAX_CHAFF_PARTICLES * 3);
    this.chaffPos.fill(-9999);
    this.chaffGeo = new THREE.BufferGeometry();
    this.chaffGeo.setAttribute('position', new THREE.BufferAttribute(this.chaffPos, 3));
    const chaffPts = new THREE.Points(
      this.chaffGeo,
      new THREE.PointsMaterial({
        color: 0xe6f6ff,
        size: 3.1,
        map: this.textures.chaffGlintMap,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    chaffPts.frustumCulled = false;
    this.oceanScene.add(chaffPts);

    this.sedimentPos = new Float32Array(MAX_SEDIMENT_PARTICLES * 3);
    this.sedimentPos.fill(-9999);
    this.sedimentGeo = new THREE.BufferGeometry();
    this.sedimentGeo.setAttribute('position', new THREE.BufferAttribute(this.sedimentPos, 3));
    const sedPts = new THREE.Points(
      this.sedimentGeo,
      new THREE.PointsMaterial({
        color: 0x6f6254,
        size: 26,
        map: this.textures.particleSoftMap,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      }),
    );
    sedPts.frustumCulled = false;
    this.oceanScene.add(sedPts);

    // 7. Explorable 8-compartment 3D interior scene
    this.interior = buildInteriorScene(this.textures, this.envMap);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.oceanScene, this.camera);
    }

    this.bindEvents();
    this.syncDynamicEntities();
    this.onSnapshot(this.sim.getSnapshot());
    this.tick();
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  private buildSeabedMesh(): void {
    const size = TERRAIN_EXTENT * 2;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = seabedHeightAt(x, z);
      pos.setY(i, y);

      if (y > 6) {
        // Volcanic coastal island rock & muted scrub slope
        const t = Math.min(1, y / 95);
        _colorA.setRGB(0.24 + t * 0.14, 0.29 + t * 0.1, 0.23 + t * 0.08);
      } else if (y > -12) {
        // Shallow wet shoreline basalt/sand
        _colorA.setRGB(0.45, 0.44, 0.36);
      } else if (y > -115) {
        // Upper continental shelf olive-teal sand
        const t = (-y - 12) / 103;
        _colorA.setRGB(0.32 - t * 0.12, 0.39 - t * 0.14, 0.37 - t * 0.12);
      } else if (y > -230) {
        // Pelagic dark rock slope
        const t = (-y - 115) / 115;
        _colorA.setRGB(0.2 - t * 0.1, 0.25 - t * 0.12, 0.25 - t * 0.11);
      } else {
        // Deep abyssal trench basalt floor
        _colorA.setRGB(0.08, 0.1, 0.12);
      }
      colors[i * 3] = _colorA.r;
      colors[i * 3 + 1] = _colorA.g;
      colors[i * 3 + 2] = _colorA.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.seabedMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.05,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.oceanScene.add(mesh);
  }

  private buildSunShafts(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.ConeGeometry(18, 92, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x8be9f5,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const offsets = [
      [-45, -42, -30],
      [25, -44, -55],
      [62, -40, 12],
      [-28, -46, 48],
      [8, -43, 4],
    ];
    for (const [ox, oy, oz] of offsets) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(ox, oy, oz);
      m.rotation.z = -0.22;
      m.rotation.x = 0.1;
      g.add(m);
    }
    return g;
  }

  private buildRocksInstanced(): void {
    const geo = new THREE.DodecahedronGeometry(6.5, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4b5759, roughness: 0.92, metalness: 0.08 });
    const inst = new THREE.InstancedMesh(geo, mat, ROCK_COUNT);
    for (let i = 0; i < ROCK_COUNT; i++) {
      const ang = i * 2.39996;
      const dist = 55 + Math.sqrt(i / ROCK_COUNT) * 1650;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      const y = seabedHeightAt(x, z);
      const sx = 0.7 + ((i * 37) % 100) * 0.022;
      const sy = 0.45 + ((i * 53) % 100) * 0.015;
      const sz = 0.7 + ((i * 71) % 100) * 0.02;
      _dummy.position.set(x, y + sy * 2.2, z);
      _dummy.rotation.set(0, ang, (i % 7) * 0.08);
      _dummy.scale.set(sx, sy, sz);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      const tint = 0.75 + ((i * 19) % 30) * 0.01;
      _colorA.setRGB(tint * 0.85, tint * 0.95, tint);
      inst.setColorAt(i, _colorA);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.oceanScene.add(inst);
  }

  private buildKelpInstanced(): THREE.InstancedMesh {
    const geo = new THREE.BoxGeometry(0.95, 14, 0.25);
    geo.translate(0, 7, 0); // Bottom-center pivot grounded flush on seabed
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a5a47, roughness: 0.86, metalness: 0.02 });
    const inst = new THREE.InstancedMesh(geo, mat, KELP_COUNT);
    for (let i = 0; i < KELP_COUNT; i++) {
      const cluster = i % 24;
      const ca = cluster * 2.39996;
      const cd = 70 + cluster * 46;
      const x = Math.cos(ca) * cd + Math.sin(i * 13.7) * 26;
      const z = Math.sin(ca) * cd + Math.cos(i * 9.3) * 26;
      const y = seabedHeightAt(x, z);
      const sy = y > -12 || y < -210 ? 0.001 : 0.75 + (i % 9) * 0.16;
      const sx = 0.85 + (i % 5) * 0.08;
      this.kelpBase.push({ x, y, z, sx, sy, phase: i * 0.7 });
      _dummy.position.set(x, y, z);
      _dummy.scale.set(sx, sy, 1);
      _dummy.rotation.set(0, i * 0.9, 0);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      const t = 0.82 + (i % 6) * 0.05;
      _colorA.setRGB(0.22 * t, 0.52 * t, 0.39 * t);
      inst.setColorAt(i, _colorA);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    return inst;
  }

  private buildFishInstanced(): THREE.InstancedMesh {
    const total = 6 * FISH_PER_SCHOOL;
    const geo = new THREE.ConeGeometry(0.36, 1.85, 5);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9ec5cf, roughness: 0.35, metalness: 0.65 });
    const inst = new THREE.InstancedMesh(geo, mat, total);
    inst.frustumCulled = false;
    return inst;
  }

  private buildMarineSnow(): THREE.Points {
    const arr = new Float32Array(MARINE_SNOW_COUNT * 3);
    for (let i = 0; i < MARINE_SNOW_COUNT; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 180;
      arr[i * 3 + 1] = -Math.random() * 140;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xbde8ec,
        size: 0.95,
        map: this.textures.particleSoftMap,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    pts.frustumCulled = false;
    return pts;
  }

  private buildRainPoints(): THREE.Points {
    const arr = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 180;
      arr[i * 3 + 1] = Math.random() * 70;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xcbe3ee,
        size: 0.9,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    pts.frustumCulled = false;
    pts.visible = false;
    return pts;
  }

  private emitTrail(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const p = this.trailPool[this.trailCursor];
    this.trailCursor = (this.trailCursor + 1) % MAX_TRAIL_PARTICLES;
    p.alive = true;
    p.age = 0;
    p.maxAge = maxAge;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  // --- Event Listeners ---

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0046 * this.settings.mouseSensitivity;

    if (this.sim.phase === 'playing') {
      if (this.sim.viewMode === 'external') {
        this.orbitYaw -= dx * sens;
        this.orbitPitch = Math.max(-0.62, Math.min(1.18, this.orbitPitch + dy * sens));
      } else if (this.sim.viewMode === 'walk' || this.sim.viewMode === 'first_person') {
        this.sim.player.walkYaw -= dx * sens * 1.15;
        this.sim.player.walkPitch = Math.max(-0.72, Math.min(0.68, this.sim.player.walkPitch - dy * sens));
      } else if (this.sim.viewMode === 'periscope') {
        const zoomDamp = 1 / this.sim.player.periscopeZoom;
        this.sim.adjustPeriscope(dx * 0.22 * this.settings.mouseSensitivity * zoomDamp);
      }
    }
  };

  private onPointerUp = (): void => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.sim.phase !== 'playing') return;
    if (this.sim.viewMode === 'external') {
      this.orbitDist = Math.max(26, Math.min(165, this.orbitDist + e.deltaY * 0.08));
    } else if (this.sim.viewMode === 'periscope') {
      this.sim.adjustPeriscope(0, e.deltaY < 0 ? 1 : -1);
    }
  };

  private isKeyHeld(bindings: KeyBindings, action: keyof KeyBindings): boolean {
    const code = bindings[action];
    if (this.heldCodes.has(code)) return true;
    if (code === 'ShiftLeft' && this.heldCodes.has('ShiftRight')) return true;
    return false;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }
    this.sound.unlock();
    const kb = this.settings.keyBindings;

    if (matchesBinding(e.code, kb.menu)) {
      if (this.sim.phase === 'playing') {
        this.sim.setPhase('paused');
        this.onSnapshot(this.sim.getSnapshot());
      } else if (this.sim.phase === 'paused') {
        this.sim.setPhase('playing');
        this.onSnapshot(this.sim.getSnapshot());
      }
      return;
    }

    if (this.sim.phase !== 'playing') return;
    const isFresh = !this.heldCodes.has(e.code);
    this.heldCodes.add(e.code);

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (!isFresh) return;

    if (matchesBinding(e.code, kb.viewExternal)) this.sim.setViewMode('external');
    else if (matchesBinding(e.code, kb.viewFirstPerson)) this.sim.setViewMode('first_person');
    else if (matchesBinding(e.code, kb.viewWalk)) this.sim.setViewMode('walk');
    else if (matchesBinding(e.code, kb.viewPeriscope)) this.sim.setViewMode('periscope');
    else if (matchesBinding(e.code, kb.viewSonar)) this.sim.setViewMode('sonar');
    else if (matchesBinding(e.code, kb.viewTorpedo)) this.sim.setViewMode('torpedo');
    else if (matchesBinding(e.code, kb.viewTactical)) this.sim.setViewMode('tactical');
    else if (matchesBinding(e.code, kb.toggleHud)) this.onToggleHud();
    else if (matchesBinding(e.code, kb.silentToggle)) this.sim.toggleSilentRunning();
    else if (matchesBinding(e.code, kb.activePing)) this.sim.triggerActivePing();
    else if (matchesBinding(e.code, kb.launchFlare)) this.sim.deployCountermeasure('flare');
    else if (matchesBinding(e.code, kb.launchChaff)) this.sim.deployCountermeasure('chaff');
    else if (matchesBinding(e.code, kb.emergencyBlow)) this.sim.triggerEmergencyBlow();
    else if (this.sim.viewMode === 'walk' && matchesBinding(e.code, kb.interact)) {
      this.triggerNearbyInteractable();
    } else if (this.sim.viewMode !== 'walk') {
      if (matchesBinding(e.code, kb.throttleUp)) this.sim.adjustThrottle(1);
      else if (matchesBinding(e.code, kb.throttleDown)) this.sim.adjustThrottle(-1);
      else if (matchesBinding(e.code, kb.speedBoost)) this.sim.cycleSpeedStep();
    }
    this.onSnapshot(this.sim.getSnapshot());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldCodes.delete(e.code);
  };

  private onBlur = (): void => {
    this.heldCodes.clear();
    this.dragging = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.onContextError('WebGL描画コンテキストが一時中断されました。復元を試行しています。');
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.onContextError(null);
  };

  triggerNearbyInteractable(): void {
    const near = this.sim.player.nearbyInteractable;
    if (!near) return;
    switch (near.action) {
      case 'periscope':
        this.sim.setViewMode('periscope');
        break;
      case 'sonar':
        this.sim.setViewMode('sonar');
        break;
      case 'torpedo':
        this.sim.setViewMode('torpedo');
        break;
      case 'tactical':
        this.sim.setViewMode('tactical');
        break;
      case 'repair':
        this.sim.startRepairInRoom(near.room);
        break;
      case 'report':
        this.sim.requestCrewStatusReport();
        break;
      case 'silent':
        this.sim.toggleSilentRunning();
        break;
    }
    this.onSnapshot(this.sim.getSnapshot());
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private updateWalkControls(dt: number): void {
    const kb = this.settings.keyBindings;
    const p = this.sim.player;
    let forward = 0;
    let strafe = 0;
    if (this.isKeyHeld(kb, 'throttleUp')) forward += 1;
    if (this.isKeyHeld(kb, 'throttleDown')) forward -= 1;
    if (this.isKeyHeld(kb, 'turnLeft')) strafe -= 1;
    if (this.isKeyHeld(kb, 'turnRight')) strafe += 1;

    // Optional keyboard smooth turn with Q while walking
    if (this.isKeyHeld(kb, 'turnAuxLeft')) p.walkYaw += dt * 1.85;

    const moving = forward !== 0 || strafe !== 0;
    const sprint = this.isKeyHeld(kb, 'speedBoost');
    if (moving) {
      const len = Math.hypot(forward, strafe);
      forward /= len;
      strafe /= len;
      const spd = sprint ? 5.6 : 3.4;
      const sinY = Math.sin(p.walkYaw);
      const cosY = Math.cos(p.walkYaw);
      const nx = p.walkX + (-sinY * forward + cosY * strafe) * spd * dt;
      const nz = p.walkZ + (-cosY * forward - sinY * strafe) * spd * dt;
      const clamped = this.interior.clampWalkPosition(nx, nz);
      p.walkX = clamped.x;
      p.walkZ = clamped.z;
      p.currentRoom = clamped.room;
      this.sound.playFootstep(dt, sprint);
    }

    // Nearest interactive station within reach
    let closest = null;
    let closestDist = 2.65;
    for (const item of this.interior.interactables) {
      const d = Math.hypot(item.x - p.walkX, item.z - p.walkZ);
      if (d < closestDist) {
        closestDist = d;
        closest = item;
      }
    }
    p.nearbyInteractable = closest;
  }

  private syncDynamicEntities(): void {
    // Vessels
    const vesselIds = new Set(this.sim.vessels.map((v) => v.id));
    for (const [id, rig] of this.vesselRigs) {
      if (!vesselIds.has(id)) {
        this.oceanScene.remove(rig.group);
        this.vesselRigs.delete(id);
      }
    }
    for (const v of this.sim.vessels) {
      let rig = this.vesselRigs.get(v.id);
      if (!rig) {
        rig = buildVesselModel(v.vesselClass, this.textures);
        this.oceanScene.add(rig.group);
        this.vesselRigs.set(v.id, rig);
      }
      const bob = v.depth === 0 && v.aiState !== 'destroyed'
        ? Math.sin(this.sim.simTime * 1.15 + v.x * 0.02) * (this.sim.weather === 'storm' ? 1.5 : 0.45)
        : 0;
      rig.group.position.set(v.x, v.y + bob, v.z);
      rig.group.rotation.order = 'YXZ';
      rig.group.rotation.y = -(v.heading * Math.PI) / 180;
      rig.group.rotation.x = v.aiState === 'destroyed' ? v.sinkTilt : bob * 0.015;
      rig.group.rotation.z = v.aiState === 'destroyed' ? v.sinkRoll : v.roll;
      if (rig.radarDish) rig.radarDish.rotation.y = v.radarAngle;
      if (rig.propeller) rig.propeller.rotation.z = v.propAngle;
    }

    // Shipwrecks & whales
    const wreckIds = new Set<string>();
    const whaleIds = new Set<string>();
    for (const a of this.sim.ambients) {
      if (a.kind === 'shipwreck') {
        wreckIds.add(a.id);
        let mesh = this.wreckMeshes.get(a.id);
        if (!mesh) {
          mesh = buildShipwreckModel(this.textures);
          this.oceanScene.add(mesh);
          this.wreckMeshes.set(a.id, mesh);
        }
        mesh.position.set(a.x, a.y, a.z);
        mesh.rotation.y = (a.heading * Math.PI) / 180;
      } else if (a.kind === 'whale') {
        whaleIds.add(a.id);
        let rig = this.whaleRigs.get(a.id);
        if (!rig) {
          rig = buildWhaleModel();
          this.oceanScene.add(rig.group);
          this.whaleRigs.set(a.id, rig);
        }
        rig.group.position.set(a.x, a.y + Math.sin(this.sim.simTime * 0.9 + a.phase) * 1.8, a.z);
        rig.group.rotation.y = -(a.heading * Math.PI) / 180;
        rig.tailGroup.rotation.x = Math.sin(this.sim.simTime * 2.1 + a.phase) * 0.34;
      }
    }
    for (const [id, m] of this.wreckMeshes) {
      if (!wreckIds.has(id)) {
        this.oceanScene.remove(m);
        this.wreckMeshes.delete(id);
      }
    }
    for (const [id, r] of this.whaleRigs) {
      if (!whaleIds.has(id)) {
        this.oceanScene.remove(r.group);
        this.whaleRigs.delete(id);
      }
    }

    // Weapons (torpedoes + wire tethers + flying missiles)
    const weaponIds = new Set(this.sim.weapons.map((w) => w.id));
    for (const [id, m] of this.weaponMeshes) {
      if (!weaponIds.has(id)) {
        this.oceanScene.remove(m);
        this.weaponMeshes.delete(id);
      }
    }
    for (const [id, line] of this.wireLines) {
      if (!weaponIds.has(id)) {
        line.geometry.dispose();
        this.oceanScene.remove(line);
        this.wireLines.delete(id);
      }
    }
    for (const w of this.sim.weapons) {
      let mesh = this.weaponMeshes.get(w.id);
      if (!mesh) {
        if (w.kind === 'torpedo') {
          const accent = w.faction === 'enemy' ? 0xef4444 : w.torpedoType === 'wire' ? 0x2dd4bf : 0x38bdf8;
          mesh = buildTorpedoModel(accent);
        } else {
          mesh = buildMissileModel(w.missileType === 'chaff');
        }
        this.oceanScene.add(mesh);
        this.weaponMeshes.set(w.id, mesh);
      }
      mesh.position.set(w.x, w.y, w.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = -(w.heading * Math.PI) / 180;
      mesh.rotation.x = w.pitch;

      // Visible tactical guidance wire line for live connected player wire-guided torpedoes
      if (w.kind === 'torpedo' && w.faction === 'player' && w.wireConnected) {
        let line = this.wireLines.get(w.id);
        if (!line) {
          const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
          const mat = new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.45 });
          line = new THREE.Line(g, mat);
          line.frustumCulled = false;
          this.oceanScene.add(line);
          this.wireLines.set(w.id, line);
        }
        const attr = line.geometry.attributes.position as THREE.BufferAttribute;
        attr.setXYZ(0, this.sim.player.x, this.sim.player.y, this.sim.player.z);
        attr.setXYZ(1, w.x, w.y, w.z);
        attr.needsUpdate = true;
      } else {
        const old = this.wireLines.get(w.id);
        if (old) {
          old.geometry.dispose();
          this.oceanScene.remove(old);
          this.wireLines.delete(w.id);
        }
      }
    }

    // Active sonar expanding 3D acoustic ring
    const pingIds = new Set(this.sim.pingWaves.map((pw) => pw.id));
    for (const [id, mesh] of this.pingRings) {
      if (!pingIds.has(id)) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.oceanScene.remove(mesh);
        this.pingRings.delete(id);
      }
    }
    for (const pw of this.sim.pingWaves) {
      let mesh = this.pingRings.get(pw.id);
      if (!mesh) {
        const geo = new THREE.RingGeometry(0.95, 1.0, 64);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: pw.faction === 'player' ? 0x2dd4bf : 0xf87171,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        mesh = new THREE.Mesh(geo, mat);
        this.oceanScene.add(mesh);
        this.pingRings.set(pw.id, mesh);
      }
      mesh.position.set(pw.originX, this.sim.player.y - 1.5, pw.originZ);
      mesh.scale.set(pw.radius, 1, pw.radius);
      (mesh.material as THREE.MeshBasicMaterial).opacity = pw.alpha * 0.42;
    }

    // Flare bright sprites + dynamic underwater illumination lights
    const flareIds = new Set<string>();
    let lightSlot = 0;
    this.flareLightA.intensity = 0;
    this.flareLightB.intensity = 0;
    for (const cm of this.sim.countermeasures) {
      if (cm.kind !== 'flare') continue;
      flareIds.add(cm.id);
      let sp = this.flareSprites.get(cm.id);
      if (!sp) {
        const mat = new THREE.SpriteMaterial({
          map: this.textures.particleSoftMap,
          color: 0xfef08a,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        sp = new THREE.Sprite(mat);
        this.oceanScene.add(sp);
        this.flareSprites.set(cm.id, sp);
      }
      const pulse = 1 + Math.sin(this.sim.simTime * 22 + cm.x) * 0.16;
      const size = 24 * cm.strength * pulse;
      sp.position.set(cm.x, cm.y, cm.z);
      sp.scale.set(size, size, 1);
      if (lightSlot === 0) {
        this.flareLightA.position.set(cm.x, cm.y, cm.z);
        this.flareLightA.intensity = 68 * cm.strength * pulse;
        lightSlot++;
      } else if (lightSlot === 1) {
        this.flareLightB.position.set(cm.x, cm.y, cm.z);
        this.flareLightB.intensity = 68 * cm.strength * pulse;
        lightSlot++;
      }
    }
    for (const [id, sp] of this.flareSprites) {
      if (!flareIds.has(id)) {
        (sp.material as THREE.Material).dispose();
        this.oceanScene.remove(sp);
        this.flareSprites.delete(id);
      }
    }

    // Explosions, water splashes, and chaff bursts
    const expIds = new Set(this.sim.explosions.map((e) => e.id));
    for (const [id, entry] of this.explosionGroups) {
      if (!expIds.has(id)) {
        this.oceanScene.remove(entry.group);
        this.explosionGroups.delete(id);
      }
    }
    for (const ex of this.sim.explosions) {
      let entry = this.explosionGroups.get(ex.id);
      if (!entry) {
        const group = new THREE.Group();
        const isChaff = ex.kind === 'chaff_burst';
        const isSplash = ex.kind === 'splash';
        const isSelf = ex.kind === 'self_destruct';
        const flashColor = isChaff ? 0xe0f2fe : isSplash ? 0xe2f5fa : isSelf ? 0x5eead4 : 0xffb347;
        const flash = new THREE.Mesh(
          new THREE.SphereGeometry(4, 14, 10),
          new THREE.MeshBasicMaterial({ color: flashColor, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }),
        );
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(3.2, 4.2, 28),
          new THREE.MeshBasicMaterial({ color: flashColor, transparent: true, opacity: 0.7, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        const smoke = new THREE.Mesh(
          new THREE.SphereGeometry(5, 12, 8),
          new THREE.MeshStandardMaterial({
            color: isChaff ? 0xcbd5e1 : isSplash ? 0xdbeafe : 0x2f2a27,
            roughness: 0.95,
            transparent: true,
            opacity: 0.6,
          }),
        );
        const spray = new THREE.Mesh(
          new THREE.ConeGeometry(7, 36, 12),
          new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: ex.kind === 'surface' || isSplash ? 0.65 : 0 }),
        );
        spray.position.y = 16;
        group.add(flash, ring, smoke, spray);
        this.oceanScene.add(group);
        entry = { group, flash, ring, smoke, spray };
        this.explosionGroups.set(ex.id, entry);
      }
      const t = ex.age / ex.duration;
      entry.group.position.set(ex.x, ex.y, ex.z);
      const fs = (1 + t * 7.5) * ex.scale;
      entry.flash.scale.setScalar(fs);
      (entry.flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 2.1);

      const rs = (1 + t * 14) * ex.scale;
      entry.ring.scale.setScalar(rs);
      (entry.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.72);

      const ss = (0.9 + t * 8.5) * ex.scale;
      entry.smoke.scale.setScalar(ss);
      entry.smoke.position.y = t * (ex.kind === 'surface' ? 28 : 14);
      (entry.smoke.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (1 - t) * 0.58);

      if (ex.kind === 'surface' || ex.kind === 'splash') {
        entry.spray.scale.set(1 + t * 1.4, Math.sin(Math.min(1, t) * Math.PI) * 1.35 * ex.scale, 1 + t * 1.4);
        (entry.spray.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.7);
      }
    }
  }

  private updateParticlesAndEnvironment(dt: number): void {
    const p = this.sim.player;
    const t = this.sim.simTime;

    // 1. Hero submarine transform & animated control surfaces
    this.playerRig.group.position.set(p.x, p.y, p.z);
    this.playerRig.group.rotation.order = 'YXZ';
    this.playerRig.group.rotation.y = -(p.heading * Math.PI) / 180;
    this.playerRig.group.rotation.x = p.pitch;
    this.playerRig.group.rotation.z = p.roll;
    this.playerRig.propeller.rotation.z = p.propAngle;
    this.playerRig.sternRudder.rotation.y = -p.rudder * 0.48;
    this.playerRig.sternElevator.rotation.x = p.diveCmd * 0.42;
    this.playerRig.bowPlaneL.rotation.x = -p.diveCmd * 0.45;
    this.playerRig.bowPlaneR.rotation.x = -p.diveCmd * 0.45;

    // Telescoping masts rise near periscope depth
    const depth = -p.y;
    const periExtend = depth <= 26 && (this.sim.viewMode === 'periscope' || depth <= 16) ? 1 : 0;
    const snkExtend = depth <= 18 && !p.silentRunning ? 1 : 0;
    this.playerRig.periscopeMast.position.y = THREE.MathUtils.damp(this.playerRig.periscopeMast.position.y, 4.2 + periExtend * 4.4, 3.5, dt);
    this.playerRig.periscopeMast.rotation.y = -((p.periscopeBearing - p.heading) * Math.PI) / 180;
    this.playerRig.radarMast.position.y = THREE.MathUtils.damp(this.playerRig.radarMast.position.y, 4.0 + snkExtend * 3.8, 3.5, dt);
    this.playerRig.snorkelMast.position.y = THREE.MathUtils.damp(this.playerRig.snorkelMast.position.y, 3.8 + snkExtend * 3.8, 3.5, dt);

    // Stronger underwater spotlights in deeper dark water (dimmed during silent running)
    const beamOpacity = p.silentRunning ? 0.0 : Math.min(0.16, 0.045 + (depth / 180) * 0.12);
    (this.playerRig.headlightBeamL.material as THREE.MeshBasicMaterial).opacity = beamOpacity;
    const dir = headingToDir(p.heading);
    this.subSpotLight.position.set(p.x + dir.x * 38, p.y + 1, p.z + dir.z * 38);
    this.subSpotLight.intensity = p.silentRunning ? 0 : 12 + Math.min(28, depth * 0.16);

    // Follow shadow light onto player
    this.sunLight.position.set(p.x + 150, 290, p.z + 120);
    this.sunLight.target.position.set(p.x, p.y, p.z);

    // 2. Animated ocean surface snapped loosely around camera
    this.waterMesh.position.set(Math.round(p.x / 80) * 80, 0, Math.round(p.z / 80) * 80);
    const wPos = this.waterMesh.geometry.attributes.position as THREE.BufferAttribute;
    const amp = this.sim.weather === 'storm' ? 2.6 : this.sim.weather === 'rain' ? 1.35 : 0.65;
    for (let i = 0; i < this.waterBaseY.length; i++) {
      const wx = wPos.getX(i) + this.waterMesh.position.x;
      const wz = wPos.getZ(i) + this.waterMesh.position.z;
      const h = Math.sin(wx * 0.015 + t * 1.45) * Math.cos(wz * 0.013 + t * 1.1) * amp + Math.sin((wx + wz) * 0.028 - t * 2.1) * amp * 0.35;
      wPos.setY(i, h);
    }
    wPos.needsUpdate = true;

    // 3. Sunlight shafts fade as depth or night increases
    const daylight = Math.max(0.08, Math.sin(Math.max(0, Math.min(1, (this.sim.timeOfDay - 5) / 14)) * Math.PI));
    this.sunShaftGroup.position.set(p.x, 0, p.z);
    const shaftVisible = depth < 120 && this.camera.position.y < -0.5 && daylight > 0.18 && this.sim.weather !== 'storm';
    this.sunShaftGroup.visible = shaftVisible;
    if (shaftVisible) {
      const childMat = (this.sunShaftGroup.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      childMat.opacity = Math.max(0, (1 - depth / 120) * daylight * 0.075);
    }

    // 4. Gently sway seabed kelp stalks
    for (let i = 0; i < KELP_COUNT; i++) {
      const k = this.kelpBase[i];
      if (k.sy < 0.01) continue;
      _dummy.position.set(k.x, k.y, k.z);
      _dummy.scale.set(k.sx, k.sy, 1);
      _dummy.rotation.set(Math.sin(t * 1.1 + k.phase) * 0.14, i * 0.9, Math.cos(t * 0.9 + k.phase) * 0.16);
      _dummy.updateMatrix();
      this.kelpInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.kelpInstanced.instanceMatrix.needsUpdate = true;

    // 5. Schooling fish orbiting around live sonar fish_school entities
    const schools = this.sim.ambients.filter((a) => a.kind === 'fish_school');
    let fIdx = 0;
    for (let s = 0; s < schools.length && s < 6; s++) {
      const sc = schools[s];
      for (let j = 0; j < FISH_PER_SCHOOL; j++) {
        const a = t * 1.45 + j * 0.9 + s;
        const rad = 4 + (j % 7) * 2.1;
        const fx = sc.x + Math.cos(a) * rad;
        const fy = sc.y + Math.sin(a * 1.7 + j) * 3.4;
        const fz = sc.z + Math.sin(a) * rad;
        _dummy.position.set(fx, fy, fz);
        _dummy.rotation.set(0, -a, 0);
        const scF = 0.78 + (j % 4) * 0.12;
        _dummy.scale.setScalar(scF);
        _dummy.updateMatrix();
        this.fishInstanced.setMatrixAt(fIdx++, _dummy.matrix);
      }
    }
    this.fishInstanced.instanceMatrix.needsUpdate = true;

    // 6. Emit propeller bubbles, emergency blow surge, torpedo wakes, missile smoke, flare embers
    this.bubbleSpawnAccum += dt;
    if (this.bubbleSpawnAccum >= 0.045) {
      this.bubbleSpawnAccum = 0;
      const tailX = p.x - dir.x * 30;
      const tailY = p.y - Math.sin(p.pitch) * 30;
      const tailZ = p.z - dir.z * 30;
      if (Math.abs(p.speedKnots) > 2.2) {
        const cnt = Math.abs(p.speedKnots) > 15 ? 3 : 1;
        for (let i = 0; i < cnt; i++) {
          this.emitTrail(
            tailX + (Math.random() - 0.5) * 2.4,
            tailY + (Math.random() - 0.5) * 2.2,
            tailZ + (Math.random() - 0.5) * 2.4,
            (Math.random() - 0.5) * 1.5,
            1.4 + Math.random() * 1.6,
            (Math.random() - 0.5) * 1.5,
            2.2,
            0.78,
            0.94,
            0.98,
          );
        }
      }
      if (p.emergencyBlowTimer > 0) {
        for (let i = 0; i < 6; i++) {
          this.emitTrail(
            p.x + (Math.random() - 0.5) * 8,
            p.y + (Math.random() - 0.5) * 3,
            p.z + (Math.random() - 0.5) * 26,
            (Math.random() - 0.5) * 3,
            8 + Math.random() * 6,
            (Math.random() - 0.5) * 3,
            2.0,
            0.88,
            0.98,
            1.0,
          );
        }
      }
      for (const w of this.sim.weapons) {
        if (w.kind === 'torpedo') {
          this.emitTrail(
            w.x,
            w.y,
            w.z,
            (Math.random() - 0.5) * 1.2,
            1.5,
            (Math.random() - 0.5) * 1.2,
            2.6,
            w.faction === 'enemy' ? 0.98 : 0.72,
            w.faction === 'enemy' ? 0.72 : 0.96,
            w.faction === 'enemy' ? 0.7 : 0.96,
          );
        } else {
          this.emitTrail(
            w.x,
            w.y,
            w.z,
            (Math.random() - 0.5) * 4,
            (Math.random() - 0.5) * 3,
            (Math.random() - 0.5) * 4,
            1.9,
            0.95,
            0.93,
            0.88,
          );
        }
      }
      for (const cm of this.sim.countermeasures) {
        if (cm.kind === 'flare') {
          this.emitTrail(
            cm.x + (Math.random() - 0.5) * 2,
            cm.y + (Math.random() - 0.5) * 2,
            cm.z + (Math.random() - 0.5) * 2,
            (Math.random() - 0.5) * 2,
            2.8,
            (Math.random() - 0.5) * 2,
            1.4,
            1.0,
            0.9,
            0.48,
          );
        }
      }
    }

    for (let i = 0; i < MAX_TRAIL_PARTICLES; i++) {
      const tp = this.trailPool[i];
      if (!tp.alive) continue;
      tp.age += dt;
      if (tp.age >= tp.maxAge) {
        tp.alive = false;
        this.trailPos[i * 3 + 1] = -9999;
        continue;
      }
      tp.x += tp.vx * dt;
      tp.y += tp.vy * dt;
      tp.z += tp.vz * dt;
      const fade = 1 - tp.age / tp.maxAge;
      this.trailPos[i * 3] = tp.x;
      this.trailPos[i * 3 + 1] = tp.y;
      this.trailPos[i * 3 + 2] = tp.z;
      this.trailCol[i * 3] = tp.r * fade;
      this.trailCol[i * 3 + 1] = tp.g * fade;
      this.trailCol[i * 3 + 2] = tp.b * fade;
    }
    (this.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // 7. Glittering metallic chaff clouds
    const chaffList = this.sim.countermeasures.filter((c) => c.kind === 'chaff');
    let cPtr = 0;
    if (chaffList.length > 0) {
      const perCloud = Math.floor(MAX_CHAFF_PARTICLES / chaffList.length);
      for (const cm of chaffList) {
        const spread = Math.min(cm.radius * 0.45, 16 + cm.life * 7.5);
        for (let k = 0; k < perCloud && cPtr < MAX_CHAFF_PARTICLES; k++) {
          const s1 = Math.sin(k * 12.9898 + t * 0.7) * 43758.5453;
          const a = (s1 - Math.floor(s1)) * Math.PI * 2;
          const r = spread * (0.2 + ((k * 37) % 100) / 125);
          const yOff = Math.sin(k * 3.1 + t * 1.4) * spread * 0.42;
          this.chaffPos[cPtr * 3] = cm.x + Math.cos(a) * r;
          this.chaffPos[cPtr * 3 + 1] = cm.y + yOff;
          this.chaffPos[cPtr * 3 + 2] = cm.z + Math.sin(a) * r;
          cPtr++;
        }
      }
    }
    while (cPtr < MAX_CHAFF_PARTICLES) {
      this.chaffPos[cPtr * 3 + 1] = -9999;
      cPtr++;
    }
    (this.chaffGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 8. Rising brown-gray seabed sediment silt plumes
    const plumes = this.sim.sedimentPlumes;
    let sPtr = 0;
    if (plumes.length > 0) {
      const perPlume = Math.floor(MAX_SEDIMENT_PARTICLES / plumes.length);
      for (const pl of plumes) {
        for (let k = 0; k < perPlume && sPtr < MAX_SEDIMENT_PARTICLES; k++) {
          const ang = k * 2.39996 + t * 0.16;
          const r = pl.radius * 0.8 * Math.sqrt((k % perPlume) / perPlume);
          const rise = ((k * 17) % 100) / 100 * 38 * pl.intensity;
          this.sedimentPos[sPtr * 3] = pl.x + Math.cos(ang) * r;
          this.sedimentPos[sPtr * 3 + 1] = pl.y + rise + Math.sin(t + k) * 2.5;
          this.sedimentPos[sPtr * 3 + 2] = pl.z + Math.sin(ang) * r;
          sPtr++;
        }
      }
    }
    while (sPtr < MAX_SEDIMENT_PARTICLES) {
      this.sedimentPos[sPtr * 3 + 1] = -9999;
      sPtr++;
    }
    (this.sedimentGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 9. Camera-wrapped underwater marine snow
    const snowPos = this.marineSnow.geometry.attributes.position as THREE.BufferAttribute;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    this.marineSnow.visible = cy < 2;
    if (this.marineSnow.visible) {
      for (let i = 0; i < MARINE_SNOW_COUNT; i++) {
        let sx = snowPos.getX(i);
        let sy = snowPos.getY(i) - dt * 0.65;
        let sz = snowPos.getZ(i);
        if (sx - cx > 90) sx -= 180;
        else if (sx - cx < -90) sx += 180;
        if (sz - cz > 90) sz -= 180;
        else if (sz - cz < -90) sz += 180;
        if (sy > -0.5 || sy < cy - 65) sy = Math.min(-1, cy + (Math.random() - 0.3) * 85);
        snowPos.setXYZ(i, sx, sy, sz);
      }
      snowPos.needsUpdate = true;
    }

    // 10. Falling rain streaks above ocean surface
    const showRain = cy >= -1.5 && (this.sim.weather === 'rain' || this.sim.weather === 'storm');
    this.rainPoints.visible = showRain;
    if (showRain) {
      const rPos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
      const fall = this.sim.weather === 'storm' ? 92 : 58;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let rx = rPos.getX(i) + (this.sim.weather === 'storm' ? dt * 16 : 0);
        let ry = rPos.getY(i) - dt * fall;
        let rz = rPos.getZ(i);
        if (ry < 0) {
          rx = cx + (Math.random() - 0.5) * 180;
          ry = 48 + Math.random() * 28;
          rz = cz + (Math.random() - 0.5) * 180;
        }
        rPos.setXYZ(i, rx, ry, rz);
      }
      rPos.needsUpdate = true;
    }

    // 11. Underwater vs above-water sky color, lighting, depth darkness & turbidity fog
    const camDepth = Math.max(0, -this.camera.position.y);
    const fog = this.oceanScene.fog as THREE.FogExp2;
    const bg = this.oceanScene.background as THREE.Color;
    const flash = this.sim.lightningFlash;

    if (this.camera.position.y >= 0.05) {
      // Above sea level (periscope or surfaced external camera)
      const isNight = daylight < 0.2;
      const isTwilight = Math.abs(this.sim.timeOfDay - 6.3) < 1.3 || Math.abs(this.sim.timeOfDay - 17.7) < 1.4;
      if (this.sim.weather === 'storm') {
        _colorA.setRGB(0.14 + flash * 0.65, 0.19 + flash * 0.68, 0.24 + flash * 0.72);
      } else if (this.sim.weather === 'fog') {
        _colorA.setRGB(0.42 * daylight + 0.07, 0.49 * daylight + 0.09, 0.52 * daylight + 0.11);
      } else if (isTwilight) {
        _colorA.setRGB(0.68, 0.44, 0.34);
      } else if (isNight) {
        _colorA.setRGB(0.05, 0.09, 0.16);
      } else {
        _colorA.setRGB(0.38, 0.62, 0.78);
      }
      bg.copy(_colorA);
      fog.color.copy(_colorA);
      fog.density =
        this.sim.weather === 'fog'
          ? 0.0022
          : this.sim.weather === 'storm'
            ? 0.00125
            : this.sim.weather === 'rain'
              ? 0.0009
              : 0.00046;
      this.sunLight.intensity = (this.sim.weather === 'storm' ? 0.8 + flash * 3.0 : 0.45 + daylight * 2.15);
      this.hemiLight.intensity = 0.45 + daylight * 1.1;
      (this.waterMesh.material as THREE.MeshStandardMaterial).opacity = 0.92;
    } else {
      // Progressive realistic depth color attenuation
      const d1 = Math.min(1, camDepth / 78);
      const d2 = Math.max(0, Math.min(1, (camDepth - 78) / 145));
      _colorA.setRGB(0.06, 0.28, 0.36).multiplyScalar(0.45 + daylight * 0.65); // sunlit shallow teal
      _colorB.setRGB(0.025, 0.11, 0.19); // mid pelagic cobalt
      _colorC.setRGB(0.007, 0.02, 0.036); // deep dark abyss
      _colorA.lerp(_colorB, d1).lerp(_colorC, d2);

      // Blend murky brownish-gray silt tint when inside/near seabed sediment plume
      const turb = p.sedimentTurbidity;
      if (turb > 0.01) {
        _colorB.setRGB(0.28, 0.24, 0.19);
        _colorA.lerp(_colorB, turb * 0.78);
      }
      bg.copy(_colorA);
      fog.color.copy(_colorA);
      fog.density = 0.0028 + d1 * 0.0026 + d2 * 0.0062 + turb * 0.014;
      this.sunLight.intensity = Math.max(0.25, (2.35 * (0.35 + daylight * 0.75)) * (1 - d1 * 0.55 - d2 * 0.38));
      this.hemiLight.intensity = Math.max(0.32, (1.42 * (0.45 + daylight * 0.6)) * (1 - d1 * 0.42 - d2 * 0.42));
      this.rimLight.intensity = Math.max(0.36, 0.98 * (1 - d2 * 0.5));
      (this.waterMesh.material as THREE.MeshStandardMaterial).opacity = 0.74;
    }
  }

  private updateCamera(dt: number): void {
    const p = this.sim.player;
    const damp = 1 - Math.exp(-7.5 * dt);

    if (this.sim.phase === 'title') {
      const ang = 0.62 + Math.sin(this.sim.simTime * 0.11) * 0.28;
      const dist = 54;
      const camX = p.x + Math.sin(ang) * dist;
      const camY = p.y + 10.5 + Math.sin(this.sim.simTime * 0.24) * 1.8;
      const camZ = p.z + Math.cos(ang) * dist;
      const leftX = -Math.cos(ang) * 11;
      const leftZ = Math.sin(ang) * 11;
      const targetPos = _vec3A.set(camX, camY, camZ);
      const targetLook = _vec3B.set(p.x + leftX, p.y + 1.5, p.z - 4 + leftZ);
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(targetPos);
      this.camera.lookAt(targetLook);
      return;
    }

    if (this.sim.viewMode === 'external') {
      const subYaw = -(p.heading * Math.PI) / 180;
      const worldYaw = subYaw + this.orbitYaw;
      const cosP = Math.cos(this.orbitPitch);
      _vec3A.set(
        p.x + Math.sin(worldYaw) * cosP * this.orbitDist,
        p.y + 4.5 + Math.sin(this.orbitPitch) * this.orbitDist,
        p.z + Math.cos(worldYaw) * cosP * this.orbitDist,
      );
      const minFloor = seabedHeightAt(_vec3A.x, _vec3A.z) + 3.2;
      if (_vec3A.y < minFloor) _vec3A.y = minFloor;
      _vec3B.set(p.x, p.y + 2.8, p.z);
      if (this.curCamPos.distanceTo(_vec3A) > 280) {
        this.curCamPos.copy(_vec3A);
        this.curCamLook.copy(_vec3B);
      } else {
        this.curCamPos.lerp(_vec3A, damp);
        this.curCamLook.lerp(_vec3B, damp);
      }
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54 + Math.abs(p.speedKnots) * 0.18, 5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.curCamPos);
      this.camera.lookAt(this.curCamLook);
    } else if (this.sim.viewMode === 'periscope') {
      const depth = -p.y;
      const bob = Math.sin(this.sim.simTime * 1.9) * (this.sim.weather === 'storm' ? 0.55 : 0.14);
      const eyeY = depth <= 24 ? 4.4 + bob : p.y + 12.5;
      this.camera.position.set(p.x, eyeY, p.z);
      const brgRad = (p.periscopeBearing * Math.PI) / 180;
      this.camera.lookAt(p.x + Math.sin(brgRad) * 200, eyeY + bob * 1.2 - 1.5, p.z - Math.cos(brgRad) * 200);
      const desiredFov = 50 / p.periscopeZoom;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 9, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.sim.viewMode === 'first_person' || this.sim.viewMode === 'walk') {
      const rollSway = p.roll * 0.25;
      const eyeY = this.sim.viewMode === 'walk' ? 1.64 : 1.72;
      this.camera.position.set(p.walkX, eyeY, p.walkZ);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.walkYaw;
      this.camera.rotation.x = p.walkPitch;
      this.camera.rotation.z = rollSway;
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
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

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    const kb = this.settings.keyBindings;
    if (this.sim.phase === 'playing') {
      if (this.sim.viewMode === 'walk') {
        this.updateWalkControls(dt);
      } else if (this.sim.viewMode === 'periscope') {
        const turnSpeed = 52 / Math.sqrt(this.sim.player.periscopeZoom);
        if (this.isKeyHeld(kb, 'turnLeft')) this.sim.adjustPeriscope(-turnSpeed * dt);
        if (this.isKeyHeld(kb, 'turnRight')) this.sim.adjustPeriscope(turnSpeed * dt);
        if (this.isKeyHeld(kb, 'turnAuxLeft')) this.sim.adjustPeriscope(-turnSpeed * 0.45 * dt);
        if (this.isKeyHeld(kb, 'turnAuxRight')) this.sim.adjustPeriscope(turnSpeed * 0.45 * dt);
      }
    }

    const input: PilotInput = {
      turnLeft: this.isKeyHeld(kb, 'turnLeft'),
      turnRight: this.isKeyHeld(kb, 'turnRight'),
      turnAuxLeft: this.isKeyHeld(kb, 'turnAuxLeft'),
      turnAuxRight: this.isKeyHeld(kb, 'turnAuxRight'),
      ascend: this.isKeyHeld(kb, 'ascend'),
      dive: this.isKeyHeld(kb, 'dive'),
    };
    this.sim.step(dt, input);

    const is3DView =
      this.sim.phase === 'title' ||
      this.sim.viewMode === 'external' ||
      this.sim.viewMode === 'first_person' ||
      this.sim.viewMode === 'walk' ||
      this.sim.viewMode === 'periscope';

    if (!this.contextLost && is3DView) {
      if (this.sim.phase === 'playing' && (this.sim.viewMode === 'first_person' || this.sim.viewMode === 'walk')) {
        const sys = (k: string) => Boolean(this.sim.player.systems.find((s) => s.key === k)?.faulted);
        this.interior.update(dt, this.sim.simTime, {
          rpm: this.sim.player.engineRpm,
          silent: this.sim.player.silentRunning,
          alert: this.sim.countIncomingTorpedoes() > 0 || sys('flooding') || this.sim.player.hull < 40,
          powerFault: sys('power'),
          sonarFault: sys('sonar'),
          commsFault: sys('comms'),
          flooding: sys('flooding'),
          periscopeBearingDeg: this.sim.player.periscopeBearing,
        });
        this.updateCamera(dt);
        this.renderer.render(this.interior.scene, this.camera);
      } else {
        this.syncDynamicEntities();
        this.updateCamera(dt);
        this.updateParticlesAndEnvironment(dt);
        this.renderer.render(this.oceanScene, this.camera);
      }
    }

    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.1) {
      this.snapshotAccum = 0;
      this.onSnapshot(this.sim.getSnapshot());
    }

    if (this.isSoftwareGl && is3DView && !this.contextLost) {
      this.afterDraw(this.tick);
    } else if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(this.tick, 80);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.textures.dispose();
    if (this.envMap) this.envMap.dispose();
    this.renderer.dispose();
  }
}
