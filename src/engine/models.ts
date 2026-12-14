import * as THREE from 'three';
import { VesselClass } from '../types/game';
import { ProceduralTexturePack } from './textures';

export interface PlayerSubRig {
  group: THREE.Group;
  propeller: THREE.Group;
  bowPlaneL: THREE.Mesh;
  bowPlaneR: THREE.Mesh;
  sternRudder: THREE.Mesh;
  sternElevator: THREE.Mesh;
  periscopeMast: THREE.Group;
  radarMast: THREE.Group;
  snorkelMast: THREE.Group;
  headlightBeamL: THREE.Mesh;
  headlightBeamR: THREE.Mesh;
}

export interface VesselRig {
  group: THREE.Group;
  propeller?: THREE.Object3D;
  radarDish?: THREE.Object3D;
}

export interface WhaleRig {
  group: THREE.Group;
  tailGroup: THREE.Group;
}

/**
 * Builds the detailed hero modern attack submarine SS-901 ABYSS.
 * Local forward direction is -Z (matches heading 0 = north = -Z).
 */
export function buildPlayerSubmarine(tex: ProceduralTexturePack): PlayerSubRig {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x26313a,
    map: tex.subHullMap,
    bumpMap: tex.subHullBump,
    bumpScale: 0.08,
    roughness: 0.52,
    metalness: 0.58,
  });

  const lowerHullMat = new THREE.MeshStandardMaterial({
    color: 0x3b2626,
    bumpMap: tex.subHullBump,
    bumpScale: 0.05,
    roughness: 0.68,
    metalness: 0.28,
  });

  const sailMat = new THREE.MeshStandardMaterial({
    color: 0x1f2a33,
    map: tex.subHullMap,
    bumpMap: tex.subHullBump,
    bumpScale: 0.06,
    roughness: 0.44,
    metalness: 0.66,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xb9ccd6,
    roughness: 0.18,
    metalness: 0.94,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb48a4e,
    roughness: 0.24,
    metalness: 0.9,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x10171d,
    roughness: 0.36,
    metalness: 0.82,
  });

  const deckStripeMat = new THREE.MeshStandardMaterial({
    color: 0x5c717d,
    roughness: 0.78,
    metalness: 0.22,
  });

  // 1. Primary LatheGeometry teardrop pressure hull (length ~58m, beam ~7.6m)
  const pts: THREE.Vector2[] = [];
  const segments = 34;
  const halfLen = 29;
  const maxR = 3.85;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments; // 0 = bow (-Z), 1 = stern (+Z)
    const y = -halfLen + t * halfLen * 2;
    let r: number;
    if (t < 0.2) {
      // Smooth rounded elliptical sonar dome nose
      const u = t / 0.2;
      r = maxR * Math.pow(Math.sin(u * Math.PI * 0.5), 0.68);
    } else if (t < 0.66) {
      // Cylindrical mid-body section
      r = maxR;
    } else {
      // Streamlined hydrodynamic Albacore tapered tail cone
      const u = (t - 0.66) / 0.34;
      r = maxR * Math.max(0.11, 1 - Math.pow(u, 1.62) * 0.89);
    }
    pts.push(new THREE.Vector2(Math.max(0.02, r), y));
  }
  const hullGeo = new THREE.LatheGeometry(pts, 36);
  // Rotate so Lathe +Y maps to +Z (t=0 bow is at -Z)
  hullGeo.rotateX(Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  // Subtle keel anti-fouling underside strip
  const keelGeo = new THREE.BoxGeometry(2.8, 0.9, 28);
  const keel = new THREE.Mesh(keelGeo, lowerHullMat);
  keel.position.set(0, -3.55, -2.5);
  group.add(keel);

  // Flat dorsal casing walk deck spanning top of cylindrical body
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-2.15, -18);
  deckShape.lineTo(2.15, -18);
  deckShape.quadraticCurveTo(2.4, -4, 1.9, 14);
  deckShape.lineTo(0.85, 22);
  deckShape.lineTo(-0.85, 22);
  deckShape.lineTo(-1.9, 14);
  deckShape.quadraticCurveTo(-2.4, -4, -2.15, -18);
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.95,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.22,
    bevelSegments: 2,
  });
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, sailMat);
  deckMesh.position.set(0, 3.85, 0);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // Subtle walkway lines & dorsal safety hatch rings
  const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 32), deckStripeMat);
  stripL.position.set(-1.3, 4.12, 0.5);
  const stripR = stripL.clone();
  stripR.position.x = 1.3;
  group.add(stripL, stripR);

  for (const hz of [-15.2, 6.2, 14.5]) {
    const hatchRim = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.04, 0.3, 18), darkMetalMat);
    hatchRim.position.set(0, 4.18, hz);
    group.add(hatchRim);
    const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.14, 18), deckStripeMat);
    hatchLid.position.set(0, 4.34, hz);
    group.add(hatchLid);
  }

  // 12 Dorsal VLS (Vertical Launch System) missile tube hatch lids forward of sail
  for (let row = 0; row < 4; row++) {
    for (const side of [-0.72, 0.72]) {
      const vlsLid = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.12, 14), darkMetalMat);
      vlsLid.position.set(side, 4.14, -14.2 + row * 1.48);
      group.add(vlsLid);
    }
  }

  // 2. Sculpted hydrofoil sail (conning tower)
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, -6.2);
  sailShape.quadraticCurveTo(1.55, -5.0, 1.48, -1.6);
  sailShape.lineTo(1.3, 4.2);
  sailShape.quadraticCurveTo(0.8, 5.7, 0, 6.1);
  sailShape.quadraticCurveTo(-0.8, 5.7, -1.3, 4.2);
  sailShape.lineTo(-1.48, -1.6);
  sailShape.quadraticCurveTo(-1.55, -5.0, 0, -6.2);
  const sailGeo = new THREE.ExtrudeGeometry(sailShape, {
    depth: 5.8,
    bevelEnabled: true,
    bevelThickness: 0.28,
    bevelSize: 0.18,
    bevelSegments: 2,
  });
  sailGeo.rotateX(Math.PI / 2);
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0, 9.4, -5.6);
  sail.castShadow = true;
  sail.receiveShadow = true;
  group.add(sail);

  // Sail forward glass bridge shield & recess
  const bridgeVisor = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 0.58, 1.1),
    new THREE.MeshStandardMaterial({
      color: 0x0b2a34,
      emissive: 0x0a303a,
      emissiveIntensity: 0.7,
      roughness: 0.12,
      metalness: 0.85,
    }),
  );
  bridgeVisor.position.set(0, 8.2, -10.8);
  group.add(bridgeVisor);

  // Sail fillet collar (modern blended dorsal chin)
  const fillet = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 3.6), sailMat);
  fillet.position.set(0, 4.35, -11.5);
  fillet.rotation.x = 0.48;
  group.add(fillet);

  // Fairwater diving planes mounted on sail sides (animated)
  const planeGeo = new THREE.BoxGeometry(4.1, 0.28, 1.65);
  const bowPlaneL = new THREE.Mesh(planeGeo, darkMetalMat);
  bowPlaneL.position.set(-3.1, 7.1, -6.6);
  bowPlaneL.castShadow = true;
  const bowPlaneR = new THREE.Mesh(planeGeo, darkMetalMat);
  bowPlaneR.position.set(3.1, 7.1, -6.6);
  bowPlaneR.castShadow = true;
  group.add(bowPlaneL, bowPlaneR);

  // Navigation running lamps on sail shoulders (port crimson, starboard emerald)
  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  portLight.position.set(-1.55, 8.45, -8.5);
  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x10b981 }),
  );
  stbdLight.position.set(1.55, 8.45, -8.5);
  const sternLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xe2f3f5 }),
  );
  sternLamp.position.set(0, 9.65, -0.4);
  group.add(portLight, stbdLight, sternLamp);

  // 3. Telescoping masts atop the sail
  const periscopeMast = new THREE.Group();
  const periTube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 5.2, 12), chromeMat);
  periTube.position.y = 2.6;
  const periHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.68), darkMetalMat);
  periHead.position.set(0, 5.25, -0.14);
  const periLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.12, 12),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
  );
  periLens.position.set(0, 5.28, -0.49);
  periLens.rotation.y = Math.PI;
  periscopeMast.add(periTube, periHead, periLens);
  periscopeMast.position.set(0, 8.2, -7.8);
  group.add(periscopeMast);

  const radarMast = new THREE.Group();
  const radPole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 4.0, 10), darkMetalMat);
  radPole.position.y = 2.0;
  const radDome = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.48, 12), chromeMat);
  radDome.position.y = 4.15;
  radarMast.add(radPole, radDome);
  radarMast.position.set(-0.48, 7.6, -5.8);
  group.add(radarMast);

  const snorkelMast = new THREE.Group();
  const snkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 10), darkMetalMat);
  snkPole.position.y = 2.1;
  const snkCap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.54), sailMat);
  snkCap.position.y = 4.28;
  snorkelMast.add(snkPole, snkCap);
  snorkelMast.position.set(0.5, 7.2, -4.1);
  group.add(snorkelMast);

  // Communications antenna whip
  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 4.8, 6), chromeMat);
  whip.position.set(0.35, 11.7, -2.5);
  group.add(whip);

  // Bow sonar array chin & recessed bow torpedo tube shutters (3 port, 3 starboard)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 12), darkMetalMat);
      shutter.rotation.z = Math.PI / 2;
      shutter.position.set(side * 2.52, -0.65 + i * 0.78, -23.4 + i * 0.55);
      group.add(shutter);
    }
    // Lateral flank passive sonar array housing strip
    const flankArray = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 22), darkMetalMat);
    flankArray.position.set(side * 3.82, -0.5, -2.0);
    group.add(flankArray);
  }

  // Forward underwater work spotlights + soft additive light cones
  const beamGeo = new THREE.ConeGeometry(7.2, 34, 18, 1, true);
  beamGeo.translate(0, -17, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x99f6e4,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const headlightBeamL = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamL.position.set(-1.35, 0.65, -27.4);
  const headlightBeamR = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamR.position.set(1.35, 0.65, -27.4);
  group.add(headlightBeamL, headlightBeamR);

  for (const sx of [-1.35, 1.35]) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xccfbf1 }),
    );
    lamp.position.set(sx, 0.65, -27.4);
    group.add(lamp);
  }

  // 4. Cruciform stern stabilizers + towed-array pod + animated control flaps
  const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 8.6, 3.3), sailMat);
  vStab.position.set(0, 0, 24.4);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 3.1), sailMat);
  hStab.position.set(0, 0, 24.4);
  const towedPod = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 5.2, 10), darkMetalMat);
  towedPod.rotation.x = Math.PI / 2;
  towedPod.position.set(0, 4.35, 24.0);
  group.add(vStab, hStab, towedPod);

  const sternRudder = new THREE.Mesh(new THREE.BoxGeometry(0.26, 7.6, 1.35), darkMetalMat);
  sternRudder.position.set(0, 0, 26.55);
  const sternElevator = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.26, 1.25), darkMetalMat);
  sternElevator.position.set(0, 0, 26.55);
  group.add(sternRudder, sternElevator);

  // Pump-jet shroud ring
  const shroud = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.22, 10, 24),
    sailMat,
  );
  shroud.position.set(0, 0, 28.45);
  shroud.scale.set(1, 1, 2.3);
  group.add(shroud);

  // 7-blade skewed bronze-titanium propeller
  const propeller = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.0, 14), bronzeMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.6;
  propeller.add(hub);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.quadraticCurveTo(0.55, 0.55, 0.35, 1.62);
  bladeShape.quadraticCurveTo(0, 1.82, -0.28, 1.48);
  bladeShape.quadraticCurveTo(-0.35, 0.65, 0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.08, bevelEnabled: false });
  for (let i = 0; i < 7; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bronzeMat);
    blade.rotation.y = 0.52;
    blade.position.y = 0.25;
    pivot.add(blade);
    propeller.add(pivot);
  }
  propeller.position.set(0, 0, 28.55);
  group.add(propeller);

  return {
    group,
    propeller,
    bowPlaneL,
    bowPlaneR,
    sternRudder,
    sternElevator,
    periscopeMast,
    radarMast,
    snorkelMast,
    headlightBeamL,
    headlightBeamR,
  };
}

