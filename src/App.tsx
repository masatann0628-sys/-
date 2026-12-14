import { useCallback, useEffect, useRef, useState } from 'react';
import { SoundEngine } from './audio/soundEngine';
import { MainHUD } from './components/MainHUD';
import { PauseModal, ResultModal, SettingsModal } from './components/Modals';
import { PeriscopeOverlay } from './components/PeriscopeOverlay';
import { SonarConsole } from './components/SonarConsole';
import { TacticalMap } from './components/TacticalMap';
import { TitleScreen } from './components/TitleScreen';
import { TorpedoConsole } from './components/TorpedoConsole';
import { AbyssSimulation } from './engine/simulation';
import { WorldRenderer } from './engine/worldRenderer';
import { GameSettings, MissionStats, SaveData, UISnapshot } from './types/game';
import { getDefaultSaveData, loadSaveData, persistSaveData } from './utils/storage';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const simRef = useRef<AbyssSimulation | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [snap, setSnap] = useState<UISnapshot | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const handleMissionComplete = useCallback((missionId: string, victory: boolean, stats: MissionStats) => {
    setSaveData((prev) => {
      const completed =
        victory && !prev.completedMissionIds.includes(missionId)
          ? [...prev.completedMissionIds, missionId]
          : prev.completedMissionIds;
      const next: SaveData = {
        ...prev,
        completedMissionIds: completed,
        lastMissionId: missionId.startsWith('m0') ? missionId : prev.lastMissionId,
        totalSunk: prev.totalSunk + stats.enemiesSunk,
        totalWrecksFound: prev.totalWrecksFound + stats.wrecksInspected,
        totalDistanceKm: Number((prev.totalDistanceKm + stats.distanceKm).toFixed(2)),
      };
      persistSaveData(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialSave = loadSaveData();
    const sound = new SoundEngine();
    sound.applySettings(initialSave.settings);
    soundRef.current = sound;

    const sim = new AbyssSimulation(sound, handleMissionComplete);
    simRef.current = sim;

    const world = new WorldRenderer({
      container: mount,
      sim,
      sound,
      settings: initialSave.settings,
      onSnapshot: (nextSnap) => setSnap(nextSnap),
      onToggleHud: () => setDockCollapsed((v) => !v),
      onContextError: (msg) => setContextError(msg),
    });
    rendererRef.current = world;

    return () => {
      world.dispose();
      sound.dispose();
      rendererRef.current = null;
      simRef.current = null;
      soundRef.current = null;
    };
  }, [handleMissionComplete]);

  const syncSnap = useCallback(() => {
    if (simRef.current) setSnap(simRef.current.getSnapshot());
  }, []);

  const handleUpdateSettings = useCallback((nextSettings: GameSettings) => {
    soundRef.current?.applySettings(nextSettings);
    rendererRef.current?.updateSettings(nextSettings);
    setSaveData((prev) => {
      const next = { ...prev, settings: nextSettings };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleResetSave = useCallback(() => {
    const fresh = getDefaultSaveData();
    soundRef.current?.applySettings(fresh.settings);
    rendererRef.current?.updateSettings(fresh.settings);
    persistSaveData(fresh);
    setSaveData(fresh);
  }, []);

  const handleStartMission = useCallback(
    (missionId: string) => {
      soundRef.current?.unlock();
      simRef.current?.startMission(missionId);
      setDockCollapsed(false);
      setSettingsOpen(false);
      if (missionId.startsWith('m0')) {
        setSaveData((prev) => {
          const next = { ...prev, lastMissionId: missionId };
          persistSaveData(next);
          return next;
        });
      }
      syncSnap();
    },
    [syncSnap],
  );

  const handleReturnTitle = useCallback(() => {
    simRef.current?.initTitleShowcase();
    setSettingsOpen(false);
    syncSnap();
  }, [syncSnap]);

  const sim = simRef.current;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#04090e]">
      {/* Dedicated isolated WebGL canvas host */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {contextError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040a10] p-6 text-center">
          <div className="max-w-md border border-teal-400/30 bg-[#07131c] rounded p-6">
            <h2 className="text-base font-semibold text-teal-100">PROJECT ABYSS</h2>
            <p className="mt-2 text-xs text-slate-300">{contextError}</p>
          </div>
        </div>
      )}

      {snap && snap.phase === 'title' && (
        <TitleScreen
          saveData={saveData}
          onStartMission={handleStartMission}
          onOpenSettings={() => {
            soundRef.current?.unlock();
            setSettingsOpen(true);
          }}
        />
      )}

      {snap && sim && snap.phase !== 'title' && (
        <>
          {snap.viewMode === 'periscope' && (
            <PeriscopeOverlay
              snap={snap}
              onSetZoom={(z) => {
                sim.setPeriscopeZoom(z);
                syncSnap();
              }}
              onToggleNightVision={() => {
                sim.togglePeriscopeNightVision();
                syncSnap();
              }}
              onRiseToPeriscopeDepth={() => {
                sim.setTargetDepth(14);
                syncSnap();
              }}
              onAdjustBearing={(delta) => {
                sim.adjustPeriscope(delta);
                syncSnap();
              }}
            />
          )}

          {snap.viewMode === 'sonar' && (
            <SonarConsole
              sim={sim}
              snap={snap}
              dockCollapsed={dockCollapsed}
              onSetMode={(m) => {
                sim.setSonarMode(m);
                syncSnap();
              }}
              onTriggerPing={() => {
                sim.triggerActivePing();
                syncSnap();
              }}
              onSelectContact={(id) => {
                sim.selectContact(id);
                syncSnap();
              }}
              onGoToTorpedo={() => {
                sim.setViewMode('torpedo');
                syncSnap();
              }}
            />
          )}

          {snap.viewMode === 'torpedo' && (
            <TorpedoConsole
              sim={sim}
              snap={snap}
              dockCollapsed={dockCollapsed}
              onSelectTorpedoType={(t) => {
                sim.setSelectedTorpedoType(t);
                syncSnap();
              }}
              onSelectMissileType={(t) => {
                sim.setSelectedMissileType(t);
                syncSnap();
              }}
              onFireTorpedo={(type, idx) => {
                sim.fireTorpedo(type, idx);
                syncSnap();
              }}
              onReloadTube={(idx, type) => {
                sim.reloadTubeWithType(idx, type);
                syncSnap();
              }}
              onFireMissile={(type) => {
                sim.fireMissile(type);
                syncSnap();
              }}
              onDeployCM={(kind) => {
                sim.deployCountermeasure(kind);
                syncSnap();
              }}
              onSelectWeapon={(id) => {
                sim.selectWeapon(id);
                syncSnap();
              }}
              onSteerWire={(id, hdg, depth) => {
                sim.steerWireTorpedo(id, hdg, depth);
                syncSnap();
              }}
              onGuideWireToSelected={(id) => {
                sim.guideWireTorpedoToSelected(id);
                syncSnap();
              }}
              onSelfDestruct={(id) => {
                sim.selfDestructTorpedo(id);
                syncSnap();
              }}
              onRiseToMissileDepth={() => {
                sim.setTargetDepth(45);
                syncSnap();
              }}
            />
          )}

          {snap.viewMode === 'tactical' && (
            <TacticalMap
              sim={sim}
              snap={snap}
              dockCollapsed={dockCollapsed}
              onSetAutopilotPoint={(x, z) => {
                sim.setAutopilotPoint(x, z);
                syncSnap();
              }}
              onClearAutopilot={() => {
                sim.clearAutopilot();
                syncSnap();
              }}
              onSelectContact={(id) => {
                sim.selectContact(id);
                syncSnap();
              }}
            />
          )}

          <MainHUD
            snap={snap}
            dockCollapsed={dockCollapsed}
            onToggleDock={() => setDockCollapsed((v) => !v)}
            keyBindings={saveData.settings.keyBindings}
            onSetView={(view) => {
              sim.setViewMode(view);
              syncSnap();
            }}
            onAdjustThrottle={(delta) => {
              sim.adjustThrottle(delta);
              syncSnap();
            }}
            onAllStop={() => {
              sim.allStop();
              syncSnap();
            }}
            onSetTargetDepth={(depth) => {
              sim.setTargetDepth(depth);
              syncSnap();
            }}
            onToggleSilent={() => {
              sim.toggleSilentRunning();
              syncSnap();
            }}
            onTriggerPing={() => {
              sim.triggerActivePing();
              syncSnap();
            }}
            onTriggerEmergencyBlow={() => {
              sim.triggerEmergencyBlow();
              syncSnap();
            }}
            onDeployCM={(kind) => {
              sim.deployCountermeasure(kind);
              syncSnap();
            }}
            onStartRepair={(key) => {
              sim.startRepair(key);
              syncSnap();
            }}
            onTeleportRoom={(room) => {
              sim.teleportToRoom(room);
              syncSnap();
            }}
            onInteract={() => rendererRef.current?.triggerNearbyInteractable()}
            onOpenPause={() => {
              sim.setPhase('paused');
              syncSnap();
            }}
            onRequestReport={() => {
              sim.requestCrewStatusReport();
              syncSnap();
            }}
          />

          {snap.phase === 'paused' && !settingsOpen && (
            <PauseModal
              missionTitle={snap.missionTitle}
              weather={snap.weather}
              timeOfDay={snap.timeOfDay}
              onResume={() => {
                sim.setPhase('playing');
                syncSnap();
              }}
              onRestart={() => handleStartMission(snap.missionId)}
              onOpenSettings={() => setSettingsOpen(true)}
              onReturnTitle={handleReturnTitle}
              onSetWeather={(w) => {
                sim.setWeather(w);
                syncSnap();
              }}
              onSetTimeOfDay={(h) => {
                sim.setTimeOfDay(h);
                syncSnap();
              }}
              onRequestReport={() => {
                sim.requestCrewStatusReport();
                syncSnap();
              }}
            />
          )}

          {(snap.phase === 'victory' || snap.phase === 'defeat') && (
            <ResultModal
              victory={snap.phase === 'victory'}
              missionId={snap.missionId}
              missionTitle={snap.missionTitle}
              stats={snap.stats}
              onNextMission={handleStartMission}
              onRetry={() => handleStartMission(snap.missionId)}
              onReturnTitle={handleReturnTitle}
            />
          )}
        </>
      )}

      {settingsOpen && (
        <SettingsModal
          settings={saveData.settings}
          onChange={handleUpdateSettings}
          onResetSave={handleResetSave}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
