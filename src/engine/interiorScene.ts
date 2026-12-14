import * as THREE from 'three';
import { InteriorInteractable, RoomId, SUBMARINE_ROOMS } from '../types/game';
import { ProceduralTexturePack } from './textures';

export interface InteriorRig {
  scene: THREE.Scene;
  interactables: InteriorInteractable[];
  update: (
    dt: number,
    time: number,
    state: {
      rpm: number;
      silent: boolean;
      alert: boolean;
      powerFault: boolean;
      sonarFault: boolean;
      commsFault: boolean;
      flooding: boolean;
      periscopeBearingDeg: number;
    },
  ) => void;
  clampWalkPosition: (x: number, z: number) => { x: number; z: number; room: RoomId };
}

interface AnimatedCrew {
  group: THREE.Group;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  phase: number;
}

const ROOM_HALF_W = 2.65;
const DOOR_HALF_W = 0.86;
const TOTAL_HALF_L = 28.8; // 8 rooms * 7.2m

function createRoomLabelTexture(title: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c1821';
  ctx.fillRect(0, 0, 256, 48);
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 44);
  ctx.fillStyle = '#d7f3ef';
  ctx.font = 'bold 21px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 25);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCrewFigure(shirtColor: number, seated: boolean, phase: number): AnimatedCrew {
  const group = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd6b094, roughness: 0.65, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.45, metalness: 0.35 });

  const hipY = seated ? 0.66 : 0.92;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), suitMat);
  torso.position.y = hipY + 0.28;
  group.add(torso);

  const head = new THREE.Group();
  head.position.y = hipY + 0.68;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), skinMat);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.09, 12), hairMat);
  cap.position.y = 0.06;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.12), bootMat);
  visor.position.set(0, 0.03, -0.13);
  head.add(skull, cap, visor);
  group.add(head);

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.12), suitMat);
  armL.position.set(-0.29, hipY + 0.34, seated ? -0.14 : -0.05);
  if (seated) armL.rotation.x = 0.9;
  const armR = armL.clone();
  armR.position.x = 0.29;
  group.add(armL, armR);

  for (const sx of [-0.12, 0.12]) {
    if (seated) {
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), suitMat);
      thigh.position.set(sx, 0.52, -0.18);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.14), bootMat);
      shin.position.set(sx, 0.24, -0.34);
      group.add(thigh, shin);
    } else {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.86, 0.16), suitMat);
      leg.position.set(sx, 0.43, 0);
      group.add(leg);
    }
  }

  return { group, head, armL, armR, phase };
}