/**
 * Builds distinct multi-part PBR composite models for all 6 enemy vessel classes + ally escort.
 */
export function buildVesselModel(vesselClass: VesselClass, tex: ProceduralTexturePack): VesselRig {
  const group = new THREE.Group();

  if (vesselClass === 'enemy_sub') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x262d2b,
      map: tex.subHullMap,
      roughness: 0.56,
      metalness: 0.54,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x151a19, roughness: 0.4, metalness: 0.78 });
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = -25 + t * 50;
      const r =
        t < 0.22
          ? 3.45 * Math.pow(Math.sin((t / 0.22) * Math.PI * 0.5), 0.7)
          : t < 0.64
            ? 3.45
            : 3.45 * Math.max(0.14, 1 - Math.pow((t - 0.64) / 0.36, 1.5) * 0.86);
      pts.push(new THREE.Vector2(Math.max(0.02, r), y));
    }
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(geo, hullMat));

    const hump = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 22), hullMat);
    hump.position.set(0, 3.0, 2);
    group.add(hump);

    const sail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.2, 10.5), darkMat);
    sail.position.set(0, 5.6, -5.8);
    group.add(sail);

    const planes = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.28, 1.6), darkMat);
    planes.position.set(0, 1.0, -14.5);
    group.add(planes);

    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.6, 3.0), darkMat);
    vFin.position.set(0, 0.5, 21.5);
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.48, 5.4, 12), hullMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(0, 4.4, 21.0);
    const hFin = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.3, 2.8), darkMat);
    hFin.position.set(0, 0, 21.5);
    group.add(vFin, pod, hFin);

    const prop = new THREE.Group();
    const pMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.28, metalness: 0.86 });
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.7, 0.12), pMat);
      b.rotation.z = (i / 5) * Math.PI * 2;
      prop.add(b);
    }
    prop.position.set(0, 0, 25.3);
    group.add(prop);

    const redMark = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.38, 1.4), new THREE.MeshBasicMaterial({ color: 0xb91c1c }));
    redMark.position.set(0, 7.4, -8.5);
    group.add(redMark);

    return { group, propeller: prop };
  }

  const isAlly = vesselClass === 'ally_escort';
  const hullColor = isAlly
    ? 0x3b5870
    : vesselClass === 'cruiser'
      ? 0x4f5c66
      : vesselClass === 'destroyer'
        ? 0x5c6973
        : vesselClass === 'frigate'
          ? 0x67757f
          : vesselClass === 'supply'
            ? 0x4b555c
            : 0x3f464c;

  const hullMat = new THREE.MeshStandardMaterial({
    color: hullColor,
    map: tex.warshipHullMap,
    roughness: 0.62,
    metalness: 0.46,
  });
  const superMat = new THREE.MeshStandardMaterial({
    color: isAlly ? 0xcfd9e0 : 0x7b8994,
    roughness: 0.56,
    metalness: 0.35,
  });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x2c343a, roughness: 0.84, metalness: 0.18 });
  const redBottomMat = new THREE.MeshStandardMaterial({ color: 0x6b2824, roughness: 0.72, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2329, roughness: 0.4, metalness: 0.75 });

  const makeShipHull = (len: number, beam: number, draft: number, freeboard: number) => {
    const s = new THREE.Shape();
    const hl = len / 2;
    const hb = beam / 2;
    s.moveTo(0, -hl);
    s.quadraticCurveTo(hb * 0.92, -hl * 0.6, hb, -hl * 0.2);
    s.lineTo(hb, hl * 0.78);
    s.quadraticCurveTo(hb * 0.88, hl, hb * 0.56, hl);
    s.lineTo(-hb * 0.56, hl);
    s.quadraticCurveTo(-hb * 0.88, hl, -hb, hl * 0.78);
    s.lineTo(-hb, -hl * 0.2);
    s.quadraticCurveTo(-hb * 0.92, -hl * 0.6, 0, -hl);

    const upper = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: freeboard, bevelEnabled: false }),
      hullMat,
    );
    upper.rotation.x = Math.PI / 2;
    upper.position.y = freeboard;
    upper.castShadow = true;
    upper.receiveShadow = true;
    group.add(upper);

    const lower = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: draft, bevelEnabled: false }),
      redBottomMat,
    );
    lower.rotation.x = Math.PI / 2;
    lower.position.y = 0.1;
    lower.scale.set(0.95, 0.96, 1);
    group.add(lower);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.76, 0.25, len * 0.72), deckMat);
    deck.position.set(0, freeboard + 0.12, len * 0.06);
    group.add(deck);
  };

  let radarDish: THREE.Object3D | undefined;

  if (vesselClass === 'destroyer' || vesselClass === 'cruiser' || vesselClass === 'frigate') {
    const isCruiser = vesselClass === 'cruiser';
    const isFrigate = vesselClass === 'frigate';
    const len = isCruiser ? 116 : isFrigate ? 76 : 92;
    const beam = isCruiser ? 14.5 : isFrigate ? 10.4 : 12.2;
    const freeboard = isCruiser ? 6.2 : 5.1;
    makeShipHull(len, beam, isCruiser ? 6.4 : 5.0, freeboard);

    // Bridge citadel & sloped superstructure
    const bridgeW = beam * 0.64;
    const bridgeL = len * 0.28;
    const bridgeH = isCruiser ? 10.5 : isFrigate ? 7.6 : 8.8;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(bridgeW, bridgeH, bridgeL), superMat);
    bridge.position.set(0, freeboard + bridgeH / 2, -len * 0.08);
    bridge.castShadow = true;
    group.add(bridge);

    // Bridge dark window band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.24, 1.35, 4.2), darkMat);
    winBand.position.set(0, freeboard + bridgeH - 2.0, -len * 0.08 - bridgeL * 0.36);
    group.add(winBand);

    // Octagonal phased-array radar plates on destroyer/cruiser
    if (!isFrigate) {
      const panelMat = new THREE.MeshStandardMaterial({ color: 0x3b4852, roughness: 0.35, metalness: 0.72 });
      for (const sx of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 2.4), panelMat);
        panel.position.set(sx * (bridgeW / 2 + 0.12), freeboard + bridgeH - 4.2, -len * 0.14);
        group.add(panel);
      }
    }

    // Mast tower + rotating radar bar
    const mastH = isCruiser ? 15 : 11.5;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.9, mastH, 6), superMat);
    mast.position.set(0, freeboard + bridgeH + mastH / 2 - 1, -len * 0.11);
    group.add(mast);

    radarDish = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(isCruiser ? 7.2 : 5.4, 0.95, 0.75), darkMat);
    radarDish.add(bar);
    radarDish.position.set(0, freeboard + bridgeH + mastH - 0.6, -len * 0.11);
    group.add(radarDish);

    // Funnel stack(s)
    const stack1 = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.36, 6.2, 6.6), superMat);
    stack1.position.set(0, freeboard + 3.1, len * 0.1);
    stack1.rotation.x = 0.16;
    const cap1 = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.38, 1.1, 6.8), darkMat);
    cap1.position.set(0, freeboard + 6.1, len * 0.105);
    group.add(stack1, cap1);

    if (isCruiser) {
      const stack2 = stack1.clone();
      stack2.position.z = len * 0.24;
      const cap2 = cap1.clone();
      cap2.position.z = len * 0.245;
      const aftMast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.3, 9.5, 6), superMat);
      aftMast.position.set(0, freeboard + 10.2, len * 0.17);
      group.add(stack2, cap2, aftMast);
    }

    // Fore naval gun turret & barrel
    const turret = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 4.4), superMat);
    turret.position.set(0, freeboard + 1.1, -len * 0.34);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 7.6, 8), darkMat);
    barrel.rotation.x = Math.PI / 2 - 0.14;
    barrel.position.set(0, freeboard + 1.9, -len * 0.34 - 4.8);
    group.add(turret, barrel);

    // VLS missile pad block behind turret
    const vls = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.48, 0.7, isCruiser ? 11 : 7), darkMat);
    vls.position.set(0, freeboard + 0.35, -len * 0.25);
    group.add(vls);

    // Aft helicopter hangar & deck stripe
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.56, 4.8, len * 0.14), superMat);
    hangar.position.set(0, freeboard + 2.4, len * 0.26);
    group.add(hangar);
    const heliMark = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.1, 18),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide }),
    );
    heliMark.rotation.x = -Math.PI / 2;
    heliMark.position.set(0, freeboard + 0.3, len * 0.4);
    group.add(heliMark);
  } else if (vesselClass === 'supply') {
    makeShipHull(106, 15.6, 6.2, 5.8);
    const aftHouse = new THREE.Mesh(new THREE.BoxGeometry(11.6, 12.2, 18), superMat);
    aftHouse.position.set(0, 11.9, 34);
    const stack = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.2, 5.4), darkMat);
    stack.position.set(0, 20.6, 38);
    group.add(aftHouse, stack);
    // Replenishment UNREP gantry arches
    for (const gz of [-20, 4]) {
      const colL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 15, 1.4), superMat);
      colL.position.set(-5.8, 13.0, gz);
      const colR = colL.clone();
      colR.position.x = 5.8;
      const beamTop = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.4, 1.6), superMat);
      beamTop.position.set(0, 20.4, gz);
      group.add(colL, colR, beamTop);
    }
    // Cylindrical fuel storage tanks along midship
    for (const tz of [-30, -8, 16]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 9, 14), darkMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(0, 8.2, tz);
      group.add(tank);
    }
  } else {
    // Transport or friendly escort convoy vessel with containers
    makeShipHull(100, 15, 5.8, 5.5);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(11.8, 13.5, 14), superMat);
    bridge.position.set(0, 12.2, 34);
    const win = new THREE.Mesh(new THREE.BoxGeometry(12.1, 1.6, 3.0), darkMat);
    win.position.set(0, 17.2, 28.5);
    group.add(bridge, win);

    if (isAlly) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(15.2, 1.2, 62),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      stripe.position.set(0, 3.9, 0);
      group.add(stripe);
    }

    const palette = isAlly ? [0x2b6cb0, 0xe2e8f0, 0x2c7a7b, 0x4a5568] : [0x7c3f2c, 0x3f574b, 0x4a5568, 0x8a6d3b];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) {
        const layers = 1 + ((row + col) % 2);
        const cMat = new THREE.MeshStandardMaterial({
          color: palette[(row * 3 + col) % palette.length],
          roughness: 0.78,
          metalness: 0.26,
        });
        const stack = new THREE.Mesh(new THREE.BoxGeometry(3.5, layers * 2.8, 10.6), cMat);
        stack.position.set((col - 1) * 3.9, 5.6 + (layers * 2.8) / 2, -26 + row * 11.8);
        group.add(stack);
      }
    }
  }

  // Masthead nav beacon visible at night through periscope
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 8, 8),
    new THREE.MeshBasicMaterial({ color: isAlly ? 0x38bdf8 : 0xfde68a }),
  );
  beacon.position.set(0, 23, -4);
  group.add(beacon);

  return { group, radarDish };
}

