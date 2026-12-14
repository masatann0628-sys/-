import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Menu,
  MessageSquare,
  Radio,
  ShieldAlert,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  AI_STATE_LABELS,
  KeyBindings,
  RoomId,
  SUBMARINE_ROOMS,
  SystemKey,
  UISnapshot,
  ViewMode,
} from '../types/game';
import { formatKeyCode } from '../utils/storage';

interface MainHUDProps {
  snap: UISnapshot;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  keyBindings: KeyBindings;
  onSetView: (view: ViewMode) => void;
  onAdjustThrottle: (delta: number) => void;
  onAllStop: () => void;
  onSetTargetDepth: (depth: number) => void;
  onToggleSilent: () => void;
  onTriggerPing: () => void;
  onTriggerEmergencyBlow: () => void;
  onDeployCM: (kind: 'flare' | 'chaff') => void;
  onStartRepair: (key: SystemKey) => void;
  onTeleportRoom: (room: RoomId) => void;
  onInteract: () => void;
  onOpenPause: () => void;
  onRequestReport: () => void;
}

const VIEW_TABS: Array<{ id: ViewMode; num: string; label: string }> = [
  { id: 'external', num: '1', label: '外部' },
  { id: 'first_person', num: '2', label: '艦橋' },
  { id: 'walk', num: '3', label: '艦内歩行' },
  { id: 'periscope', num: '4', label: '潜望鏡' },
  { id: 'sonar', num: '5', label: 'ソナー' },
  { id: 'torpedo', num: '6', label: '魚雷管制' },
  { id: 'tactical', num: '7', label: '作戦盤' },
];

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MainHUD({
  snap,
  dockCollapsed,
  onToggleDock,
  keyBindings,
  onSetView,
  onAdjustThrottle,
  onAllStop,
  onSetTargetDepth,
  onToggleSilent,
  onTriggerPing,
  onTriggerEmergencyBlow,
  onDeployCM,
  onStartRepair,
  onTeleportRoom,
  onInteract,
  onOpenPause,
  onRequestReport,
}: MainHUDProps) {
  const [damageOpen, setDamageOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const p = snap.player;
  const faultedSystems = p.systems.filter((s) => s.faulted);
  const activeObjective = snap.objectives.find((o) => !o.completed) ?? snap.objectives[0];
  const latestMsg = snap.messages[0];
  const totalTorpedoes = p.ammo.torpedoWire + p.ammo.torpedoAcoustic;
  const totalMissiles = p.ammo.missileExplosive + p.ammo.missileChaff;
  const in3D =
    snap.viewMode === 'external' ||
    snap.viewMode === 'first_person' ||
    snap.viewMode === 'walk' ||
    snap.viewMode === 'periscope';

  const borderTone = p.incomingTorpedoCount > 0
    ? 'border-red-500/65'
    : p.silentRunning
      ? 'border-rose-400/35'
      : 'border-teal-400/24';

  const primarySurface = p.silentRunning ? 'bg-[#12070c]/94' : 'bg-[#050d14]/92';

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between">
      {/* TOP BAR */}
      <div className="w-full pointer-events-auto">
        <header
          className={`flex items-center justify-between gap-4 px-4 py-2 border-b ${borderTone} ${primarySurface}`}
        >
          {/* Zone 1: Active mission & objective inline */}
          <div className="min-w-0 flex items-center gap-3 text-xs">
            <span
              className="font-semibold tracking-wider text-teal-200 whitespace-nowrap shrink-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {snap.missionTitle}
            </span>
            {activeObjective ? (
              <span className="hidden lg:inline text-slate-300 truncate max-w-[270px] tabular-nums">
                {activeObjective.label} ({activeObjective.detail})
              </span>
            ) : null}
            {snap.allyHpPercent !== null ? (
              <span className="hidden xl:inline text-sky-300 font-mono tabular-nums whitespace-nowrap shrink-0">
                友軍 {snap.allyHpPercent}%
              </span>
            ) : null}
          </div>

          {/* Zone 2: 7 Camera & Console View Switcher */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            {VIEW_TABS.map((tab) => {
              const active = snap.viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSetView(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? p.silentRunning
                        ? 'bg-rose-500/85 text-white'
                        : 'bg-teal-400 text-[#031215] font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {tab.num} {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Damage drawer button + Pause menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDamageOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-sm border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                faultedSystems.length > 0
                  ? 'bg-red-600/85 border-red-400 text-white'
                  : 'bg-[#091722] border-teal-400/20 text-slate-200 hover:border-teal-300/45'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              系統{faultedSystems.length > 0 ? ` 異常${faultedSystems.length}` : ''}
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#091722] border border-teal-400/20 rounded-sm hover:border-teal-300/45 transition-colors whitespace-nowrap shrink-0"
            >
              <Menu className="w-3.5 h-3.5" />
              メニュー
            </button>
          </div>
        </header>

        {/* Live urgent alarm strip (shown only when real hazard is active) */}
        {(p.incomingTorpedoCount > 0 || p.crushWarning || p.depthAlert || p.floodingActive || p.sedimentTurbidity > 0.25) && (
          <div className="flex flex-wrap items-center justify-center gap-4 px-4 py-1.5 bg-[#2a0709]/95 border-b border-red-500/50 text-xs text-red-100">
            {p.incomingTorpedoCount > 0 && (
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="w-4 h-4 text-red-300" />
                <span>魚雷接近警報（{p.incomingTorpedoCount}本探知）</span>
                <button
                  type="button"
                  onClick={() => onDeployCM('flare')}
                  className="px-2 py-0.5 bg-amber-400 text-[#191003] font-semibold rounded-sm hover:bg-amber-300"
                >
                  フレア即射出
                </button>
              </div>
            )}
            {p.floodingActive && (
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
                <span>浸水警報 — 排水修理が必要です</span>
                <button
                  type="button"
                  onClick={() => onStartRepair('flooding')}
                  className="px-2 py-0.5 bg-red-400 text-[#190505] font-semibold rounded-sm hover:bg-red-300"
                >
                  止水開始
                </button>
              </div>
            )}
            {p.crushWarning && <span>圧壊深度警告（{Math.round(p.depth)}m）— 直ちに上昇してください</span>}
            {p.depthAlert && <span>海底接近警報（海底クリアランス {p.clearance}m）</span>}
            {p.sedimentTurbidity > 0.25 && <span className="text-amber-200">海底沈殿物による濁り発生中 — 視界・音響精度低下</span>}
          </div>
        )}
      </div>

      {/* Center prompt for interior walk mode only */}
      {snap.viewMode === 'walk' && (
        <div className="flex flex-col items-center justify-center pointer-events-none">
          <div className="w-1.5 h-1.5 border border-teal-200/80 rounded-full" />
          {p.nearbyInteractable ? (
            <button
              type="button"
              onClick={onInteract}
              className="mt-4 pointer-events-auto px-4 py-2 bg-[#05121a]/94 border border-teal-400/60 rounded text-xs text-teal-100 hover:bg-[#0c2432]"
            >
              <span className="font-mono text-teal-300 mr-2">[{formatKeyCode(keyBindings.interact)}]</span>
              <span className="font-semibold">{p.nearbyInteractable.label}</span>
              <span className="mx-2 text-slate-400">·</span>
              <span>{p.nearbyInteractable.hint}</span>
            </button>
          ) : null}
        </div>
      )}

      {/* Subtle collapsible System Damage / Repair Drawer */}
      {damageOpen && (
        <div className="fixed top-14 right-4 z-40 w-80 pointer-events-auto bg-[#061018]/96 border border-teal-400/30 rounded p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-teal-100">艦内系統・修理管制</span>
            <button
              type="button"
              onClick={() => setDamageOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              閉じる
            </button>
          </div>
          <div className="space-y-2">
            {p.systems.map((sys) => {
              const roomName = SUBMARINE_ROOMS.find((r) => r.id === sys.room)?.name ?? '';
              return (
                <div
                  key={sys.key}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-teal-400/12 last:border-b-0 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className={sys.faulted ? 'text-red-300 font-semibold' : 'text-slate-200'}>
                        {sys.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {sys.repairing
                          ? `修理中 ${Math.round(sys.repairProgress)}%`
                          : sys.faulted
                            ? `故障 (${roomName})`
                            : '正常'}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-slate-800 rounded-xs overflow-hidden">
                      <div
                        className={`h-full ${
                          sys.repairing ? 'bg-amber-400' : sys.faulted ? 'bg-red-500' : 'bg-teal-400'
                        }`}
                        style={{ width: `${sys.repairing ? sys.repairProgress : sys.integrity}%` }}
                      />
                    </div>
                  </div>
                  {sys.faulted && !sys.repairing ? (
                    <button
                      type="button"
                      onClick={() => onStartRepair(sys.key)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-amber-400 text-[#181002] rounded-sm hover:bg-amber-300 whitespace-nowrap shrink-0"
                    >
                      修理
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            艦内歩行視点で該当区画にいると修理速度が2倍になります。
          </p>
        </div>
      )}

      {/* Expanded Crew Comms Log Drawer */}
      {logOpen && (
        <div className="fixed bottom-32 left-4 z-40 w-[390px] max-w-[92vw] pointer-events-auto bg-[#061018]/96 border border-teal-400/30 rounded p-3">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-teal-400/15">
            <span className="text-xs font-semibold text-teal-100">乗組員報告ログ</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onRequestReport}
                className="text-[11px] text-teal-300 hover:text-teal-200"
              >
                全区画点呼
              </button>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                閉じる
              </button>
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto space-y-2 text-xs">
            {snap.messages.map((m) => (
              <div key={m.id} className="leading-snug border-b border-white/6 pb-1.5 last:border-b-0">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-mono text-slate-500 tabular-nums">{formatClock(m.timestamp)}</span>
                  <span
                    className={
                      m.priority === 'urgent'
                        ? 'text-red-300 font-semibold'
                        : m.priority === 'warning'
                          ? 'text-amber-300 font-medium'
                          : 'text-teal-300 font-medium'
                    }
                  >
                    {m.roleName}
                  </span>
                  {m.whispered ? <span className="text-rose-300/80">静粛</span> : null}
                </div>
                <div className={m.whispered ? 'text-slate-300/85 mt-0.5' : 'text-slate-100 mt-0.5'}>{m.text}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BOTTOM AREA: Walk compartment bar + Latest crew radio line + Unified collapsible bottom dock */}
      <div className="w-full flex flex-col items-center px-3 pb-2.5 gap-1.5 pointer-events-none">
        {/* 8-Compartment jumper strip in Walk mode */}
        {snap.viewMode === 'walk' && (
          <div className="pointer-events-auto flex items-center gap-1 px-2 py-1 bg-[#050d14]/94 border border-teal-400/24 rounded max-w-[96vw] overflow-x-auto">
            {SUBMARINE_ROOMS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onTeleportRoom(r.id)}
                className={`px-2.5 py-1 text-[11px] rounded-sm whitespace-nowrap shrink-0 transition-colors ${
                  p.currentRoom === r.id
                    ? 'bg-teal-400 text-[#031215] font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        )}

        {/* Single-line live crew speech caption tucked right above dock */}
        {latestMsg && in3D && !dockCollapsed && (
          <div className="w-full max-w-[1060px] flex items-center justify-between gap-3 px-3.5 py-1.5 bg-[#050d14]/90 border border-teal-400/20 rounded pointer-events-auto text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`font-semibold whitespace-nowrap shrink-0 ${
                  latestMsg.priority === 'urgent'
                    ? 'text-red-300'
                    : latestMsg.priority === 'warning'
                      ? 'text-amber-300'
                      : p.silentRunning
                        ? 'text-rose-300'
                        : 'text-teal-300'
                }`}
              >
                {latestMsg.roleName}
              </span>
              <span aria-hidden="true" className="text-slate-500">/</span>
              <span className="text-slate-100 truncate">{latestMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-teal-200/80 hover:text-white whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              履歴
            </button>
          </div>
        )}

        {/* Collapse/expand HUD handle */}
        <button
          type="button"
          onClick={onToggleDock}
          className={`pointer-events-auto inline-flex items-center gap-1 px-3 py-0.5 text-[11px] text-slate-300 hover:text-white ${primarySurface} border ${borderTone} rounded-t`}
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {dockCollapsed ? '計器パネル展開' : '計器パネル格納'}
        </button>

        {/* Unified Bottom Instrument & Quick Command Dock */}
        {!dockCollapsed && (
          <div
            className={`pointer-events-auto w-full max-w-[1260px] ${primarySurface} border ${borderTone} rounded px-3.5 py-2.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
              {/* Speed & Telegraph */}
              <div className="flex items-center gap-2">
                <div>
                  <div className="text-[10px] text-slate-400">速度 / {p.throttleLabel}</div>
                  <div className="font-mono text-base font-semibold text-teal-200 tabular-nums leading-tight">
                    {p.speedKnots.toFixed(1)} <span className="text-[11px] font-normal text-slate-400">kt</span>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onAdjustThrottle(-1)}
                    className="w-7 h-7 text-xs font-mono bg-[#0b1b26] border border-teal-400/20 rounded-sm text-slate-200 hover:bg-[#122b3c]"
                    title="減速"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={onAllStop}
                    className="px-1.5 h-7 text-[10px] bg-[#0b1b26] border border-teal-400/20 rounded-sm text-slate-200 hover:bg-[#122b3c]"
                    title="停止"
                  >
                    停
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustThrottle(1)}
                    className="w-7 h-7 text-xs font-mono bg-[#0b1b26] border border-teal-400/20 rounded-sm text-slate-200 hover:bg-[#122b3c]"
                    title="増速"
                  >
                    ＋
                  </button>
                </div>
              </div>

              {/* Depth & Quick Trim */}
              <div className="flex items-center gap-2">
                <div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    深度 / 海底 {p.seabedDepth}m
                  </div>
                  <div
                    className={`font-mono text-base font-semibold tabular-nums leading-tight ${
                      p.crushWarning ? 'text-red-400' : 'text-teal-200'
                    }`}
                  >
                    {Math.round(p.depth)} <span className="text-[11px] font-normal text-slate-400">m</span>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onSetTargetDepth(Math.max(0, Math.round(p.depth) - 20))}
                    className="px-2 h-7 text-[11px] bg-[#0b1b26] border border-teal-400/20 rounded-sm text-slate-200 hover:bg-[#122b3c]"
                  >
                    浮上
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetTargetDepth(Math.min(320, Math.round(p.depth) + 25))}
                    className="px-2 h-7 text-[11px] bg-[#0b1b26] border border-teal-400/20 rounded-sm text-slate-200 hover:bg-[#122b3c]"
                  >
                    潜航
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerEmergencyBlow}
                    disabled={p.emergencyBlowCooldown > 0}
                    className={`px-2 h-7 text-[11px] rounded-sm border whitespace-nowrap ${
                      p.emergencyBlowCooldown > 0
                        ? 'bg-slate-900 border-slate-700 text-slate-500'
                        : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/35'
                    }`}
                  >
                    {p.emergencyBlowCooldown > 0 ? `緊急 ${p.emergencyBlowCooldown}s` : '緊急浮上'}
                  </button>
                </div>
              </div>

              {/* Heading, Hull, Power, Fuel */}
              <div className="flex items-center gap-4 text-xs tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-400">方位</div>
                  <div className="font-mono text-sm font-semibold text-slate-100">
                    {String(p.heading).padStart(3, '0')}°
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">耐久度</div>
                  <div className={`font-mono text-sm font-semibold ${p.hull < 40 ? 'text-red-400' : 'text-emerald-300'}`}>
                    {p.hull}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">{p.snorkeling ? '電力(充電)' : '電力'}</div>
                  <div className={`font-mono text-sm font-semibold ${p.power < 25 ? 'text-amber-300' : 'text-sky-300'}`}>
                    {p.power}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">燃料</div>
                  <div className={`font-mono text-sm font-semibold ${p.fuel < 20 ? 'text-amber-300' : 'text-slate-100'}`}>
                    {p.fuel}%
                  </div>
                </div>
              </div>

              {/* Noise Meter & Silent Running */}
              <div className="flex items-center gap-2">
                <div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    騒音 / 警戒:{AI_STATE_LABELS[p.highestEnemyAlert]}
                  </div>
                  <div
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      p.noiseDb >= 92 ? 'text-red-400' : p.noiseDb >= 68 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {p.noiseDb} dB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleSilent}
                  className={`inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium rounded-sm border whitespace-nowrap ${
                    p.silentRunning
                      ? 'bg-rose-500/85 border-rose-300 text-white'
                      : 'bg-[#0b1b26] border-teal-400/20 text-slate-200 hover:bg-[#122b3c]'
                  }`}
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  静粛
                </button>
              </div>

              {/* Sonar Ping */}
              <button
                type="button"
                onClick={onTriggerPing}
                disabled={p.silentRunning || p.pingCooldown > 0}
                className={`inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium rounded-sm border whitespace-nowrap tabular-nums ${
                  p.silentRunning || p.pingCooldown > 0
                    ? 'bg-slate-900 border-slate-700 text-slate-500'
                    : 'bg-teal-500/20 border-teal-400/50 text-teal-200 hover:bg-teal-500/35'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {p.pingCooldown > 0
                  ? `PING ${p.pingCooldown.toFixed(0)}s`
                  : p.sonarMode === 'active'
                    ? 'アクティブPING'
                    : 'パッシブ / PING'}
              </button>

              {/* Ordnance & Countermeasures */}
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <button
                  type="button"
                  onClick={() => onSetView('torpedo')}
                  className="px-2 py-1 text-left bg-[#0b1b26] border border-teal-400/20 rounded-sm hover:border-teal-300/45 whitespace-nowrap"
                >
                  <span className="text-[10px] text-slate-400 block">魚雷 / ミサイル</span>
                  <span className="font-mono text-xs text-teal-200">
                    {totalTorpedoes} / {totalMissiles}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeployCM('flare')}
                  disabled={p.ammo.flare <= 0 || p.flareCooldown > 0}
                  className={`px-2 py-1 text-left rounded-sm border whitespace-nowrap ${
                    p.ammo.flare <= 0 || p.flareCooldown > 0
                      ? 'bg-slate-900 border-slate-700 text-slate-500'
                      : 'bg-amber-500/18 border-amber-400/45 text-amber-200 hover:bg-amber-500/30'
                  }`}
                >
                  <span className="text-[10px] block">フレア</span>
                  <span className="font-mono text-xs">{p.ammo.flare}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeployCM('chaff')}
                  disabled={p.ammo.chaff <= 0 || p.chaffCooldown > 0}
                  className={`px-2 py-1 text-left rounded-sm border whitespace-nowrap ${
                    p.ammo.chaff <= 0 || p.chaffCooldown > 0
                      ? 'bg-slate-900 border-slate-700 text-slate-500'
                      : 'bg-sky-500/18 border-sky-400/45 text-sky-200 hover:bg-sky-500/30'
                  }`}
                >
                  <span className="text-[10px] block">チャフ</span>
                  <span className="font-mono text-xs">{p.ammo.chaff}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
