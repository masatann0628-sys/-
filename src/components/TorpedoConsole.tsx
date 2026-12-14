import { useEffect, useRef } from 'react';
import { Crosshair, Flame, Rocket, Shield, Skull } from 'lucide-react';
import { AbyssSimulation } from '../engine/simulation';
import { MissileType, TorpedoSeekerState, TorpedoType, UISnapshot } from '../types/game';

interface TorpedoConsoleProps {
  sim: AbyssSimulation;
  snap: UISnapshot;
  dockCollapsed: boolean;
  onSelectTorpedoType: (t: TorpedoType) => void;
  onSelectMissileType: (t: MissileType) => void;
  onFireTorpedo: (type?: TorpedoType, tubeIdx?: number) => void;
  onReloadTube: (tubeIdx: number, type: TorpedoType) => void;
  onFireMissile: (type?: MissileType) => void;
  onDeployCM: (kind: 'flare' | 'chaff') => void;
  onSelectWeapon: (id: string) => void;
  onSteerWire: (id: string, heading: number, depth: number) => void;
  onGuideWireToSelected: (id: string) => void;
  onSelfDestruct: (id: string) => void;
  onRiseToMissileDepth: () => void;
}

const SEEKER_LABELS: Record<TorpedoSeekerState, string> = {
  arming: '安全距離航走中',
  wire_guided: '有線誘導正常',
  searching: '音響目標探索中',
  tracking: '音響ロック追尾中',
  lost: '目標ロスト (再探索)',
  decoyed: 'フレアへ誘引',
  terminating: '通信途絶・安全自爆中',
};

const PLOT_RANGE_M = 1850;