export function buildShipwreckModel(tex: ProceduralTexturePack): THREE.Group {
  const group = new THREE.Group();
  const rustMat = new THREE.MeshStandardMaterial({
    color: 0x5c463a,
    map: tex.rustHullMap,
    roughness: 0.92,
    metalness: 0.28,
  });
  const darkRust = new THREE.MeshStandardMaterial({
    color: 0x2e2622,
    roughness: 0.95,
    metalness: 0.22,
  });

  // Pivot at bottom-center so hull rests grounded on the seabed
  const hullMain = new THREE.Mesh(new THREE.BoxGeometry(11, 7.2, 34), rustMat);
  hullMain.position.set(0, 3.0, -6);
  hullMain.rotation.z = 0.28;
  hullMain.rotation.x = 0.08;
  group.add(hullMain);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(7.2, 14, 4), rustMat);
  bow.rotation.x = -Math.PI / 2 + 0.08;
  bow.rotation.z = Math.PI / 4 + 0.28;
  bow.position.set(0, 3.6, -29);
  group.add(bow);

  const brokenStern = new THREE.Mesh(new THREE.BoxGeometry(10.2, 6.2, 18), darkRust);
  brokenStern.position.set(4.5, 2.2, 22);
  brokenStern.rotation.y = 0.34;
  brokenStern.rotation.z = -0.22;
  group.add(brokenStern);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.8, 9.5), darkRust);
  bridge.position.set(-1.5, 8.2, 0);
  bridge.rotation.z = 0.28;
  group.add(bridge);

  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 7.5, 10), rustMat);
  funnel.position.set(-2.6, 11.4, 5.2);
  funnel.rotation.z = 0.45;
  group.add(funnel);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 14, 6), darkRust);
  mast.position.set(1.2, 10.2, -16);
  mast.rotation.x = 0.42;
  mast.rotation.z = 0.36;
  group.add(mast);

  // Subtle exploratory glint marker lamp (bioluminescent/reflective salvage beacon)
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf }),
  );
  beacon.position.set(-1.5, 12.6, 0);
  group.add(beacon);

  return group;
}

