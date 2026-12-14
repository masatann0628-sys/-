import { MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Navigation, ZoomIn, ZoomOut } from 'lucide-react';
import { AbyssSimulation } from '../engine/simulation';
import { ISLAND_FEATURES, SEAMOUNT_FEATURES, seabedHeightAt, WORLD_HALF_SIZE } from '../engine/terrain';
import { UISnapshot, WEATHER_LABELS } from '../types/game';

interface TacticalMapProps {
  sim: AbyssSimulation;
  snap: UISnapshot;
  dockCollapsed: boolean;
  onSetAutopilotPoint: (x: number, z: number) => void;
  onClearAutopilot: () => void;
  onSelectContact: (id: string | null) => void;
}

export function TacticalMap({
  sim,
  snap,
  dockCollapsed,
  onSetAutopilotPoint,
  onClearAutopilot,
  onSelectContact,
}: TacticalMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1.0);
  const [clickMode, setClickMode] = useState<'course' | 'select'>('course');

  // Pre-compute bathymetric depth chart once onto an offscreen canvas for crisp smooth performance
  const bathyCanvas = useMemo(() => {
    const size = 320;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const span = WORLD_HALF_SIZE * 2;
    for (let py = 0; py < size; py++) {
      const wz = (py / (size - 1) - 0.5) * span;
      for (let px = 0; px < size; px++) {
        const wx = (px / (size - 1) - 0.5) * span;
        const h = seabedHeightAt(wx, wz);
        const idx = (py * size + px) * 4;
        if (h >= 0) {
          img.data[idx] = 56;
          img.data[idx + 1] = 74;
          img.data[idx + 2] = 62;
        } else {
          const depth = Math.min(340, -h);
          const contour = Math.abs(depth % 40) < 2.2 ? 12 : 0;
          const t = depth / 340;
          img.data[idx] = Math.max(4, Math.round(16 - t * 12) + contour);
          img.data[idx + 1] = Math.max(12, Math.round(58 - t * 44) + contour);
          img.data[idx + 2] = Math.max(18, Math.round(68 - t * 46) + contour);
        }
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, []);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const span = (WORLD_HALF_SIZE * 2) / zoom;
          const centerX = zoom > 1.05 ? sim.player.x : 0;
          const centerZ = zoom > 1.05 ? sim.player.z : 0;
          const scale = Math.min(w, h) / span;
          const toX = (wx: number) => w / 2 + (wx - centerX) * scale;
          const toY = (wz: number) => h / 2 + (wz - centerZ) * scale;

          ctx.fillStyle = '#030a0f';
          ctx.fillRect(0, 0, w, h);

          // Draw bathymetry
          const x0 = toX(-WORLD_HALF_SIZE);
          const y0 = toY(-WORLD_HALF_SIZE);
          const drawSize = WORLD_HALF_SIZE * 2 * scale;
          ctx.drawImage(bathyCanvas, x0, y0, drawSize, drawSize);

          // Grid lines every 500m
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.12)';
          ctx.lineWidth = 1;
          for (let g = -2000; g <= 2000; g += 500) {
            const gx = toX(g);
            const gy = toY(g);
            ctx.beginPath();
            ctx.moveTo(gx, y0);
            ctx.lineTo(gx, y0 + drawSize);
            ctx.moveTo(x0, gy);
            ctx.lineTo(x0 + drawSize, gy);
            ctx.stroke();
          }

          // Island & Seamount landmarks
          ctx.font = '10px "Noto Sans JP", sans-serif';
          ctx.textAlign = 'center';
          for (const isl of ISLAND_FEATURES) {
            ctx.fillStyle = 'rgba(187, 212, 196, 0.85)';
            ctx.fillText(isl.name, toX(isl.x), toY(isl.z) + 3);
          }
          for (const sm of SEAMOUNT_FEATURES) {
            ctx.fillStyle = 'rgba(148, 190, 196, 0.55)';
            ctx.fillText(sm.name, toX(sm.x), toY(sm.z));
          }
          ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
          ctx.fillText('東部深海海溝 (-320m)', toX(590), toY(120));
          ctx.textAlign = 'left';

          // Sediment turbidity zones
          for (const pl of sim.sedimentPlumes) {
            ctx.fillStyle = `rgba(168, 130, 88, ${pl.intensity * 0.36})`;
            ctx.beginPath();
            ctx.arc(toX(pl.x), toY(pl.z), pl.radius * scale, 0, Math.PI * 2);
            ctx.fill();
          }

          // Chaff & Flares
          for (const cm of sim.countermeasures) {
            const cx = toX(cm.x);
            const cy = toY(cm.z);
            if (cm.kind === 'chaff') {
              ctx.fillStyle = `rgba(186, 230, 253, ${cm.strength * 0.22})`;
              ctx.strokeStyle = `rgba(186, 230, 253, ${cm.strength * 0.72})`;
              ctx.beginPath();
              ctx.arc(cx, cy, Math.max(6, cm.radius * scale), 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else {
              ctx.fillStyle = '#fde047';
              ctx.beginPath();
              ctx.arc(cx, cy, 4, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Mission waypoints & destination rings
          for (const wp of sim.waypoints) {
            const wx = toX(wp.x);
            const wy = toY(wp.z);
            ctx.strokeStyle = wp.reached ? 'rgba(52, 211, 153, 0.5)' : '#fbbf24';
            ctx.fillStyle = wp.reached ? 'rgba(52, 211, 153, 0.12)' : 'rgba(251, 191, 36, 0.12)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(wx, wy, wp.radius * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = wp.reached ? '#6ee7b7' : '#fde68a';
            ctx.font = '11px "Noto Sans JP", sans-serif';
            ctx.fillText(wp.label, wx + 8, wy - 6);
          }

          // Known mission wreck search areas in wreck-focused missions
          if (sim.mission.requiredWrecks) {
            for (const a of sim.ambients) {
              if (a.kind !== 'shipwreck') continue;
              const wx = toX(a.x);
              const wy = toY(a.z);
              ctx.strokeStyle = a.inspected ? '#34d399' : '#22d3ee';
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.arc(wx, wy, 125 * scale, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = a.inspected ? '#6ee7b7' : '#a5f3fc';
              ctx.font = '10px "Noto Sans JP", sans-serif';
              ctx.fillText(a.inspected ? `${a.name} (済)` : '沈没船推定域', wx + 6, wy - 6);
            }
          }

          // Active ping waves
          for (const pw of sim.pingWaves) {
            ctx.strokeStyle =
              pw.faction === 'player'
                ? `rgba(94, 234, 212, ${pw.alpha * 0.78})`
                : `rgba(248, 113, 113, ${pw.alpha * 0.72})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(toX(pw.originX), toY(pw.originZ), pw.radius * scale, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Player track breadcrumb trail
          if (sim.playerTrail.length > 1) {
            ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            sim.playerTrail.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
              else ctx.lineTo(toX(pt.x), toY(pt.z));
            });
            ctx.lineTo(toX(sim.player.x), toY(sim.player.z));
            ctx.stroke();
          }

          // Autopilot course vector
          if (sim.player.autopilotPoint) {
            const ax = toX(sim.player.autopilotPoint.x);
            const ay = toY(sim.player.autopilotPoint.z);
            ctx.strokeStyle = '#5eead4';
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(toX(sim.player.x), toY(sim.player.z));
            ctx.lineTo(ax, ay);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeRect(ax - 5, ay - 5, 10, 10);
          }

          // Sonar contacts (estimated positions + heading arrows)
          for (const c of sim.contacts) {
            if (c.category === 'seamount') continue;
            const cx = toX(c.estX);
            const cy = toY(c.estZ);
            const col = c.isAlly
              ? '#38bdf8'
              : c.category === 'torpedo'
                ? '#ef4444'
                : c.confidence < 42
                  ? '#fbbf24'
                  : c.isHostile
                    ? '#fb7185'
                    : '#6ee7b7';
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
            ctx.fill();
            if (c.course !== null) {
              const hr = ((c.course - 90) * Math.PI) / 180;
              ctx.strokeStyle = col;
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(cx + Math.cos(hr) * 14, cy + Math.sin(hr) * 14);
              ctx.stroke();
            }
            if (c.id === sim.selectedContactId) {
              ctx.strokeStyle = '#ffffff';
              ctx.strokeRect(cx - 8, cy - 8, 16, 16);
            }
            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.fillText(c.confidence >= 70 ? c.displayName : c.trackCode, cx + 7, cy - 4);
          }

          // Live player weapons + wires
          for (const wp of sim.weapons) {
            if (wp.faction !== 'player' && wp.kind !== 'missile') continue;
            const wx = toX(wp.x);
            const wy = toY(wp.z);
            if (wp.wireConnected && wp.faction === 'player') {
              ctx.strokeStyle = 'rgba(94, 234, 212, 0.7)';
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.moveTo(toX(sim.player.x), toY(sim.player.z));
              ctx.lineTo(wx, wy);
              ctx.stroke();
              ctx.setLineDash([]);
            }
            ctx.fillStyle = wp.kind === 'missile' ? '#fb923c' : '#2dd4bf';
            ctx.fillRect(wx - 3, wy - 3, 6, 6);
          }

          // Own submarine triangle icon
          const px = toX(sim.player.x);
          const py = toY(sim.player.z);
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate((sim.player.heading * Math.PI) / 180);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(5, 7);
          ctx.lineTo(-5, 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim, bathyCanvas, zoom]);

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const span = (WORLD_HALF_SIZE * 2) / zoom;
    const centerX = zoom > 1.05 ? sim.player.x : 0;
    const centerZ = zoom > 1.05 ? sim.player.z : 0;
    const scale = Math.min(canvas.width, canvas.height) / span;
    const wx = centerX + (px - canvas.width / 2) / scale;
    const wz = centerZ + (py - canvas.height / 2) / scale;

    if (clickMode === 'select') {
      let best: string | null = null;
      let bestDist = 28 / scale;
      for (const c of sim.contacts) {
        const d = Math.hypot(c.estX - wx, c.estZ - wz);
        if (d < bestDist) {
          bestDist = d;
          best = c.id;
        }
      }
      onSelectContact(best);
    } else {
      onSetAutopilotPoint(
        Math.max(-WORLD_HALF_SIZE + 80, Math.min(WORLD_HALF_SIZE - 80, wx)),
        Math.max(-WORLD_HALF_SIZE + 80, Math.min(WORLD_HALF_SIZE - 80, wz)),
      );
    }
  };

  return (
    <div
      className={`fixed inset-x-0 top-11 z-20 bg-[#030a0f] px-4 pt-3 overflow-y-auto ${
        dockCollapsed ? 'bottom-9' : 'bottom-[106px]'
      }`}
    >
      <div className="max-w-[1380px] mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-4 pb-2">
        <div className="lg:col-span-8 flex flex-col bg-[#061118] border border-teal-400/22 rounded p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
            <h2 className="text-sm font-semibold text-teal-100">広域作戦状況海図</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setClickMode('course')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border ${
                  clickMode === 'course'
                    ? 'bg-teal-400 text-[#031215] border-teal-300 font-semibold'
                    : 'bg-[#0b1c26] text-slate-300 border-teal-400/20'
                }`}
              >
                <Navigation className="w-3 h-3" />
                クリックで針路指定
              </button>
              <button
                type="button"
                onClick={() => setClickMode('select')}
                className={`px-2.5 py-1 rounded-sm border ${
                  clickMode === 'select'
                    ? 'bg-teal-400 text-[#031215] border-teal-300 font-semibold'
                    : 'bg-[#0b1c26] text-slate-300 border-teal-400/20'
                }`}
              >
                クリックで目標選択
              </button>
              {snap.player.autopilotPoint && (
                <button
                  type="button"
                  onClick={onClearAutopilot}
                  className="px-2.5 py-1 rounded-sm bg-amber-500/20 border border-amber-400/45 text-amber-200"
                >
                  自動操舵解除
                </button>
              )}
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.45).toFixed(2))))}
                className="p-1.5 bg-[#0b1c26] border border-teal-400/20 rounded-sm text-slate-200"
                aria-label="縮小"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.8, Number((z + 0.45).toFixed(2))))}
                className="p-1.5 bg-[#0b1c26] border border-teal-400/20 rounded-sm text-slate-200"
                aria-label="拡大"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center min-h-[340px]">
            <canvas
              ref={canvasRef}
              width={780}
              height={540}
              onClick={handleClick}
              className="w-full h-full max-h-[520px] object-contain cursor-crosshair rounded border border-teal-400/18 bg-[#030a0f]"
            />
          </div>
        </div>

        {/* Right: Mission objectives, coordinates & legend */}
        <div className="lg:col-span-4 flex flex-col gap-3 text-xs">
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4">
            <div className="text-teal-300 font-mono text-[11px]">{snap.missionNumber}</div>
            <h3 className="text-base font-semibold text-white mt-0.5">{snap.missionTitle}</h3>
            <div className="mt-3 space-y-2.5">
              {snap.objectives.map((obj) => (
                <div
                  key={obj.label}
                  className="flex items-center justify-between gap-2 py-2 border-b border-white/8 last:border-b-0"
                >
                  <span className={obj.completed ? 'text-emerald-300' : 'text-slate-200'}>{obj.label}</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-teal-200 whitespace-nowrap">
                    {obj.completed && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                    {obj.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 space-y-2 font-mono tabular-nums">
            <div className="font-sans font-semibold text-teal-100 mb-1">現在海域・気象</div>
            <div className="flex justify-between text-slate-300">
              <span>現在座標</span>
              <span>
                X:{Math.round(snap.player.x)}m / Z:{Math.round(snap.player.z)}m
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>現在深度 / 海底</span>
              <span>
                {Math.round(snap.player.depth)}m / {snap.player.seabedDepth}m
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>天候 / 時刻</span>
              <span>
                {WEATHER_LABELS[snap.weather]}{' '}
                {String(Math.floor(snap.timeOfDay)).padStart(2, '0')}:
                {String(Math.floor((snap.timeOfDay % 1) * 60)).padStart(2, '0')}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>自動操舵方位</span>
              <span>
                {snap.player.autopilotHeading !== null
                  ? `${String(snap.player.autopilotHeading).padStart(3, '0')}°`
                  : '手動操舵'}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>航行距離 / 撃破</span>
              <span>
                {snap.stats.distanceKm.toFixed(2)}km / {snap.stats.enemiesSunk}隻
              </span>
            </div>
          </div>

          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 space-y-1.5 text-[11px] text-slate-300">
            <div className="text-xs font-semibold text-teal-100 mb-1.5">海図凡例</div>
            <div className="flex justify-between">
              <span className="text-white">白三角：自艦 SS-901</span>
              <span className="text-amber-300">黄円：作戦目標海域</span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-300">赤点：敵性艦艇反応</span>
              <span className="text-sky-300">青点：友軍艦艇</span>
            </div>
            <div className="flex justify-between">
              <span className="text-amber-200">黄点：未識別反応 / フレア</span>
              <span className="text-sky-200">水色破線：チャフ妨害域</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-300">緑点：魚群・クジラ</span>
              <span className="text-amber-400/80">茶円：海底沈殿物濁り域</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
