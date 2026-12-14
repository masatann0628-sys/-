import { Eye } from 'lucide-react';
import { UISnapshot, WEATHER_LABELS } from '../types/game';

interface PeriscopeOverlayProps {
  snap: UISnapshot;
  onSetZoom: (zoom: number) => void;
  onToggleNightVision: () => void;
  onRiseToPeriscopeDepth: () => void;
  onAdjustBearing: (delta: number) => void;
}

const ZOOM_LEVELS = [1, 2.5, 6];

export function PeriscopeOverlay({
  snap,
  onSetZoom,
  onToggleNightVision,
  onRiseToPeriscopeDepth,
  onAdjustBearing,
}: PeriscopeOverlayProps) {
  const p = snap.player;
  const hourStr = `${String(Math.floor(snap.timeOfDay)).padStart(2, '0')}:${String(Math.floor((snap.timeOfDay % 1) * 60)).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center">
      {/* Night-vision optical phosphor wash */}
      {p.periscopeNightVision && (
        <div
          className="fixed inset-0"
          style={{
            background: 'rgba(12, 86, 52, 0.34)',
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* Circular armored optical eyepiece mask */}
      <svg className="fixed inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1000 1000">
        <defs>
          <mask id="periscope-hole">
            <rect width="1000" height="1000" fill="white" />
            <circle cx="500" cy="490" r="355" fill="black" />
          </mask>
        </defs>
        <rect width="1000" height="1000" fill="#020609" mask="url(#periscope-hole)" />
        <circle cx="500" cy="490" r="355" fill="none" stroke="#1e494d" strokeWidth="5" />
        <circle cx="500" cy="490" r="345" fill="none" stroke="rgba(45,212,191,0.35)" strokeWidth="1" />

        {/* Crosshair & stadia rangefinder ticks */}
        <line x1="165" y1="490" x2="835" y2="490" stroke="rgba(94,234,212,0.58)" strokeWidth="1" />
        <line x1="500" y1="155" x2="500" y2="825" stroke="rgba(94,234,212,0.58)" strokeWidth="1" />
        {[-240, -180, -120, -60, 60, 120, 180, 240].map((dx) => (
          <line
            key={dx}
            x1={500 + dx}
            y1={dx % 120 === 0 ? 476 : 483}
            x2={500 + dx}
            y2={dx % 120 === 0 ? 504 : 497}
            stroke="rgba(94,234,212,0.65)"
            strokeWidth="1"
          />
        ))}
        {[-120, -80, -40, 40, 80, 120].map((dy) => (
          <line
            key={dy}
            x1={dy % 80 === 0 ? 486 : 492}
            y1={490 + dy}
            x2={dy % 80 === 0 ? 514 : 508}
            y2={490 + dy}
            stroke="rgba(94,234,212,0.65)"
            strokeWidth="1"
          />
        ))}
      </svg>

      {/* Top optical compass readout */}
      <div className="fixed top-16 flex flex-col items-center gap-1 text-xs">
        <div className="px-4 py-1 bg-[#040e14]/92 border border-teal-400/35 rounded font-mono tabular-nums text-teal-200">
          方位 {String(p.periscopeBearing).padStart(3, '0')}° · 倍率 {p.periscopeZoom.toFixed(1)}× ·{' '}
          {WEATHER_LABELS[snap.weather]} {hourStr}
        </div>
        {p.periscopeTarget ? (
          <div
            className={`px-3.5 py-1 bg-[#040e14]/94 border rounded text-xs font-mono tabular-nums ${
              p.periscopeTarget.isHostile ? 'border-red-400/60 text-red-200' : 'border-sky-400/60 text-sky-200'
            }`}
          >
            視認: {p.periscopeTarget.name} · 方位 {String(p.periscopeTarget.bearing).padStart(3, '0')}° · 距離{' '}
            {p.periscopeTarget.range}m
          </div>
        ) : null}
      </div>

      {/* Warning if currently submerged deeper than periscope mast length */}
      {!p.periscopeAvailable && (
        <div className="relative z-10 pointer-events-auto text-center px-6 py-4 bg-[#040e14]/94 border border-teal-400/35 rounded">
          <div className="text-sm font-semibold text-teal-100">潜望鏡は水没しています（現在深度 {Math.round(p.depth)}m）</div>
          <p className="mt-1 text-xs text-slate-300">海上の艦艇・陸地・天候を確認するには深度 24m 以浅へ浮上してください。</p>
          <button
            type="button"
            onClick={onRiseToPeriscopeDepth}
            className="mt-3 px-4 py-2 text-xs font-semibold bg-teal-400 text-[#031215] rounded hover:bg-teal-300"
          >
            潜望鏡深度 (14m) へ浮上
          </button>
        </div>
      )}

      {/* Chaff static overlay text cue */}
      {p.chaffInterference > 0.28 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(226,245,255,0.09) 0px, rgba(226,245,255,0.09) 2px, transparent 2px, transparent 7px)',
            opacity: Math.min(0.85, p.chaffInterference),
          }}
        />
      )}

      {/* Compact optical control strip above bottom dock */}
      <div className="fixed bottom-[152px] pointer-events-auto flex items-center gap-2 px-3 py-1.5 bg-[#040e14]/94 border border-teal-400/30 rounded text-xs">
        <button
          type="button"
          onClick={() => onAdjustBearing(-15)}
          className="px-2 py-1 bg-[#0a1c26] hover:bg-[#133040] text-teal-100 rounded-sm font-mono"
        >
          ◀ 15°
        </button>
        {ZOOM_LEVELS.map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => onSetZoom(z)}
            className={`px-2.5 py-1 rounded-sm font-mono tabular-nums ${
              p.periscopeZoom === z ? 'bg-teal-400 text-[#031215] font-semibold' : 'bg-[#0a1c26] text-slate-200 hover:bg-[#133040]'
            }`}
          >
            {z}×
          </button>
        ))}
        <button
          type="button"
          onClick={onToggleNightVision}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm ${
            p.periscopeNightVision ? 'bg-emerald-400 text-[#04150c] font-semibold' : 'bg-[#0a1c26] text-slate-200 hover:bg-[#133040]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          暗視
        </button>
        <button
          type="button"
          onClick={() => onAdjustBearing(15)}
          className="px-2 py-1 bg-[#0a1c26] hover:bg-[#133040] text-teal-100 rounded-sm font-mono"
        >
          15° ▶
        </button>
      </div>
    </div>
  );
}
