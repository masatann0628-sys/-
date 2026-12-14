import { DEFAULT_KEY_BINDINGS, DEFAULT_SETTINGS, GameSettings, SaveData } from '../types/game';

const STORAGE_KEY = 'project_abyss_save_v1';

export function getDefaultSaveData(): SaveData {
  return {
    completedMissionIds: [],
    lastMissionId: 'm01',
    totalSunk: 0,
    totalWrecksFound: 0,
    totalDistanceKm: 0,
    settings: {
      ...DEFAULT_SETTINGS,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
    },
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = getDefaultSaveData();
    return {
      completedMissionIds: Array.isArray(parsed.completedMissionIds)
        ? parsed.completedMissionIds.filter((v): v is string => typeof v === 'string')
        : [],
      lastMissionId: typeof parsed.lastMissionId === 'string' ? parsed.lastMissionId : defaults.lastMissionId,
      totalSunk: typeof parsed.totalSunk === 'number' ? parsed.totalSunk : 0,
      totalWrecksFound: typeof parsed.totalWrecksFound === 'number' ? parsed.totalWrecksFound : 0,
      totalDistanceKm: typeof parsed.totalDistanceKm === 'number' ? parsed.totalDistanceKm : 0,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        keyBindings: {
          ...DEFAULT_KEY_BINDINGS,
          ...(parsed.settings?.keyBindings ?? {}),
        },
      },
    };
  } catch {
    return getDefaultSaveData();
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restriction failures gracefully
  }
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return 'Alt';
    case 'Escape':
      return 'Esc';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Tab':
      return 'Tab';
    case 'Enter':
      return 'Enter';
    default:
      return code;
  }
}

export function matchesBinding(eventCode: string, bindingCode: string): boolean {
  if (eventCode === bindingCode) return true;
  if (bindingCode === 'ShiftLeft' && eventCode === 'ShiftRight') return true;
  if (bindingCode === 'ShiftRight' && eventCode === 'ShiftLeft') return true;
  if (bindingCode === 'ControlLeft' && eventCode === 'ControlRight') return true;
  return false;
}

export function mergeSettings(prev: GameSettings, patch: Partial<GameSettings>): GameSettings {
  return {
    ...prev,
    ...patch,
    keyBindings: patch.keyBindings ? { ...prev.keyBindings, ...patch.keyBindings } : prev.keyBindings,
  };
}