export function buildWhaleModel(): WhaleRig {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x263b4d,
    roughness: 0.42,
    metalness: 0.14,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0x5c7587,
    roughness: 0.56,
    metalness: 0.08,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10), skinMat);
  body.scale.set(1.0, 0.85, 3.8);
  group.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 8), bellyMat);
  belly.scale.set(0.92, 0.55, 3.2);
  belly.position.set(0, -0.78, -0.4);
  group.add(belly);

  const finL = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.28, 1.9), skinMat);
  finL.position.set(-3.4, -0.6, -1.8);
  finL.rotation.y = 0.4;
  finL.rotation.z = -0.22;
  const finR = finL.clone();
  finR.position.x = 3.4;
  finR.rotation.y = -0.4;
  finR.rotation.z = 0.22;
  group.add(finL, finR);

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0, 7.6);
  const stalk = new THREE.Mesh(new THREE.ConeGeometry(1.5, 6.4, 10), skinMat);
  stalk.rotation.x = Math.PI / 2;
  stalk.position.z = 2.8;
  const fluke = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.25, 2.3), skinMat);
  fluke.position.z = 6.0;
  tailGroup.add(stalk, fluke);
  group.add(tailGroup);

  return { group, tailGroup };
}

export function buildTorpedoModel(accentHex: number): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x233038, roughness: 0.34, metalness: 0.82 });
  const bandMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.4,
  });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 6.4, 12), bodyMat);
  cyl.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), bandMat);
  nose.position.z = -3.2;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.9, 12), bandMat);
  band.rotation.x = Math.PI / 2;
  band.position.z = -2.1;
  const finsV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.9), bodyMat);
  finsV.position.z = 2.9;
  const finsH = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.9), bodyMat);
  finsH.position.z = 2.9;
  group.add(cyl, nose, band, finsV, finsH);
  return group;
}

export function buildMissileModel(isChaff: boolean): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: isChaff ? 0x9fb5c7 : 0xd0d7de,
    roughness: 0.3,
    metalness: 0.78,
  });
  const tipHex = isChaff ? 0x38bdf8 : 0xef4444;
  const tipMat = new THREE.MeshStandardMaterial({
    color: tipHex,
    emissive: tipHex,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 7.6, 10), bodyMat);
  body.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.8, 10), tipMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -4.7;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 1.1), bodyMat);
  wing.position.z = 0.2;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.8), tipMat);
  tail.position.z = 3.3;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.56, 3.8, 8),
    new THREE.MeshBasicMaterial({
      color: isChaff ? 0xbae6fd : 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    }),
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.z = 5.6;
  group.add(body, nose, wing, tail, flame);
  return group;
}
