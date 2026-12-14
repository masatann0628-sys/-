import * as THREE from 'three';

export interface ProceduralTexturePack {
  subHullMap: THREE.CanvasTexture;
  subHullBump: THREE.CanvasTexture;
  warshipHullMap: THREE.CanvasTexture;
  rustHullMap: THREE.CanvasTexture;
  seabedMap: THREE.CanvasTexture;
  gratingFloorMap: THREE.CanvasTexture;
  bulkheadWallMap: THREE.CanvasTexture;
  particleSoftMap: THREE.CanvasTexture;
  chaffGlintMap: THREE.CanvasTexture;
  screenSonar: THREE.CanvasTexture;
  screenHelm: THREE.CanvasTexture;
  screenWeapons: THREE.CanvasTexture;
  screenEngine: THREE.CanvasTexture;
  screenComms: THREE.CanvasTexture;
  screenMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAniso: number): ProceduralTexturePack {
  const created: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // 1. Submarine anechoic rubber acoustic tile albedo + bump
  const [hullC, hullCtx] = makeCanvas(512, 512);
  const [bumpC, bumpCtx] = makeCanvas(512, 512);
  hullCtx.fillStyle = '#1b232a';
  hullCtx.fillRect(0, 0, 512, 512);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, 512, 512);

  const cols = 16;
  const rows = 32;
  const tw = 512 / cols;
  const th = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jitter = ((r * 37 + c * 91) % 15) - 7;
      const base = 31 + jitter;
      hullCtx.fillStyle = `rgb(${base - 4}, ${base + 2}, ${base + 8})`;
      hullCtx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
      const bVal = 132 + jitter * 4;
      bumpCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bumpCtx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
    }
  }
  // Major welded rib rings & flood vent slits
  for (let y = 0; y < 512; y += 64) {
    hullCtx.fillStyle = 'rgba(10, 14, 18, 0.72)';
    hullCtx.fillRect(0, y, 512, 3);
    hullCtx.fillStyle = 'rgba(72, 92, 108, 0.24)';
    hullCtx.fillRect(0, y + 3, 512, 1);
    bumpCtx.fillStyle = '#303030';
    bumpCtx.fillRect(0, y, 512, 3);
  }
  // Subtle hull salt streak weathering
  for (let i = 0; i < 90; i++) {
    const x = (i * 59) % 512;
    const y = (i * 113) % 512;
    hullCtx.fillStyle = i % 3 === 0 ? 'rgba(95, 118, 128, 0.08)' : 'rgba(12, 18, 22, 0.14)';
    hullCtx.fillRect(x, y, 3, 28 + (i % 36));
  }
  // Subtle draft markings / vent ports
  hullCtx.fillStyle = 'rgba(205, 220, 224, 0.25)';
  hullCtx.fillRect(24, 240, 42, 4);
  hullCtx.fillRect(280, 240, 42, 4);

  const subHullMap = reg(finalizeTexture(hullC, true, maxAniso, 3, 2));
  const subHullBump = reg(finalizeTexture(bumpC, false, maxAniso, 3, 2));

  // 2. Naval warship painted steel paneling
  const [shipC, shipCtx] = makeCanvas(256, 256);
  shipCtx.fillStyle = '#5e6b75';
  shipCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 64) {
      const v = 90 + ((x * 13 + y * 29) % 14);
      shipCtx.fillStyle = `rgb(${v - 4}, ${v + 4}, ${v + 12})`;
      shipCtx.fillRect(x + 1, y + 1, 62, 30);
    }
    shipCtx.fillStyle = 'rgba(30,38,44,0.38)';
    shipCtx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 45; i++) {
    shipCtx.fillStyle = 'rgba(116, 82, 58, 0.14)';
    shipCtx.fillRect((i * 43) % 256, (i * 17) % 180, 3, 24);
  }
  const warshipHullMap = reg(finalizeTexture(shipC, true, maxAniso, 3, 1));

  // 3. Rusted shipwreck hull texture
  const [rustC, rustCtx] = makeCanvas(256, 256);
  rustCtx.fillStyle = '#473429';
  rustCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const x = (i * 67) % 256;
    const y = (i * 101) % 256;
    const w = 10 + (i % 34);
    const h = 8 + (i % 26);
    rustCtx.fillStyle =
      i % 3 === 0 ? 'rgba(112, 62, 36, 0.38)' : i % 3 === 1 ? 'rgba(42, 62, 54, 0.34)' : 'rgba(34, 28, 26, 0.4)';
    rustCtx.fillRect(x, y, w, h);
  }
  const rustHullMap = reg(finalizeTexture(rustC, true, maxAniso, 2, 2));

  // 4. Seabed mottled sand/basalt texture
  const [bedC, bedCtx] = makeCanvas(512, 512);
  bedCtx.fillStyle = '#6c7576';
  bedCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 6) {
    const wave = Math.sin(y * 0.12) * 14;
    bedCtx.fillStyle = `rgba(${104 + wave}, ${112 + wave}, ${110 + wave}, 0.42)`;
    bedCtx.fillRect(0, y, 512, 4);
  }
  for (let i = 0; i < 900; i++) {
    const x = (i * 197) % 512;
    const y = (i * 353) % 512;
    const r = 1 + (i % 6);
    const shade = 70 + (i % 68);
    bedCtx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 2}, 0.28)`;
    bedCtx.beginPath();
    bedCtx.arc(x, y, r, 0, Math.PI * 2);
    bedCtx.fill();
  }
  const seabedMap = reg(finalizeTexture(bedC, true, maxAniso, 36, 36));

  // 5. Interior diamond steel deck grating
  const [floorC, floorCtx] = makeCanvas(256, 256);
  floorCtx.fillStyle = '#1f2830';
  floorCtx.fillRect(0, 0, 256, 256);
  floorCtx.strokeStyle = '#33424d';
  floorCtx.lineWidth = 2;
  for (let i = -256; i < 512; i += 16) {
    floorCtx.beginPath();
    floorCtx.moveTo(i, 0);
    floorCtx.lineTo(i + 256, 256);
    floorCtx.moveTo(i + 256, 0);
    floorCtx.lineTo(i, 256);
    floorCtx.stroke();
  }
  floorCtx.strokeStyle = '#0f161b';
  floorCtx.lineWidth = 5;
  floorCtx.strokeRect(2, 2, 252, 252);
  const gratingFloorMap = reg(finalizeTexture(floorC, true, maxAniso, 3, 18));

  // 6. Interior bulkhead ribbed steel panel
  const [wallC, wallCtx] = makeCanvas(256, 256);
  wallCtx.fillStyle = '#2d3942';
  wallCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 64) {
    wallCtx.fillStyle = '#232e36';
    wallCtx.fillRect(x, 0, 6, 256);
    wallCtx.fillStyle = '#3a4954';
    wallCtx.fillRect(x + 6, 0, 3, 256);
    for (let y = 16; y < 256; y += 40) {
      wallCtx.fillStyle = '#50616e';
      wallCtx.fillRect(x + 12, y, 3, 3);
      wallCtx.fillRect(x + 54, y, 3, 3);
    }
  }
  wallCtx.fillStyle = '#1b242b';
  wallCtx.fillRect(0, 118, 256, 8);
  const bulkheadWallMap = reg(finalizeTexture(wallC, true, maxAniso, 8, 1));

  // 7. Soft radial particle sprite
  const [ptC, ptCtx] = makeCanvas(64, 64);
  const grad = ptCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ptCtx.fillStyle = grad;
  ptCtx.fillRect(0, 0, 64, 64);
  const particleSoftMap = reg(finalizeTexture(ptC, true, 1, 1, 1));
  particleSoftMap.wrapS = THREE.ClampToEdgeWrapping;
  particleSoftMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Metallic chaff glint diamond sprite
  const [cfC, cfCtx] = makeCanvas(64, 64);
  cfCtx.clearRect(0, 0, 64, 64);
  cfCtx.fillStyle = 'rgba(240, 250, 255, 0.96)';
  cfCtx.beginPath();
  cfCtx.moveTo(32, 6);
  cfCtx.lineTo(44, 32);
  cfCtx.lineTo(32, 58);
  cfCtx.lineTo(20, 32);
  cfCtx.closePath();
  cfCtx.fill();
  const chaffGlintMap = reg(finalizeTexture(cfC, true, 1, 1, 1));
  chaffGlintMap.wrapS = THREE.ClampToEdgeWrapping;
  chaffGlintMap.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Console CRT monitor graphics for interior authenticity
  const makeScreen = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    const [sc, sctx] = makeCanvas(256, 160);
    sctx.fillStyle = '#041417';
    sctx.fillRect(0, 0, 256, 160);
    draw(sctx);
    // Faint scanlines
    sctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < 160; y += 4) sctx.fillRect(0, y, 256, 1);
    sctx.strokeStyle = '#1e5f5c';
    sctx.lineWidth = 3;
    sctx.strokeRect(2, 2, 252, 156);
    const t = finalizeTexture(sc, true, maxAniso, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return reg(t);
  };

  const screenSonar = makeScreen((ctx) => {
    ctx.strokeStyle = '#18b89a';
    ctx.lineWidth = 1.5;
    for (const r of [20, 40, 60]) {
      ctx.beginPath();
      ctx.arc(88, 80, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(88, 16);
    ctx.lineTo(88, 144);
    ctx.moveTo(24, 80);
    ctx.lineTo(152, 80);
    ctx.stroke();
    ctx.fillStyle = 'rgba(45, 212, 191, 0.28)';
    ctx.beginPath();
    ctx.moveTo(88, 80);
    ctx.arc(88, 80, 60, -0.7, -0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5eead4';
    ctx.fillRect(112, 54, 5, 5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(62, 102, 5, 5);
    for (let y = 20; y < 140; y += 8) {
      ctx.fillStyle = `rgba(45,212,191,${0.18 + ((y * 7) % 5) * 0.12})`;
      ctx.fillRect(166, y, 70, 5);
    }
  });

  const screenHelm = makeScreen((ctx) => {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, 22, 100, 116);
    ctx.beginPath();
    ctx.moveTo(18, 80);
    ctx.lineTo(118, 80);
    ctx.moveTo(68, 22);
    ctx.lineTo(68, 138);
    ctx.stroke();
    ctx.strokeStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(185, 80, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('DEPTH', 156, 72);
    ctx.fillText('042M', 162, 96);
  });

  const screenWeapons = makeScreen((ctx) => {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = '#f59e0b';
      ctx.strokeRect(18, 20 + i * 32, 108, 22);
      ctx.fillStyle = i < 2 ? '#2dd4bf' : '#f59e0b';
      ctx.fillRect(22, 24 + i * 32, 86, 14);
    }
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(190, 80, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(148, 80);
    ctx.lineTo(232, 80);
    ctx.moveTo(190, 38);
    ctx.lineTo(190, 122);
    ctx.stroke();
  });

  const screenEngine = makeScreen((ctx) => {
    const heights = [62, 84, 76, 92, 58, 80];
    heights.forEach((h, i) => {
      ctx.fillStyle = i === 3 ? '#f59e0b' : '#2dd4bf';
      ctx.fillRect(22 + i * 24, 134 - h, 16, h);
    });
    ctx.strokeStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(204, 78, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.fillText('CORE', 188, 82);
  });

  const screenComms = makeScreen((ctx) => {
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 14; x < 242; x += 4) {
      const y = 54 + Math.sin(x * 0.14) * 20 * Math.cos(x * 0.03);
      if (x === 14) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#2dd4bf';
    ctx.beginPath();
    for (let x = 14; x < 242; x += 4) {
      const y = 112 + Math.sin(x * 0.27) * 14;
      if (x === 14) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  const screenMap = makeScreen((ctx) => {
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)';
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 160);
      ctx.stroke();
    }
    for (let y = 0; y < 160; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(90, 74, 54, 34, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(178, 102, 42, 26, -0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(40, 130);
    ctx.lineTo(120, 72);
    ctx.lineTo(212, 40);
    ctx.stroke();
  });

  return {
    subHullMap,
    subHullBump,
    warshipHullMap,
    rustHullMap,
    seabedMap,
    gratingFloorMap,
    bulkheadWallMap,
    particleSoftMap,
    chaffGlintMap,
    screenSonar,
    screenHelm,
    screenWeapons,
    screenEngine,
    screenComms,
    screenMap,
    dispose: () => {
      for (const t of created) t.dispose();
    },
  };
}
