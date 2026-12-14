import { useState } from 'react';
import { Check, Play, Settings } from 'lucide-react';
import { CAMPAIGN_MISSIONS, getModePreset } from '../data/missions';
import { GameMode, SaveData, WEATHER_LABELS } from '../types/game';

interface TitleScreenProps {
  saveData: SaveData;
  onStartMission: (missionId: string) => void;
  onOpenSettings: () => void;
}

const MODES: Array<{ id: GameMode; label: string; summary: string }> = [
  { id: 'campaign', label: 'キャンペーン', summary: '全7任務の作戦行動を順次遂行し、記録を保存します。' },
  { id: 'free', label: 'フリーモード', summary: '広大な海洋を自由に航行し、天候変更や艦内探索を楽しめます。' },
  { id: 'combat', label: '戦闘モード', summary: '全6艦種の敵艦隊が集結する海域で実戦交戦を行います。' },
  { id: 'explore', label: '探索モード', summary: '沈没船4隻・深海海溝・クジラ・魚群を巡る平和的調査。' },
];

export function TitleScreen({ saveData, onStartMission, onOpenSettings }: TitleScreenProps) {
  const [mode, setMode] = useState<GameMode>('campaign');
  const [selectedMissionId, setSelectedMissionId] = useState<string>(
    CAMPAIGN_MISSIONS.some((m) => m.id === saveData.lastMissionId) ? saveData.lastMissionId : 'm01',
  );

  const activeMission =
    mode === 'campaign'
      ? (CAMPAIGN_MISSIONS.find((m) => m.id === selectedMissionId) ?? CAMPAIGN_MISSIONS[0])
      : getModePreset(mode);

  const clearedCount = CAMPAIGN_MISSIONS.filter((m) => saveData.completedMissionIds.includes(m.id)).length;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none bg-gradient-to-r from-[#03090f]/92 via-[#040d15]/52 to-transparent">
      {/* Subtle top row */}
      <div className="flex items-center justify-between pointer-events-auto">
        <div className="text-xs tracking-wider text-teal-200/75 tabular-nums">
          SS-901 · 達成任務 {clearedCount}/{CAMPAIGN_MISSIONS.length} · 撃破 {saveData.totalSunk}隻 · 総航行{' '}
          {saveData.totalDistanceKm.toFixed(1)}km
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-teal-100 bg-[#07131c]/90 border border-teal-400/25 rounded hover:bg-[#0d2230] hover:border-teal-300/50 transition-colors whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          操作・音響設定
        </button>
      </div>

      {/* Left-anchored mission command column leaving the live 3D submarine silhouette gleaming to the right */}
      <div className="w-full max-w-[490px] pointer-events-auto my-auto">
        <h1
          className="font-semibold tracking-[0.14em] text-[#e8f6f4] leading-none"
          style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(2.5rem, 4.8vw, 4.1rem)' }}
        >
          PROJECT ABYSS
        </h1>
        <p className="mt-3 text-sm text-teal-100/75 leading-relaxed">
          現代型大型潜水艦の艦長として、ソナー探知・静粛航行・魚雷およびミサイル戦・艦内移動・故障修理を指揮する3D潜水艦シミュレーション。
        </p>

        {/* 4 Game mode selector buttons */}
        <div className="mt-6 grid grid-cols-4 gap-1 p-1 bg-[#050e15]/95 border border-teal-400/20 rounded">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-2 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap truncate ${
                mode === m.id
                  ? 'bg-teal-500 text-[#031215] font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#0b1c28]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Campaign mission picker */}
        {mode === 'campaign' ? (
          <div className="mt-3 max-h-[210px] overflow-y-auto bg-[#050e15]/92 border border-teal-400/20 rounded divide-y divide-teal-400/12">
            {CAMPAIGN_MISSIONS.map((m) => {
              const selected = m.id === activeMission.id;
              const cleared = saveData.completedMissionIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMissionId(m.id)}
                  className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'bg-teal-500/16 text-white' : 'text-slate-300 hover:bg-[#0b1b26]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-teal-300 tabular-nums">{m.number}</span>
                      <span aria-hidden="true" className="text-slate-500">·</span>
                      <span className="font-medium text-[#e6f4f2] truncate">{m.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">{m.subtitle}</div>
                  </div>
                  {cleared ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 whitespace-nowrap shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      達成
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 px-4 py-3 bg-[#050e15]/92 border border-teal-400/20 rounded text-xs text-slate-300">
            {MODES.find((m) => m.id === mode)?.summary}
          </div>
        )}

        {/* Active briefing summary */}
        <div className="mt-3 px-4 py-3.5 bg-[#061119]/92 border border-teal-400/20 rounded">
          <div className="flex items-center justify-between gap-2 text-xs text-teal-200/80">
            <span className="font-semibold text-[#eaf7f5]">{activeMission.title}</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-300">
              {WEATHER_LABELS[activeMission.weather]} · {String(Math.floor(activeMission.timeOfDay)).padStart(2, '0')}:
              {String(Math.floor((activeMission.timeOfDay % 1) * 60)).padStart(2, '0')} · 深度{activeMission.playerStart.depth}m
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-300 leading-relaxed">{activeMission.briefing}</p>
        </div>

        {/* Single dominant primary CTA */}
        <div className="mt-5 flex items-center gap-4">
          <button
            type="button"
            onClick={() => onStartMission(activeMission.id)}
            className="inline-flex items-center justify-center gap-2.5 px-7 py-3 text-sm font-semibold text-[#031215] bg-teal-400 hover:bg-teal-300 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            出撃する
          </button>
          <span className="text-xs text-slate-300/80">
            WASD 操艦 / R・F 深度 / 1〜7 視点切替 / Esc メニュー
          </span>
        </div>
      </div>

      {/* Bottom breathing spacer */}
      <div className="h-2" />
    </div>
  );
}