export function buildInteriorScene(tex: ProceduralTexturePack, envMap: THREE.Texture | null): InteriorRig {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060c11);
  scene.fog = new THREE.Fog(0x060c11, 10, 32);
  if (envMap) scene.environment = envMap;

  const hemi = new THREE.HemisphereLight(0x88b4c4, 0x16222b, 0.95);
  scene.add(hemi);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x3b4852,
    map: tex.gratingFloorMap,
    roughness: 0.62,
    metalness: 0.72,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x3d4c56,
    map: tex.bulkheadWallMap,
    roughness: 0.58,
    metalness: 0.54,
  });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1c252c, roughness: 0.4, metalness: 0.8 });
  const consoleBody = new THREE.MeshStandardMaterial({ color: 0x25323b, roughness: 0.5, metalness: 0.64 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29b59, roughness: 0.25, metalness: 0.9 });
  const copperPipe = new THREE.MeshStandardMaterial({ color: 0x8f5b3c, roughness: 0.36, metalness: 0.84 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xc98a22, roughness: 0.62, metalness: 0.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e2a, roughness: 0.72, metalness: 0.08 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x2a4052, roughness: 0.92, metalness: 0.02 });
  const torpedoGreen = new THREE.MeshStandardMaterial({ color: 0x24473e, roughness: 0.36, metalness: 0.72 });

  const makeScreenMat = (map: THREE.CanvasTexture, tag: 'general' | 'sonar' | 'comms') => {
    const m = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: map,
      emissive: new THREE.Color(0x9beee2),
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.15,
    });
    m.userData.screenTag = tag;
    return m;
  };

  const screenMats: THREE.MeshStandardMaterial[] = [];
  const registerScreen = (map: THREE.CanvasTexture, tag: 'general' | 'sonar' | 'comms' = 'general') => {
    const m = makeScreenMat(map, tag);
    screenMats.push(m);
    return m;
  };

  const matSonar = registerScreen(tex.screenSonar, 'sonar');
  const matHelm = registerScreen(tex.screenHelm, 'general');
  const matWeapons = registerScreen(tex.screenWeapons, 'general');
  const matEngine = registerScreen(tex.screenEngine, 'general');
  const matComms = registerScreen(tex.screenComms, 'comms');
  const matMap = registerScreen(tex.screenMap, 'general');

  // Floodwater shallow translucent deck sheet (only visible when flooding fault active)
  const floodSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM_HALF_W * 2, TOTAL_HALF_L * 2),
    new THREE.MeshStandardMaterial({
      color: 0x0f3b4a,
      roughness: 0.12,
      metalness: 0.3,
      transparent: true,
      opacity: 0.62,
    }),
  );
  floodSheet.rotation.x = -Math.PI / 2;
  floodSheet.position.y = -0.15;
  scene.add(floodSheet);

  // Continuous steel grating floor & arched pressure hull shell spanning all 8 compartments
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_W * 2.1, TOTAL_HALF_L * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const shellGeo = new THREE.CylinderGeometry(3.25, 3.25, TOTAL_HALF_L * 2, 20, 1, true, -Math.PI * 0.68, Math.PI * 1.36);
  shellGeo.rotateX(Math.PI / 2);
  const shellWallMat = wallMat.clone();
  shellWallMat.side = THREE.BackSide;
  const shell = new THREE.Mesh(shellGeo, shellWallMat);
  shell.position.y = 0.72;
  scene.add(shell);

  // Forward and aft solid pressure caps
  for (const endZ of [-TOTAL_HALF_L, TOTAL_HALF_L]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20), darkSteel);
    cap.position.set(0, 1.35, endZ);
    if (endZ > 0) cap.rotation.y = Math.PI;
    scene.add(cap);
  }

  // Structural pressure ribs every 2.4m
  for (let z = -TOTAL_HALF_L + 1.2; z <= TOTAL_HALF_L - 1.2; z += 2.4) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.08, 8, 22, Math.PI * 1.2), darkSteel);
    rib.position.set(0, 0.85, z);
    rib.rotation.z = -Math.PI * 0.1;
    scene.add(rib);
  }

  // Overhead continuous conduits & pressurized copper/steel piping along ceiling flanks
  for (const side of [-1, 1]) {
    const pipeMain = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, TOTAL_HALF_L * 2, 8), copperPipe);
    pipeMain.rotation.x = Math.PI / 2;
    pipeMain.position.set(side * 1.35, 2.75, 0);
    const pipeSec = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, TOTAL_HALF_L * 2, 8), darkSteel);
    pipeSec.rotation.x = Math.PI / 2;
    pipeSec.position.set(side * 1.68, 2.55, 0);
    const cableTray = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, TOTAL_HALF_L * 2), darkSteel);
    cableTray.position.set(side * 0.82, 2.95, 0);
    scene.add(pipeMain, pipeSec, cableTray);
  }

  // Bulkhead partitions with open central watertight doorways + overhead room signage
  const lightFixtures: THREE.MeshStandardMaterial[] = [];
  const roomLights: THREE.PointLight[] = [];

  SUBMARINE_ROOMS.forEach((room, idx) => {
    // Overhead light fixture strip & point light per room
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0xd9f7f4,
      emissive: new THREE.Color(0x9beee2),
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    lightFixtures.push(stripMat);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 2.5), stripMat);
    strip.position.set(0, 3.06, room.zCenter);
    scene.add(strip);

    const pLight = new THREE.PointLight(0xaadce6, 4.8, 12.5, 1.5);
    pLight.position.set(0, 2.75, room.zCenter);
    scene.add(pLight);
    roomLights.push(pLight);

    // Room divider wall between rooms
    if (idx > 0) {
      const bz = room.zMin;
      const sideW = ROOM_HALF_W - DOOR_HALF_W + 0.6;
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(sideW, 3.5, 0.24), darkSteel);
      wallL.position.set(-DOOR_HALF_W - sideW / 2, 1.65, bz);
      const wallR = wallL.clone();
      wallR.position.x = DOOR_HALF_W + sideW / 2;
      const header = new THREE.Mesh(new THREE.BoxGeometry(DOOR_HALF_W * 2 + 0.4, 1.25, 0.24), darkSteel);
      header.position.set(0, 2.75, bz);
      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(DOOR_HALF_W * 2 + 0.24, 0.1, 0.3), hazardMat);
      frameTop.position.set(0, 2.13, bz);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(DOOR_HALF_W * 2 + 0.24, 0.08, 0.28), hazardMat);
      sill.position.set(0, 0.04, bz);
      scene.add(wallL, wallR, header, frameTop, sill);

      // Signage on both sides indicating the compartment ahead
      const nextSign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 0.27),
        new THREE.MeshBasicMaterial({ map: createRoomLabelTexture(room.name) }),
      );
      nextSign.position.set(0, 2.38, bz - 0.14);
      nextSign.rotation.y = Math.PI;
      scene.add(nextSign);

      const prevRoom = SUBMARINE_ROOMS[idx - 1];
      const prevSign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 0.27),
        new THREE.MeshBasicMaterial({ map: createRoomLabelTexture(prevRoom.name) }),
      );
      prevSign.position.set(0, 2.38, bz + 0.14);
      scene.add(prevSign);
    }
  });

  // Helper to place angled dual-screen console desk
  const addConsole = (
    x: number,
    z: number,
    rotY: number,
    width: number,
    screenMat: THREE.MeshStandardMaterial,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.88, 0.68), consoleBody);
    base.position.y = 0.44;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(width, 0.82, 0.42), consoleBody);
    upper.position.set(0, 1.26, -0.13);
    const monitor = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, 0.64), screenMat);
    monitor.position.set(0, 1.28, 0.09);
    const deskPad = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.05, 0.34), darkSteel);
    deskPad.position.set(0, 0.9, 0.14);
    g.add(base, upper, monitor, deskPad);
    scene.add(g);
  };

  const addChair = (x: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 0.48, 10), darkSteel);
    pole.position.y = 0.24;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.46), fabricMat);
    seat.position.y = 0.49;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.08), fabricMat);
    back.position.set(0, 0.78, 0.2);
    g.add(pole, seat, back);
    scene.add(g);
  };

  const crewList: AnimatedCrew[] = [];
  const placeCrew = (
    x: number,
    z: number,
    rotY: number,
    color: number,
    seated: boolean,
    phase: number,
  ) => {
    const c = buildCrewFigure(color, seated, phase);
    c.group.position.set(x, 0, z);
    c.group.rotation.y = rotY;
    scene.add(c.group);
    crewList.push(c);
  };

  // --- ROOM 1: 艦長室 (z = -25.2) ---
  {
    const zc = -25.2;
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 1.85), woodMat);
    desk.position.set(-1.75, 0.39, zc);
    const chartTop = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.25), matMap);
    chartTop.rotation.x = -Math.PI / 2;
    chartTop.position.set(-1.75, 0.79, zc);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.28, 10), brassMat);
    lamp.position.set(-2.05, 0.92, zc - 0.65);
    scene.add(desk, chartTop, lamp);

    const bunkFrame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.58, 2.3), darkSteel);
    bunkFrame.position.set(1.85, 0.29, zc - 0.4);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 2.2), fabricMat);
    mattress.position.set(1.85, 0.66, zc - 0.4);
    const locker = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.0, 0.95), consoleBody);
    locker.position.set(1.95, 1.0, zc + 1.55);
    scene.add(bunkFrame, mattress, locker);
  }

  // --- ROOM 2: 通信室 (z = -18.0) ---
  {
    const zc = -18.0;
    addConsole(-1.9, zc - 1.2, Math.PI / 2, 1.8, matComms);
    addConsole(-1.9, zc + 1.1, Math.PI / 2, 1.8, matComms);
    addChair(-1.12, zc - 1.1, Math.PI / 2);
    placeCrew(-1.12, zc - 1.1, Math.PI / 2, 0x203547, true, 0.6); // 通信員
    for (let i = 0; i < 3; i++) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.15, 1.15), darkSteel);
      rack.position.set(2.0, 1.08, zc - 1.5 + i * 1.45);
      const ledBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.12, 0.75),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xf59e0b : 0x2dd4bf }),
      );
      ledBar.position.set(1.62, 1.52, zc - 1.5 + i * 1.45);
      scene.add(rack, ledBar);
    }
  }

  // --- ROOM 3: ソナー室 (z = -10.8) ---
  {
    const zc = -10.8;
    addConsole(-1.9, zc - 1.65, Math.PI / 2, 1.55, matSonar);
    addConsole(-1.9, zc, Math.PI / 2, 1.55, matSonar);
    addConsole(-1.9, zc + 1.65, Math.PI / 2, 1.55, matSonar);
    addConsole(1.9, zc, -Math.PI / 2, 2.4, matSonar);
    addChair(-1.1, zc, Math.PI / 2);
    placeCrew(-1.1, zc, Math.PI / 2, 0x1b3b3a, true, 1.4); // ソナー員
  }

  // --- ROOM 4: 操縦室 / 中央指揮所 (z = -3.6) ---
  const periscopeColumn = new THREE.Group();
  {
    const zc = -3.6;
    // Forward dual diving helm consoles angled near front flanks
    addConsole(-1.68, zc - 1.8, 0.25, 1.55, matHelm);
    addConsole(1.68, zc - 1.8, -0.25, 1.55, matHelm);
    addChair(-1.45, zc - 0.9, 0.25);
    placeCrew(-1.45, zc - 0.9, 0.25, 0x1f3447, true, 2.2); // 航海士

    // Dual flight-yoke diving columns
    for (const sx of [-1.42, 1.42]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 8), darkSteel);
      stalk.position.set(sx, 0.48, zc - 1.38);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 16), brassMat);
      wheel.position.set(sx, 0.94, zc - 1.32);
      scene.add(stalk, wheel);
    }

    // Center tactical glowing plotting table
    const tableBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.9, 1.55), consoleBody);
    tableBase.position.set(0, 0.45, zc + 1.15);
    const tableGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 1.42), matMap);
    tableGlass.rotation.x = -Math.PI / 2;
    tableGlass.position.set(0, 0.91, zc + 1.15);
    scene.add(tableBase, tableGlass);

    // Rotating central brass & chrome optical periscope shaft
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.16, 18), darkSteel);
    pedestal.position.set(0, 0.08, zc - 0.55);
    scene.add(pedestal);

    periscopeColumn.position.set(0, 0, zc - 0.55);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.1, 16), brassMat);
    tube.position.y = 1.55;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.36), darkSteel);
    housing.position.y = 1.58;
    const handleL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8), brassMat);
    handleL.rotation.z = Math.PI / 2;
    handleL.position.set(-0.34, 1.48, 0.12);
    const handleR = handleL.clone();
    handleR.position.x = 0.34;
    const eyepiece = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.18), darkSteel);
    eyepiece.position.set(0, 1.62, 0.24);
    periscopeColumn.add(tube, housing, handleL, handleR, eyepiece);
    scene.add(periscopeColumn);

    // Standing Executive Officer (副長) monitoring the central tactical table
    placeCrew(0.95, zc + 1.1, Math.PI / 2, 0x263a4f, false, 0.1);
  }

  // --- ROOM 5: 武器管制室 (z = +3.6) ---
  {
    const zc = 3.6;
    addConsole(-1.9, zc - 1.1, Math.PI / 2, 2.0, matWeapons);
    addConsole(-1.9, zc + 1.2, Math.PI / 2, 2.0, matWeapons);
    addConsole(1.9, zc, -Math.PI / 2, 2.4, matWeapons);
    addChair(-1.1, zc - 0.9, Math.PI / 2);
    placeCrew(-1.1, zc - 0.9, Math.PI / 2, 0x3b2626, true, 3.1); // 武器管制員
  }

  // --- ROOM 6: 魚雷室 (z = +10.8) ---
  {
    const zc = 10.8;
    // Recessed circular breech doors & racked spare full-scale torpedoes on both flanks
    for (const side of [-1, 1]) {
      for (const ty of [0.82, 1.56]) {
        const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4.8, 14), torpedoGreen);
        spare.rotation.x = Math.PI / 2;
        spare.position.set(side * 1.85, ty, zc);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), hazardMat);
        nose.position.set(side * 1.85, ty, zc - 2.4);
        const breech = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 16), brassMat);
        breech.rotation.x = Math.PI / 2;
        breech.position.set(side * 1.85, ty, zc - 3.35);
        scene.add(spare, nose, breech);
      }
      const rackA = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.85, 0.16), darkSteel);
      rackA.position.set(side * 1.85, 0.92, zc - 1.3);
      const rackB = rackA.clone();
      rackB.position.z = zc + 1.3;
      scene.add(rackA, rackB);
    }
    const hoist = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 6.4), hazardMat);
    hoist.position.set(0, 2.86, zc);
    scene.add(hoist);
    placeCrew(1.05, zc + 0.5, -Math.PI / 2, 0x3f3c26, false, 4.0); // 整備員
  }

  // --- ROOM 7: 機関室 (z = +18.0) ---
  const driveShaft = new THREE.Group();
  {
    const zc = 18.0;
    for (const side of [-1, 1]) {
      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.92, 4.6, 16), consoleBody);
      turbine.rotation.x = Math.PI / 2;
      turbine.position.set(side * 1.88, 1.15, zc);
      scene.add(turbine);
      for (const rz of [-1.4, 0, 1.4]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.08, 8, 18), copperPipe);
        ring.position.set(side * 1.88, 1.15, zc + rz);
        scene.add(ring);
      }
    }
    addConsole(-1.82, zc - 2.55, Math.PI / 2, 1.25, matEngine);

    // Spinning brass-flanged propulsion shaft visible through central low rail channel
    driveShaft.position.set(0, 0.24, zc);
    const coreRod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 6.2, 12), brassMat);
    coreRod.rotation.x = Math.PI / 2;
    driveShaft.add(coreRod);
    for (let i = -2; i <= 2; i++) {
      const boltFin = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.16), darkSteel);
      boltFin.position.z = i * 1.2;
      driveShaft.add(boltFin);
    }
    scene.add(driveShaft);

    // Reactor indicator amber band
    const coreGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.65, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    coreGlow.position.set(0.98, 1.3, zc);
    scene.add(coreGlow);

    placeCrew(-0.98, zc - 1.2, Math.PI / 2, 0x3b3524, false, 4.9); // 機関員
  }

  // --- ROOM 8: 乗組員居住区 (z = +25.2) ---
  {
    const zc = 25.2;
    for (const tier of [0.38, 1.16, 1.94]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 2.15), darkSteel);
      frame.position.set(-1.95, tier, zc - 0.8);
      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 2.02), fabricMat);
      bed.position.set(-1.95, tier + 0.11, zc - 0.8);
      const frame2 = frame.clone();
      frame2.position.z = zc + 1.5;
      const bed2 = bed.clone();
      bed2.position.z = zc + 1.5;
      scene.add(frame, bed, frame2, bed2);
    }
    const messTable = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 2.4), woodMat);
    messTable.position.set(1.72, 0.39, zc);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 2.3), consoleBody);
    bench.position.set(0.95, 0.22, zc);
    scene.add(messTable, bench);
  }

  // Interactive crew station triggers (pressed with E key during walk mode)
  const interactables: InteriorInteractable[] = [
    { id: 'int-captain-report', room: 'captain', label: '艦長卓', hint: '全区画の状況報告を要請', x: -1.1, y: 1.0, z: -25.2, action: 'report' },
    { id: 'int-comms-silent', room: 'comms', label: '通信封止盤', hint: '静粛航行モードを切替', x: -1.1, y: 1.2, z: -17.2, action: 'silent' },
    { id: 'int-sonar-console', room: 'sonar', label: 'ソナー監視盤', hint: 'ソナー画面を開く', x: -1.1, y: 1.2, z: -10.8, action: 'sonar' },
    { id: 'int-helm-peri', room: 'helm', label: '光学潜望鏡', hint: '潜望鏡視点へ切替', x: 0, y: 1.5, z: -4.15, action: 'periscope' },
    { id: 'int-helm-chart', room: 'helm', label: '作戦海図盤', hint: '作戦状況画面を開く', x: 0, y: 1.0, z: -2.45, action: 'tactical' },
    { id: 'int-weapons-fc', room: 'weapons', label: '射撃管制盤', hint: '魚雷管制画面を開く', x: -1.1, y: 1.2, z: 3.6, action: 'torpedo' },
    { id: 'int-torpedo-repair', room: 'torpedo_bay', label: '魚雷室応急盤', hint: '損傷系統の高速修理を開始', x: 0, y: 1.2, z: 10.8, action: 'repair' },
    { id: 'int-engine-repair', room: 'engine', label: '主機制御盤', hint: '機関・電力の高速修理を開始', x: -0.9, y: 1.2, z: 16.5, action: 'repair' },
  ];

  const targetLightColor = new THREE.Color();
  const targetStripColor = new THREE.Color();

  const update: InteriorRig['update'] = (dt, time, st) => {
    // Rotate engine room shaft at live RPM speed
    driveShaft.rotation.z += dt * (0.4 + Math.abs(st.rpm) * 14.0);
    // Rotate central periscope column matching live bearing
    periscopeColumn.rotation.y = -(st.periscopeBearingDeg * Math.PI) / 180;

    // Subtle organic crew work animation
    for (const c of crewList) {
      c.head.rotation.y = Math.sin(time * 0.85 + c.phase) * 0.16;
      c.head.rotation.x = Math.sin(time * 0.6 + c.phase * 1.4) * 0.05;
      c.armL.rotation.z = Math.sin(time * 2.1 + c.phase) * 0.04;
      c.armR.rotation.z = -Math.sin(time * 2.4 + c.phase + 0.5) * 0.04;
    }

    // Floodwater rises visibly over deck grating if flooding is active
    const targetFloodY = st.flooding ? 0.11 + Math.sin(time * 2.2) * 0.012 : -0.22;
    floodSheet.position.y = THREE.MathUtils.damp(floodSheet.position.y, targetFloodY, 2.5, dt);
    floodSheet.visible = floodSheet.position.y > -0.18;

    // Lighting responds cleanly to Red Alert, Silent Running, and Power Fault
    if (st.alert) {
      targetLightColor.setHex(0xd93838);
      targetStripColor.setHex(0xff5252);
    } else if (st.silent) {
      targetLightColor.setHex(0x882c3a);
      targetStripColor.setHex(0xbe3a4c);
    } else {
      targetLightColor.setHex(0x9bd3df);
      targetStripColor.setHex(0xccf4f0);
    }

    const powerDip = st.powerFault ? 0.42 + Math.abs(Math.sin(time * 9.5)) * 0.22 : 1.0;
    const baseIntensity = st.alert ? 4.2 : st.silent ? 2.4 : 4.9;
    hemi.color.lerp(targetLightColor, 1 - Math.exp(-4 * dt));
    hemi.intensity = THREE.MathUtils.damp(hemi.intensity, (st.silent ? 0.42 : 0.92) * powerDip, 4, dt);

    for (let i = 0; i < roomLights.length; i++) {
      roomLights[i].color.lerp(targetLightColor, 1 - Math.exp(-4 * dt));
      roomLights[i].intensity = baseIntensity * powerDip;
      lightFixtures[i].emissive.lerp(targetStripColor, 1 - Math.exp(-4 * dt));
      lightFixtures[i].emissiveIntensity = (st.silent ? 0.65 : 1.45) * powerDip;
    }

    // Monitor flicker/dimming when matching ship subsystem is faulted
    for (const sm of screenMats) {
      const tag = sm.userData.screenTag as 'general' | 'sonar' | 'comms';
      const damaged =
        st.powerFault || (tag === 'sonar' && st.sonarFault) || (tag === 'comms' && st.commsFault);
      if (damaged) {
        const flick = Math.sin(time * 24 + (tag === 'sonar' ? 1 : 3)) > -0.2 ? 0.32 : 0.08;
        sm.emissiveIntensity = flick;
        sm.emissive.setHex(0xf87171);
      } else {
        sm.emissiveIntensity = st.silent ? 0.62 : 1.05;
        sm.emissive.setHex(st.silent ? 0x5eead4 : 0x9beee2);
      }
    }
  };

  const clampWalkPosition: InteriorRig['clampWalkPosition'] = (rawX, rawZ) => {
    const z = Math.max(-TOTAL_HALF_L + 1.0, Math.min(TOTAL_HALF_L - 1.0, rawZ));
    // Restrict X when squeezing through watertight bulkhead doorway bands
    let maxW = 1.02;
    for (let i = 1; i < SUBMARINE_ROOMS.length; i++) {
      const bz = SUBMARINE_ROOMS[i].zMin;
      if (Math.abs(z - bz) < 0.44) {
        maxW = DOOR_HALF_W - 0.24;
        break;
      }
    }
    const x = Math.max(-maxW, Math.min(maxW, rawX));
    let room: RoomId = 'helm';
    for (const r of SUBMARINE_ROOMS) {
      if (z >= r.zMin && z <= r.zMax) {
        room = r.id;
        break;
      }
    }
    return { x, z, room };
  };

  return { scene, interactables, update, clampWalkPosition };
}