export function TorpedoConsole({
  sim,
  snap,
  dockCollapsed,
  onSelectTorpedoType,
  onSelectMissileType,
  onFireTorpedo,
  onReloadTube,
  onFireMissile,
  onDeployCM,
  onSelectWeapon,
  onSteerWire,
  onGuideWireToSelected,
  onSelfDestruct,
  onRiseToMissileDepth,
}: TorpedoConsoleProps) {
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const p = snap.player;
  const selectedContact = snap.contacts.find((c) => c.id === snap.selectedContactId) ?? null;
  const playerWeapons = snap.weapons.filter((w) => w.faction === 'player');
  const activeWeapon =
    playerWeapons.find((w) => w.id === snap.selectedWeaponId) ?? playerWeapons[0] ?? null;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = scopeRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const cx = w / 2;
          const cy = h / 2;
          const scale = (Math.min(w, h) * 0.45) / PLOT_RANGE_M;

          ctx.fillStyle = '#030b10';
          ctx.fillRect(0, 0, w, h);

          // Range grid
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.16)';
          ctx.lineWidth = 1;
          for (const rm of [500, 1000, 1500, 1800]) {
            ctx.beginPath();
            ctx.arc(cx, cy, rm * scale, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(0, cy);
          ctx.lineTo(w, cy);
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, h);
          ctx.stroke();

          // Sediment plumes & countermeasures
          for (const pl of sim.sedimentPlumes) {
            ctx.fillStyle = `rgba(161, 121, 82, ${pl.intensity * 0.32})`;
            ctx.beginPath();
            ctx.arc(cx + (pl.x - sim.player.x) * scale, cy + (pl.z - sim.player.z) * scale, pl.radius * scale, 0, Math.PI * 2);
            ctx.fill();
          }
          for (const cm of sim.countermeasures) {
            const x = cx + (cm.x - sim.player.x) * scale;
            const y = cy + (cm.z - sim.player.z) * scale;
            if (cm.kind === 'flare') {
              ctx.fillStyle = `rgba(253, 224, 71, ${cm.strength})`;
              ctx.beginPath();
              ctx.arc(x, y, 5, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = `rgba(125, 211, 252, ${cm.strength * 0.18})`;
              ctx.strokeStyle = `rgba(186, 230, 253, ${cm.strength * 0.7})`;
              ctx.beginPath();
              ctx.arc(x, y, Math.max(8, cm.radius * scale), 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }

          // Detected sonar contacts
          for (const c of sim.contacts) {
            const x = cx + (c.estX - sim.player.x) * scale;
            const y = cy + (c.estZ - sim.player.z) * scale;
            ctx.fillStyle = c.isAlly ? '#38bdf8' : c.isHostile ? '#fb7185' : '#94a3b8';
            ctx.beginPath();
            ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            if (c.id === sim.selectedContactId) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6;
              ctx.strokeRect(x - 9, y - 9, 18, 18);
            }
            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.fillText(c.trackCode, x + 7, y - 4);
          }

          // All live weapons (both player and enemy) + live wire lines
          for (const wp of sim.weapons) {
            const wx = cx + (wp.x - sim.player.x) * scale;
            const wy = cy + (wp.z - sim.player.z) * scale;

            if (wp.kind === 'torpedo' && wp.faction === 'player' && wp.wireConnected) {
              ctx.strokeStyle = wp.wireIntegrity < 35 ? '#f59e0b' : 'rgba(94, 234, 212, 0.72)';
              ctx.lineWidth = 1.3;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(wx, wy);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            // Acoustic torpedo seeker cone preview
            if (wp.kind === 'torpedo' && wp.torpedoType === 'acoustic' && wp.faction === 'player' && wp.seekerState !== 'terminating') {
              const hr = ((wp.heading - 90) * Math.PI) / 180;
              ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
              ctx.beginPath();
              ctx.moveTo(wx, wy);
              ctx.arc(wx, wy, 480 * scale, hr - 0.65, hr + 0.65);
              ctx.closePath();
              ctx.fill();
            }

            ctx.fillStyle =
              wp.faction === 'enemy'
                ? '#ef4444'
                : wp.seekerState === 'terminating'
                  ? '#f59e0b'
                  : wp.kind === 'missile'
                    ? wp.missileType === 'chaff'
                      ? '#bae6fd'
                      : '#fb923c'
                    : wp.torpedoType === 'wire'
                      ? '#2dd4bf'
                      : '#38bdf8';

            const hr = ((wp.heading - 90) * Math.PI) / 180;
            ctx.save();
            ctx.translate(wx, wy);
            ctx.rotate(hr + Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(0, -6);
            ctx.lineTo(4, 5);
            ctx.lineTo(-4, 5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            if (wp.id === activeWeapon?.id) {
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(wx, wy, 10, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Own submarine nose arrow
          const ph = ((sim.player.heading - 90) * Math.PI) / 180;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ph + Math.PI / 2);
          ctx.fillStyle = '#e6faf8';
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(5, 6);
          ctx.lineTo(-5, 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim, activeWeapon?.id]);

  return (
    <div
      className={`fixed inset-x-0 top-11 z-20 bg-[#030a0f] px-4 pt-3 overflow-y-auto ${
        dockCollapsed ? 'bottom-9' : 'bottom-[106px]'
      }`}
    >
      <div className="max-w-[1380px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 pb-3">
        {/* Left: Torpedo Tubes, Missile Selector & Launch, Countermeasures */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          {/* Active designated target readout */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-3.5 text-xs">
            <div className="text-slate-400">現在の指定目標</div>
            {selectedContact ? (
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-teal-200">{selectedContact.displayName}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {String(selectedContact.bearing).padStart(3, '0')}° · {selectedContact.estimatedRange}m · 深度
                  {selectedContact.depth}m
                </span>
              </div>
            ) : (
              <div className="mt-1 text-slate-300">未指定（艦首方位 {String(p.heading).padStart(3, '0')}° へ直進発射）</div>
            )}
          </div>

          {/* Torpedo Control Block */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-teal-100">魚雷発射管制</h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-300">
                有線 {p.ammo.torpedoWire} · 音響 {p.ammo.torpedoAcoustic}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onSelectTorpedoType('wire')}
                className={`p-2.5 text-left rounded-sm border transition-colors ${
                  p.selectedTorpedoType === 'wire'
                    ? 'bg-teal-400/18 border-teal-400 text-white'
                    : 'bg-[#0a1923] border-teal-400/16 text-slate-300 hover:bg-[#102533]'
                }`}
              >
                <div className="font-semibold">A. 有線誘導魚雷</div>
                <div className="text-[11px] text-slate-400 mt-0.5">発射後誘導可・断線時は安全自爆</div>
              </button>
              <button
                type="button"
                onClick={() => onSelectTorpedoType('acoustic')}
                className={`p-2.5 text-left rounded-sm border transition-colors ${
                  p.selectedTorpedoType === 'acoustic'
                    ? 'bg-sky-400/18 border-sky-400 text-white'
                    : 'bg-[#0a1923] border-teal-400/16 text-slate-300 hover:bg-[#102533]'
                }`}
              >
                <div className="font-semibold">B. 音響追跡型魚雷</div>
                <div className="text-[11px] text-slate-400 mt-0.5">敵の騒音源を自律追跡・見失い有</div>
              </button>
            </div>

            {/* 4 Bow Launch Tubes */}
            <div className="space-y-2 text-xs">
              {p.tubes.map((tube) => (
                <div
                  key={tube.index}
                  className="flex items-center justify-between gap-2 px-3 py-2 bg-[#08151e] border border-white/8 rounded-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-slate-100">第{tube.index + 1}発射管</span>
                      <span className="text-[11px] text-teal-300">
                        {tube.state === 'ready'
                          ? tube.loadedType === 'wire'
                            ? '有線 装填済'
                            : '音響 装填済'
                          : tube.state === 'reloading'
                            ? `装填中 ${Math.round(tube.reloadProgress * 100)}%`
                            : '残弾なし'}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 bg-slate-800 rounded-xs overflow-hidden">
                      <div
                        className={tube.state === 'ready' ? 'h-full bg-teal-400' : 'h-full bg-amber-400'}
                        style={{ width: `${Math.round(tube.reloadProgress * 100)}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onReloadTube(tube.index, tube.loadedType === 'wire' ? 'acoustic' : 'wire')
                    }
                    disabled={tube.state === 'reloading'}
                    className="px-2 py-1 text-[11px] bg-[#0e2230] text-slate-300 rounded-sm hover:text-white disabled:opacity-40"
                  >
                    弾種切替
                  </button>
                  <button
                    type="button"
                    onClick={() => onFireTorpedo(tube.loadedType, tube.index)}
                    disabled={tube.state !== 'ready'}
                    className="px-3 py-1 text-[11px] font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300 disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    発射
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onFireTorpedo()}
              className="w-full py-2.5 text-xs font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300"
            >
              選択弾種で即座に発射 ({p.selectedTorpedoType === 'wire' ? '有線誘導' : '音響追跡'})
            </button>
          </div>

          {/* Missile Launch Block */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-teal-100">VLS ミサイル管制</h2>
              <span className="font-mono tabular-nums text-slate-300">
                爆発型 {p.ammo.missileExplosive} · チャフ妨害型 {p.ammo.missileChaff}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectMissileType('explosive')}
                className={`p-2.5 text-left rounded-sm border ${
                  p.selectedMissileType === 'explosive'
                    ? 'bg-orange-500/20 border-orange-400 text-white'
                    : 'bg-[#0a1923] border-teal-400/16 text-slate-300'
                }`}
              >
                <div className="font-semibold">A. 爆発型ミサイル</div>
                <div className="text-[11px] text-slate-400 mt-0.5">水上艦攻撃用・着弾爆発ダメージ</div>
              </button>
              <button
                type="button"
                onClick={() => onSelectMissileType('chaff')}
                className={`p-2.5 text-left rounded-sm border ${
                  p.selectedMissileType === 'chaff'
                    ? 'bg-sky-400/20 border-sky-400 text-white'
                    : 'bg-[#0a1923] border-teal-400/16 text-slate-300'
                }`}
              >
                <div className="font-semibold">B. 非爆発型妨害ミサイル</div>
                <div className="text-[11px] text-slate-400 mt-0.5">無威力・金属片散布で敵電測攪乱</div>
              </button>
            </div>

            {p.depth > 65 ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-500/12 border border-amber-400/35 rounded-sm text-amber-200">
                <span>現在深度 {Math.round(p.depth)}m（発射可能: 65m以浅）</span>
                <button
                  type="button"
                  onClick={onRiseToMissileDepth}
                  className="px-2.5 py-1 bg-amber-400 text-[#191003] font-semibold rounded-sm whitespace-nowrap"
                >
                  45mへ浮上
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onFireMissile()}
                disabled={p.missileCooldown > 0}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 font-semibold bg-orange-400 text-[#1b0c02] rounded-sm hover:bg-orange-300 disabled:bg-slate-800 disabled:text-slate-500 tabular-nums"
              >
                <Rocket className="w-3.5 h-3.5" />
                {p.missileCooldown > 0
                  ? `次弾準備中 ${p.missileCooldown.toFixed(1)}s`
                  : p.selectedMissileType === 'explosive'
                    ? '爆発型ミサイル発射'
                    : '非爆発型妨害ミサイル (チャフ) 発射'}
              </button>
            )}

            {/* Separate Flare & Chaff Countermeasure Controls */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-teal-400/15">
              <button
                type="button"
                onClick={() => onDeployCM('flare')}
                disabled={p.ammo.flare <= 0 || p.flareCooldown > 0}
                className="inline-flex items-center justify-center gap-1.5 py-2 bg-amber-500/18 border border-amber-400/45 text-amber-200 rounded-sm hover:bg-amber-500/30 disabled:opacity-40 tabular-nums"
              >
                <Flame className="w-3.5 h-3.5" />
                フレア射出 (残{p.ammo.flare})
              </button>
              <button
                type="button"
                onClick={() => onDeployCM('chaff')}
                disabled={p.ammo.chaff <= 0 || p.chaffCooldown > 0}
                className="inline-flex items-center justify-center gap-1.5 py-2 bg-sky-500/18 border border-sky-400/45 text-sky-200 rounded-sm hover:bg-sky-500/30 disabled:opacity-40 tabular-nums"
              >
                <Shield className="w-3.5 h-3.5" />
                チャフ射出 (残{p.ammo.chaff})
              </button>
            </div>
          </div>
        </div>

        {/* Right: Real-time Guidance Scope + Live Weapon Telemetry */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-teal-100">飛翔・航走モニター（リアルタイム誘導線表示）</span>
              <span className="text-slate-400 tabular-nums">
                航走中の自艦兵装 {playerWeapons.length} · 敵妨害効果 {p.enemyJamActive ? '作動中' : 'なし'}
              </span>
            </div>
            <canvas
              ref={scopeRef}
              width={680}
              height={320}
              className="w-full h-[290px] object-contain bg-[#030b10] rounded border border-teal-400/18"
            />
          </div>

          {/* Active Weapon Telemetry & Wire Steering Panel */}
          <div className="bg-[#061118] border border-teal-400/22 rounded p-4 space-y-3 text-xs flex-1">
            <div className="flex items-center justify-between gap-2 border-b border-teal-400/15 pb-2">
              <span className="font-semibold text-teal-100">稼働中兵装テレメトリ</span>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {playerWeapons.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectWeapon(w.id)}
                    className={`px-2.5 py-1 rounded-sm font-mono text-[11px] whitespace-nowrap ${
                      activeWeapon?.id === w.id
                        ? 'bg-teal-400 text-[#031215] font-semibold'
                        : 'bg-[#0b1c26] text-slate-300 hover:bg-[#132f40]'
                    }`}
                  >
                    {w.id.toUpperCase()} ({w.kind === 'missile' ? (w.missileType === 'chaff' ? '妨害弾' : '攻撃弾') : w.torpedoType === 'wire' ? '有線' : '音響'})
                  </button>
                ))}
              </div>
            </div>

            {activeWeapon ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-400">状態</div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        activeWeapon.seekerState === 'terminating' || activeWeapon.seekerState === 'lost'
                          ? 'text-red-300'
                          : activeWeapon.seekerState === 'decoyed'
                            ? 'text-amber-300'
                            : 'text-teal-200'
                      }`}
                    >
                      {activeWeapon.kind === 'missile'
                        ? activeWeapon.missileType === 'chaff'
                          ? 'チャフ散布飛翔中'
                          : `誘導飛翔 (${activeWeapon.missilePhase ?? ''})`
                        : SEEKER_LABELS[activeWeapon.seekerState]}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">
                      {activeWeapon.torpedoType === 'wire' ? '誘導線通信' : 'センサー信頼度'}
                    </div>
                    <div className="text-slate-100 mt-0.5">
                      {activeWeapon.torpedoType === 'wire'
                        ? activeWeapon.wireConnected
                          ? `接続 ${activeWeapon.wireIntegrity}%`
                          : '切断 (自爆移行)'
                        : `${activeWeapon.seekerConfidence}%`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">残射程</div>
                    <div className="text-slate-100 mt-0.5">
                      {Math.max(0, Math.round(activeWeapon.maxRange - activeWeapon.distanceTraveled))} m
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">残稼働時間</div>
                    <div className="text-slate-100 mt-0.5">
                      {Math.max(0, activeWeapon.maxLife - activeWeapon.life).toFixed(1)} s
                    </div>
                  </div>
                </div>

                {activeWeapon.wireLossReason && (
                  <div className="px-3 py-1.5 bg-red-500/15 border border-red-400/40 rounded-sm text-red-200">
                    通信途絶理由: {activeWeapon.wireLossReason} — 安全自爆カウントダウン中
                  </div>
                )}

                {activeWeapon.kind === 'torpedo' && activeWeapon.torpedoType === 'wire' && activeWeapon.wireConnected && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                          <span>有線誘導方位</span>
                          <span className="font-mono text-teal-200">
                            {String(Math.round(activeWeapon.targetHeading)).padStart(3, '0')}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          value={Math.round(activeWeapon.targetHeading)}
                          onChange={(e) =>
                            onSteerWire(activeWeapon.id, Number(e.target.value), activeWeapon.targetDepth)
                          }
                          className="w-full accent-teal-400"
                        />
                      </label>
                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                          <span>有線誘導深度</span>
                          <span className="font-mono text-teal-200">{Math.round(activeWeapon.targetDepth)} m</span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={280}
                          value={Math.round(activeWeapon.targetDepth)}
                          onChange={(e) =>
                            onSteerWire(activeWeapon.id, activeWeapon.targetHeading, Number(e.target.value))
                          }
                          className="w-full accent-teal-400"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedContact && (
                        <button
                          type="button"
                          onClick={() => onGuideWireToSelected(activeWeapon.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-400 text-[#031215] font-semibold rounded-sm hover:bg-teal-300"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          {selectedContact.trackCode} へ誘導更新
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelfDestruct(activeWeapon.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-500/20 border border-red-400/50 text-red-200 rounded-sm hover:bg-red-500/35"
                      >
                        <Skull className="w-3.5 h-3.5" />
                        回線解除・安全自爆
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-slate-400">
                現在航走・飛翔中の兵装はありません。左のパネルから魚雷またはミサイルを発射するとリアルタイム状態と誘導線が表示されます。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
