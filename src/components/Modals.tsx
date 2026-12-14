import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CAMPAIGN_MISSIONS } from '../data/missions';
import {
  ACTION_KEY_LABELS,
  ActionKey,
  DEFAULT_KEY_BINDINGS,
  GameSettings,
  MissionStats,
  WEATHER_LABELS,
  WeatherType,
} from '../types/game';
import { formatKeyCode } from '../utils/storage';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetSave: () => void;
  onClose: () => void;
}

const ACTION_KEYS = Object.keys(ACTION_KEY_LABELS) as ActionKey[];

export function SettingsModal({ settings, onChange, onResetSave, onClose }: SettingsModalProps) {
  const [tab, setTab] = useState<'controls' | 'audio'>('controls');
  const [listeningAction, setListeningAction] = useState<ActionKey | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!listeningAction) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onChange({
        ...settings,
        keyBindings: {
          ...settings.keyBindings,
          [listeningAction]: e.code,
        },
      });
      setListeningAction(null);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [listeningAction, onChange, settings]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02070c]/86">
      <div className="w-full max-w-2xl bg-[#07131c] border border-teal-400/30 rounded flex flex-col max-h-[86vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-teal-400/18">
          <h2 className="text-base font-semibold text-teal-100">操作・音響設定</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-1" aria-label="閉じる">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 flex items-center justify-between border-b border-teal-400/15">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('controls')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                tab === 'controls' ? 'border-teal-400 text-teal-200' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              キー割り当て
            </button>
            <button
              type="button"
              onClick={() => setTab('audio')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                tab === 'audio' ? 'border-teal-400 text-teal-200' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              音響・マウス・データ
            </button>
          </div>
          {tab === 'controls' && (
            <button
              type="button"
              onClick={() => onChange({ ...settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } })}
              className="inline-flex items-center gap-1.5 pb-2 text-xs text-slate-300 hover:text-teal-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              初期キーに戻す
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'controls' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
              {ACTION_KEYS.map((act) => {
                const waiting = listeningAction === act;
                return (
                  <div
                    key={act}
                    className="flex items-center justify-between py-2 border-b border-white/8 text-xs gap-2"
                  >
                    <span className="text-slate-200">{ACTION_KEY_LABELS[act]}</span>
                    <button
                      type="button"
                      onClick={() => setListeningAction(waiting ? null : act)}
                      className={`min-w-[82px] px-3 py-1 font-mono text-xs rounded-sm border transition-colors ${
                        waiting
                          ? 'bg-teal-400 text-[#031215] border-teal-200 font-semibold'
                          : 'bg-[#0b1d29] text-teal-200 border-teal-400/25 hover:border-teal-300'
                      }`}
                    >
                      {waiting ? 'キー入力...' : formatKeyCode(settings.keyBindings[act])}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-5 text-xs">
              {(
                [
                  ['masterVolume', 'マスター音量'],
                  ['sfxVolume', '効果音 (ソナー・発射・警報)'],
                  ['ambientVolume', '環境音 (エンジン・水中・雨)'],
                  ['voiceVolume', '乗組員読み上げ音量'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block">
                  <div className="flex justify-between text-slate-200 mb-1.5">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums text-teal-200">{Math.round(settings[field] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings[field]}
                    onChange={(e) => onChange({ ...settings, [field]: Number(e.target.value) })}
                    className="w-full accent-teal-400"
                  />
                </label>
              ))}

              <label className="flex items-center justify-between py-2 border-t border-white/10">
                <div>
                  <div className="text-slate-100 font-medium">乗組員報告の音声読み上げ (Web Speech)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    オンにするとブラウザの日本語合成音声で無線報告を読み上げます。
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.voiceEnabled}
                  onChange={(e) => onChange({ ...settings, voiceEnabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-400"
                />
              </label>

              <label className="block pt-2 border-t border-white/10">
                <div className="flex justify-between text-slate-200 mb-1.5">
                  <span>マウス視点感度</span>
                  <span className="font-mono tabular-nums text-teal-200">{settings.mouseSensitivity.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.1}
                  value={settings.mouseSensitivity}
                  onChange={(e) => onChange({ ...settings, mouseSensitivity: Number(e.target.value) })}
                  className="w-full accent-teal-400"
                />
              </label>

              <div className="pt-4 border-t border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium">任務進行データの初期化</div>
                  <div className="text-[11px] text-slate-400">達成済み任務と累計戦績を削除します。</div>
                </div>
                {confirmReset ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetSave();
                        setConfirmReset(false);
                      }}
                      className="px-3 py-1.5 bg-red-500 text-white font-semibold rounded-sm hover:bg-red-400"
                    >
                      初期化を実行
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-1.5 bg-slate-800 text-slate-200 rounded-sm"
                    >
                      キャンセル
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-3 py-1.5 border border-red-400/45 text-red-200 rounded-sm hover:bg-red-500/20"
                  >
                    データ初期化
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-teal-400/18 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

interface PauseModalProps {
  missionTitle: string;
  weather: WeatherType;
  timeOfDay: number;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnTitle: () => void;
  onSetWeather: (w: WeatherType) => void;
  onSetTimeOfDay: (h: number) => void;
  onRequestReport: () => void;
}

const WEATHERS: WeatherType[] = ['clear', 'fog', 'rain', 'storm'];
const TIMES = [
  { label: '朝 (06:00)', hour: 6.2 },
  { label: '昼 (12:00)', hour: 12.0 },
  { label: '夕 (17:40)', hour: 17.65 },
  { label: '夜 (23:00)', hour: 23.0 },
];

export function PauseModal({
  missionTitle,
  weather,
  timeOfDay,
  onResume,
  onRestart,
  onOpenSettings,
  onReturnTitle,
  onSetWeather,
  onSetTimeOfDay,
  onRequestReport,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02070c]/82">
      <div className="w-full max-w-md bg-[#07131c] border border-teal-400/30 rounded p-6 space-y-5">
        <div>
          <div className="text-xs text-teal-300/80">一時停止</div>
          <h2 className="text-xl font-semibold text-[#e8f6f4] mt-0.5">{missionTitle}</h2>
        </div>

        <div className="space-y-3 pt-2 border-t border-teal-400/15 text-xs">
          <div>
            <div className="text-slate-400 mb-1.5">海上天候の変更</div>
            <div className="grid grid-cols-4 gap-1.5">
              {WEATHERS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onSetWeather(w)}
                  className={`py-1.5 rounded-sm border transition-colors ${
                    weather === w
                      ? 'bg-teal-400 text-[#031215] border-teal-300 font-semibold'
                      : 'bg-[#0b1d29] text-slate-200 border-teal-400/20 hover:bg-[#122c3d]'
                  }`}
                >
                  {WEATHER_LABELS[w]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-slate-400 mb-1.5 tabular-nums">
              <span>時間帯の変更</span>
              <span className="font-mono text-teal-200">
                {String(Math.floor(timeOfDay)).padStart(2, '0')}:{String(Math.floor((timeOfDay % 1) * 60)).padStart(2, '0')}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {TIMES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => onSetTimeOfDay(t.hour)}
                  className="py-1.5 px-1 rounded-sm bg-[#0b1d29] text-slate-200 border border-teal-400/20 hover:bg-[#122c3d] text-[11px]"
                >
                  {t.label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t border-teal-400/15 text-sm">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300"
          >
            作戦を再開する
          </button>
          <button
            type="button"
            onClick={() => {
              onRequestReport();
              onResume();
            }}
            className="w-full py-2 text-xs font-medium bg-[#0b1d29] text-teal-100 border border-teal-400/25 rounded-sm hover:bg-[#132f42]"
          >
            全区画に状況報告を要請
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2 text-xs font-medium bg-[#0b1d29] text-slate-200 border border-teal-400/20 rounded-sm hover:bg-[#132f42]"
          >
            操作・音響設定
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2 text-xs font-medium bg-[#0b1d29] text-slate-200 border border-teal-400/20 rounded-sm hover:bg-[#132f42]"
          >
            任務を最初からやり直す
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2 text-xs font-medium text-red-200 border border-red-400/30 rounded-sm hover:bg-red-500/20"
          >
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultModalProps {
  victory: boolean;
  missionId: string;
  missionTitle: string;
  stats: MissionStats;
  onNextMission: (id: string) => void;
  onRetry: () => void;
  onReturnTitle: () => void;
}

export function ResultModal({
  victory,
  missionId,
  missionTitle,
  stats,
  onNextMission,
  onRetry,
  onReturnTitle,
}: ResultModalProps) {
  const curIdx = CAMPAIGN_MISSIONS.findIndex((m) => m.id === missionId);
  const nextMission = victory && curIdx >= 0 && curIdx < CAMPAIGN_MISSIONS.length - 1 ? CAMPAIGN_MISSIONS[curIdx + 1] : null;
  const mins = Math.floor(stats.elapsedSec / 60);
  const secs = Math.floor(stats.elapsedSec % 60);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02070c]/88">
      <div
        className={`w-full max-w-lg bg-[#07131c] border rounded p-7 ${
          victory ? 'border-teal-400/45' : 'border-red-500/50'
        }`}
      >
        <div className={`text-xs font-semibold ${victory ? 'text-teal-300' : 'text-red-300'}`}>
          {victory ? '任務達成' : '任務失敗'} · {missionTitle}
        </div>
        <h2
          className="text-2xl font-semibold text-white mt-1"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {victory ? 'MISSION COMPLETE' : 'MISSION FAILED'}
        </h2>
        <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">{stats.reason}</p>

        <div className="mt-5 grid grid-cols-3 gap-3 py-4 border-y border-teal-400/16 text-xs tabular-nums">
          <div>
            <div className="text-slate-400">作戦時間</div>
            <div className="font-mono text-base text-white mt-0.5">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </div>
          </div>
          <div>
            <div className="text-slate-400">撃破艦艇</div>
            <div className="font-mono text-base text-white mt-0.5">{stats.enemiesSunk} 隻</div>
          </div>
          <div>
            <div className="text-slate-400">識別完了</div>
            <div className="font-mono text-base text-white mt-0.5">{stats.contactsClassified} 件</div>
          </div>
          <div>
            <div className="text-slate-400">調査沈没船</div>
            <div className="font-mono text-base text-white mt-0.5">{stats.wrecksInspected} 隻</div>
          </div>
          <div>
            <div className="text-slate-400">航行距離</div>
            <div className="font-mono text-base text-white mt-0.5">{stats.distanceKm.toFixed(2)} km</div>
          </div>
          <div>
            <div className="text-slate-400">発射兵装</div>
            <div className="font-mono text-base text-white mt-0.5">
              魚雷{stats.torpedoesFired} / 誘導弾{stats.missilesFired}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {nextMission && (
            <button
              type="button"
              onClick={() => onNextMission(nextMission.id)}
              className="px-5 py-2.5 text-xs font-semibold bg-teal-400 text-[#031215] rounded-sm hover:bg-teal-300"
            >
              次の任務へ: {nextMission.title}
            </button>
          )}
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2.5 text-xs font-medium bg-[#0b1d29] text-teal-100 border border-teal-400/25 rounded-sm hover:bg-[#132f42]"
          >
            再挑戦
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 text-xs font-medium text-slate-300 border border-white/15 rounded-sm hover:text-white"
          >
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}
