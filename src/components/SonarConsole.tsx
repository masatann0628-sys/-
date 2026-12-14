import { MouseEvent, useEffect, useRef, useState } from 'react';
import { Crosshair, Radio } from 'lucide-react';
import { AbyssSimulation } from '../engine/simulation';
import { AI_STATE_LABELS, SonarContact, SonarMode, UISnapshot } from '../types/game';

interface SonarConsoleProps {
  sim: AbyssSimulation;
  snap: UISnapshot;
  dockCollapsed: boolean;
  onSetMode: (mode: SonarMode) => void;
  onTriggerPing: () => void;
  onSelectContact: (id: string | null) => void;
  onGoToTorpedo: () => void;
}

const SCOPE_RANGE_M = 1900;

function contactColor(c: SonarContact): string {
  if (c.category === 'torpedo') return '#f87171';
  if (c.isAlly) return '#38bdf8';
  if (c.confidence < 42) return '#fbbf24';
  if (c.category === 'fish_school' || c.category === 'whale') return '#6ee7b7';
  if (c.category === 'shipwreck') return '#67e8f9';
  if (c.category === 'seamount') return '#94a3b8';
  return c.isHostile ? '#fb7185' : '#2dd4bf';
}

function categoryLabel(c: SonarContact): string {
  if (c.confidence < 42) return '不明';
  switch (c.category) {
    case 'submarine':
      return '潜水艦';
    case 'surface_warship':
      return '水上戦闘艦';
    case 'merchant':
      return '船舶';
    case 'ally':
      return '友軍艦';
    case 'fish_school':
      return '魚群';
    case 'whale':
      return '海洋生物';
    case 'shipwreck':
      return '沈没船';
    case 'seamount':
      return '海底地形';
    case 'torpedo':
      return '魚雷';
    default:
      return '不明';
  }
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SonarConsole({
  sim,
  snap,
  dockCollapsed,
  onSetMode,
  onTriggerPing,
  onSelectContact,
  onGoToTorpedo,
}: SonarConsoleProps) {
  const [listTab, setListTab] = useState<'active' | 'history'>('active');
  const ppiRef = useRef<HTMLCanvasElement | null>(null);
  const btrRef = useRef<HTMLCanvasElement | null>(null);
  const p = snap.player;
  const selected = snap.contacts.find((c) => c.id === snap.selectedContactId) ?? null;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const ppi = ppiRef.current;
      if (ppi) {
        const ctx = ppi.getContext('2d');
        if (ctx) {
          const w = ppi.width;
          const h = ppi.height;
          const cx = w / 2;
          const cy = h / 2;
          const maxR = Math.min(cx, cy) - 22;
          const silent = sim.player.silentRunning;
          const accent = silent ? '244, 114, 130' : '45, 212, 191';

          ctx.fillStyle = '#030b0f';
          ctx.fillRect(0, 0, w, h);

          // Radial phosphor scope interior
          const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
          bgGrad.addColorStop(0, `rgba(${accent}, 0.14)`);
          bgGrad.addColorStop(1, 'rgba(3, 14, 18, 0.96)');
          ctx.fillStyle = bgGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
          ctx.fill();

          // Concentric range rings (500m, 1000m, 1500m, 1900m)
          ctx.strokeStyle = `rgba(${accent}, 0.24)`;
          ctx.lineWidth = 1;
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillStyle = `rgba(${accent}, 0.62)`;
          for (const rm of [475, 950, 1425, 1900]) {
            const rr = (rm / SCOPE_RANGE_M) * maxR;
            ctx.beginPath();
            ctx.arc(cx, cy, rr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillText(`${rm}m`, cx + 4, cy - rr + 11);
          }

          // Bearing radial spokes & cardinal markers
          for (let deg = 0; deg < 360; deg += 30) {
            const rad = ((deg - 90) * Math.PI) / 180;
            ctx.strokeStyle = deg % 90 === 0 ? `rgba(${accent}, 0.3)` : `rgba(${accent}, 0.12)`;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(rad) * maxR, cy + Math.sin(rad) * maxR);
            ctx.stroke();
            const lx = cx + Math.cos(rad) * (maxR + 12);
            const ly = cy + Math.sin(rad) * (maxR + 12) + 3;
            ctx.textAlign = 'center';
            ctx.fillStyle = `rgba(${accent}, 0.72)`;
            ctx.fillText(String(deg).padStart(3, '0'), lx, ly);
          }
          ctx.textAlign = 'left';

          // Sediment turbidity zones shown as murky amber-brown patches
          for (const pl of sim.sedimentPlumes) {
            const dx = ((pl.x - sim.player.x) / SCOPE_RANGE_M) * maxR;
            const dz = ((pl.z - sim.player.z) / SCOPE_RANGE_M) * maxR;
            const pr = Math.max(8, (pl.radius / SCOPE_RANGE_M) * maxR);
            if (Math.hypot(dx, dz) > maxR + pr) continue;
            ctx.fillStyle = `rgba(168, 128, 86, ${pl.intensity * 0.28})`;
            ctx.beginPath();
            ctx.arc(cx + dx, cy + dz, pr, 0, Math.PI * 2);
            ctx.fill();
          }

          // Chaff clutter clouds
          for (const cm of sim.countermeasures) {
            if (cm.kind !== 'chaff') continue;
            const dx = ((cm.x - sim.player.x) / SCOPE_RANGE_M) * maxR;
            const dz = ((cm.z - sim.player.z) / SCOPE_RANGE_M) * maxR;
            const cr = Math.max(10, (cm.radius / SCOPE_RANGE_M) * maxR);
            ctx.strokeStyle = `rgba(186, 230, 253, ${cm.strength * 0.55})`;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(cx + dx, cy + dz, cr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Smooth rotating sweep line
          const sweepAngle = ((sim.simTime * 1.1) % (Math.PI * 2)) - Math.PI / 2;
          ctx.fillStyle = `rgba(${accent}, 0.14)`;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxR, sweepAngle - 0.34, sweepAngle);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = `rgba(${accent}, 0.85)`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(sweepAngle) * maxR, cy + Math.sin(sweepAngle) * maxR);
          ctx.stroke();

          // Expanding real active ping rings
          for (const pw of sim.pingWaves) {
            const dx = ((pw.originX - sim.player.x) / SCOPE_RANGE_M) * maxR;
            const dz = ((pw.originZ - sim.player.z) / SCOPE_RANGE_M) * maxR;
            const rr = (pw.radius / SCOPE_RANGE_M) * maxR;
            ctx.strokeStyle =
              pw.faction === 'player'
                ? `rgba(94, 234, 212, ${pw.alpha * 0.9})`
                : `rgba(248, 113, 113, ${pw.alpha * 0.85})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx + dx, cy + dz, rr, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Own ship heading vector line
          const hRad = ((sim.player.heading - 90) * Math.PI) / 180;
          ctx.strokeStyle = 'rgba(226, 252, 248, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(hRad) * maxR * 0.92, cy + Math.sin(hRad) * maxR * 0.92);
          ctx.stroke();
          ctx.setLineDash([]);

          // Noise speckles scaled by chaff interference, sonar fault, and turbidity
          const clutter = Math.floor(24 + (sim.player.chaffInterference * 260 + sim.player.sedimentTurbidity * 140));
          ctx.fillStyle = `rgba(205, 245, 250, ${0.14 + sim.player.chaffInterference * 0.45})`;
          for (let i = 0; i < clutter; i++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * maxR;
            ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 1.5);
          }

          // Plot sonar contacts (using noisy estimated coordinates)
          for (const c of sim.contacts) {
            const distClamped = Math.min(SCOPE_RANGE_M - 40, c.estimatedRange);
            const rad = ((c.bearing - 90) * Math.PI) / 180;
            const px = cx + Math.cos(rad) * ((distClamped / SCOPE_RANGE_M) * maxR);
            const py = cy + Math.sin(rad) * ((distClamped / SCOPE_RANGE_M) * maxR);
            const col = contactColor(c);

            // Bearing uncertainty arc when confidence is low
            if (c.confidence < 75) {
              const arcSpread = ((1 - c.confidence / 100) * 18 * Math.PI) / 180;
              ctx.strokeStyle = col;
              ctx.globalAlpha = 0.45;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(cx, cy, (distClamped / SCOPE_RANGE_M) * maxR, rad - arcSpread, rad + arcSpread);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }

            ctx.fillStyle = col;
            ctx.globalAlpha = c.currentlyDetected ? 1 : 0.42;
            if (c.category === 'torpedo') {
              ctx.beginPath();
              ctx.moveTo(px, py - 6);
              ctx.lineTo(px + 6, py + 5);
              ctx.lineTo(px - 6, py + 5);
              ctx.closePath();
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.arc(px, py, 3.6 + (c.signalStrength / 100) * 2.5, 0, Math.PI * 2);
              ctx.fill();
            }

            // Course heading tick when identified well enough
            if (c.course !== null) {
              const cr = ((c.course - 90) * Math.PI) / 180;
              ctx.strokeStyle = col;
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(px + Math.cos(cr) * 15, py + Math.sin(cr) * 15);
              ctx.stroke();
            }

            if (c.id === sim.selectedContactId) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6;
              ctx.strokeRect(px - 10, py - 10, 20, 20);
            }

            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.fillText(c.trackCode, px + 8, py - 4);
            ctx.globalAlpha = 1;
          }

          // Own ship center diamond
          ctx.fillStyle = '#e6faf8';
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw Bearing-Time Recorder (BTR) waterfall history
      const btr = btrRef.current;
      if (btr) {
        const ctx = btr.getContext('2d');
        if (ctx) {
          const w = btr.width;
          const h = btr.height;
          ctx.fillStyle = '#02090c';
          ctx.fillRect(0, 0, w, h);
          const rows = sim.btrRows;
          const bins = sim.btrBins;
          const cellW = w / bins;
          const cellH = h / Math.max(1, rows.length);
          for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            for (let b = 0; b < bins; b++) {
              const v = row[b];
              if (v < 0.09) continue;
              const green = Math.min(255, Math.floor(v * 235));
              const blue = Math.min(255, Math.floor(v * 185));
              const red = v > 0.78 ? Math.floor((v - 0.78) * 900) : Math.floor(v * 45);
              ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
              ctx.fillRect(b * cellW, r * cellH, Math.ceil(cellW), Math.ceil(cellH));
            }
          }
          // Tick axis labels
          ctx.fillStyle = 'rgba(204, 251, 241, 0.8)';
          ctx.font = '10px "JetBrains Mono", monospace';
          for (const deg of [0, 90, 180, 270, 359]) {
            const x = (deg / 360) * (w - 22) + 2;
            ctx.fillText(`${String(deg === 359 ? 360 : deg).padStart(3, '0')}°`, x, 12);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim]);

  const handlePpiClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = ppiRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const maxR = Math.min(cx, cy) - 22;

    let bestId: string | null = null;
    let bestD = 26;
    for (const c of sim.contacts) {
      const distClamped = Math.min(SCOPE_RANGE_M - 40, c.estimatedRange);
      const rad = ((c.bearing - 90) * Math.PI) / 180;
      const px = cx + Math.cos(rad) * ((distClamped / SCOPE_RANGE_M) * maxR);
      const py = cy + Math.sin(rad) * ((distClamped / SCOPE_RANGE_M) * maxR);
      const d = Math.hypot(x - px, y - py);
      if (d < bestD) {
        bestD = d;
        bestId = c.id;
      }
    }
    onSelectContact(bestId);
  };

  return (
    <div
      className={`fixed inset-x-0 top-11 z-20 bg-[#030a0f] px-4 pt-3 overflow-y-auto ${
        dockCollapsed ? 'bottom-9' : 'bottom-[106px]'
      }`}
    >
      <div className="max-w-[1380px] mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch pb-2">
        {/* Left: Circular PPI acoustic scope + BTR waterfall */}
        <div className="lg:col-span-6 flex flex-col gap-3 bg-[#061118] border border-teal-400/22 rounded p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-teal-100">音響探知室 (ソナースコープ)</h2>
              <div className="text-[11px] text-slate-400 tabular-nums">
                環境雑音 {p.ambientNoiseDb} dB · 自艦騒音 {p.noiseDb} dB · 妨害ノイズ{' '}
                {Math.round(p.chaffInterference * 100)}% · 濁り {Math.round(p.sedimentTurbidity * 100)}%
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetMode('passive')}
                className={`px-3 py-1.5 text-xs rounded-sm border ${
                  p.sonarMode === 'passive'
                    ? 'bg-teal-400 text-[#031215] border-teal-300 font-semibold'
                    : 'bg-[#0a1a24] text-slate-300 border-teal-400/20'
                }`}
              >
                パッシブ
              </button>
              <button
                type="button"
                onClick={() => onSetMode('active')}
                disabled={p.silentRunning}
                className={`px-3 py-1.5 text-xs rounded-sm border ${
                  p.silentRunning
                    ? 'bg-slate-900 text-slate-500 border-slate-700'
                    : p.sonarMode === 'active'
                      ? 'bg-amber-400 text-[#181002] border-amber-300 font-semibold'
                      : 'bg-[#0a1a24] text-slate-300 border-teal-400/20'
                }`}
              >
                アクティブ
              </button>
              <button
                type="button"
                onClick={onTriggerPing}
                disabled={p.silentRunning || p.pingCooldown > 0}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-sm tabular-nums ${
                  p.silentRunning || p.pingCooldown > 0
                    ? 'bg-slate-800 text-slate-500'
                    : 'bg-teal-500 text-[#031215] hover:bg-teal-400'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {p.pingCooldown > 0 ? `${p.pingCooldown.toFixed(1)}s` : '音波発振'}
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center min-h-[270px]">
            <canvas
              ref={ppiRef}
              width={440}
              height={440}
              onClick={handlePpiClick}
              className="max-h-[410px] w-auto aspect-square cursor-crosshair rounded border border-teal-400/18"
            />
          </div>

          {/* Rolling passive Bearing-Time Waterfall */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>パッシブ方位時間記録 (BTR 滝グラフ / 000°–360°)</span>
              <span>クリックでスコープ上の目標を指定</span>
            </div>
            <canvas
              ref={btrRef}
              width={560}
              height={88}
              className="w-full h-[84px] rounded border border-teal-400/18"
            />
          </div>
        </div>

        {/* Right: Own-ship acoustic signature breakdown + Contact List / History + Inspector */}
        <div className="lg:col-span-6 flex flex-col gap-3 min-h-0">
          {/* Noise Breakdown Meter */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-3.5 text-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-teal-100">自艦騒音内訳</span>
              <span className="font-mono tabular-nums text-teal-200">
                合計 {p.noiseDb} dB（{p.silentRunning ? '静粛航行中' : '通常運転'}）
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2 text-[11px] font-mono tabular-nums text-slate-300">
              <div>基礎: {p.noiseBreakdown.base}dB</div>
              <div>推進: {p.noiseBreakdown.propulsion}dB</div>
              <div>機器: {p.noiseBreakdown.machinery}dB</div>
              <div className={p.noiseBreakdown.faults > 0 ? 'text-red-300' : ''}>
                故障: {p.noiseBreakdown.faults}dB
              </div>
              <div className={p.noiseBreakdown.transient > 5 ? 'text-amber-300' : ''}>
                過渡: {p.noiseBreakdown.transient}dB
              </div>
            </div>
          </div>

          {/* Tabbed Contact List & Sonar History */}
          <div className="flex-1 min-h-0 flex flex-col bg-[#061118] border border-teal-400/22 rounded p-4">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-teal-400/15">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setListTab('active')}
                  className={`px-3 py-1 text-xs font-medium rounded-sm tabular-nums ${
                    listTab === 'active'
                      ? 'bg-teal-400 text-[#031215] font-semibold'
                      : 'text-slate-300 hover:bg-white/8'
                  }`}
                >
                  接触物一覧 ({snap.contacts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setListTab('history')}
                  className={`px-3 py-1 text-xs font-medium rounded-sm tabular-nums ${
                    listTab === 'history'
                      ? 'bg-teal-400 text-[#031215] font-semibold'
                      : 'text-slate-300 hover:bg-white/8'
                  }`}
                >
                  ソナー履歴 ({snap.sonarHistory.length})
                </button>
              </div>
              <span className="text-[11px] text-slate-400">
                敵艦艇・魚群・クジラ・沈没船・海底地形を検出
              </span>
            </div>

            <div className="flex-1 overflow-auto mt-2">
              {listTab === 'active' ? (
                snap.contacts.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    現在有効な音響接触はありません。アクティブソナーを発振するか、減速して聴音感度を上げてください。
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse tabular-nums">
                    <thead>
                      <tr className="text-[11px] text-slate-400 border-b border-teal-400/15">
                        <th className="py-1.5 pr-2 font-medium">識別 / 名称</th>
                        <th className="py-1.5 px-2 font-medium">種別</th>
                        <th className="py-1.5 px-2 font-medium">方角</th>
                        <th className="py-1.5 px-2 font-medium">距離目安</th>
                        <th className="py-1.5 px-2 font-medium">針路</th>
                        <th className="py-1.5 px-2 font-medium">強度</th>
                        <th className="py-1.5 pl-2 font-medium">信頼度</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {snap.contacts.map((c) => {
                        const isSel = c.id === snap.selectedContactId;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => onSelectContact(c.id)}
                            className={`cursor-pointer transition-colors ${
                              isSel ? 'bg-teal-400/18 text-white' : 'hover:bg-white/5 text-slate-200'
                            }`}
                          >
                            <td className="py-2 pr-2 font-medium" style={{ color: contactColor(c) }}>
                              {c.displayName}
                            </td>
                            <td className="py-2 px-2 text-slate-300">{categoryLabel(c)}</td>
                            <td className="py-2 px-2 font-mono">{String(c.bearing).padStart(3, '0')}°</td>
                            <td className="py-2 px-2 font-mono">{c.estimatedRange}m</td>
                            <td className="py-2 px-2 font-mono">
                              {c.course !== null ? `${String(c.course).padStart(3, '0')}°` : '—'}
                            </td>
                            <td className="py-2 px-2 font-mono">{c.signalStrength}%</td>
                            <td className="py-2 pl-2 font-mono">{c.confidence}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              ) : snap.sonarHistory.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">まだ探知履歴がありません。</div>
              ) : (
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="text-[11px] text-slate-400 border-b border-teal-400/15">
                      <th className="py-1.5 pr-2 font-medium">記録名称</th>
                      <th className="py-1.5 px-2 font-medium">状態</th>
                      <th className="py-1.5 px-2 font-medium">最終方位</th>
                      <th className="py-1.5 px-2 font-medium">最終距離</th>
                      <th className="py-1.5 px-2 font-medium">最大強度</th>
                      <th className="py-1.5 px-2 font-medium">最高信頼</th>
                      <th className="py-1.5 pl-2 font-medium">最終時刻</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 text-slate-200">
                    {snap.sonarHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 pr-2">{h.name}</td>
                        <td className={`py-2 px-2 ${h.active ? 'text-emerald-300' : 'text-slate-500'}`}>
                          {h.active ? '追跡中' : '消失'}
                        </td>
                        <td className="py-2 px-2 font-mono">{String(h.lastBearing).padStart(3, '0')}°</td>
                        <td className="py-2 px-2 font-mono">{h.lastRange}m</td>
                        <td className="py-2 px-2 font-mono">{h.peakStrength}%</td>
                        <td className="py-2 px-2 font-mono">{h.bestConfidence}%</td>
                        <td className="py-2 pl-2 font-mono text-slate-400">{fmtTime(h.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Selected Contact Detail Inspector */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 text-xs">
            {selected ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold" style={{ color: contactColor(selected) }}>
                    {selected.displayName}
                  </div>
                  <div className="font-mono tabular-nums text-slate-300">
                    方位 {String(selected.bearing).padStart(3, '0')}° · 距離 {selected.estimatedRange}m · 深度{' '}
                    {selected.depth}m · 信頼度 {selected.confidence}%
                    {selected.speedKnots !== null ? ` · 速力 約${selected.speedKnots}kt` : ''}
                    {selected.aiState && selected.confidence >= 65
                      ? ` · 状態 ${AI_STATE_LABELS[selected.aiState]}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToTorpedo}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300 whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  目標として魚雷管制へ
                </button>
              </div>
            ) : (
              <div className="text-slate-400">
                スコープまたは一覧から接触物を選択すると詳細諸元と射撃管制への目標指定が行えます。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
