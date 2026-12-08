import { useEffect, useState } from 'react';
import { BottomNavBar } from './components/BottomNavBar';
import { FieldToolsDrawer } from './components/FieldToolsDrawer';
import { ProjectSwitcherModal } from './components/ProjectSwitcherModal';
import { TopAppBar } from './components/TopAppBar';
import { SurveyTab } from './components/tab1_survey/SurveyTab';
import { VlsmTab } from './components/tab2_vlsm/VlsmTab';
import { CliTab } from './components/tab3_cli/CliTab';
import { BomTab } from './components/tab4_bom/BomTab';
import type { TabId } from './domain/models';
import { useFieldHardware } from './hooks/useFieldHardware';
import { useNetDesignStore } from './hooks/useNetDesignStore';

export default function App() {
  const { ready, error, snapshot, repository } = useNetDesignStore();
  const [activeTab, setActiveTab] = useState<TabId>('survey');
  const [projectSwitcherOpen, setProjectSwitcherOpen] = useState(false);
  const [fieldToolsOpen, setFieldToolsOpen] = useState(false);

  const hardware = useFieldHardware(snapshot.themeMode);

  // Auto-fill observed connection type in Tab 1 once when a project has none recorded yet
  useEffect(() => {
    if (!ready || !snapshot.activeProject) return;
    if ((snapshot.activeProject.observedConnectionType ?? '').trim().length > 0) return;
    if (hardware.networkDisplay.observedConnectionType) {
      repository.updateActiveProject({
        observedConnectionType: hardware.networkDisplay.observedConnectionType,
      });
    }
  }, [
    ready,
    snapshot.activeProject?.id,
    snapshot.activeProject?.observedConnectionType,
    hardware.networkDisplay.observedConnectionType,
    repository,
  ]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B1120] p-6">
        <div className="max-w-md rounded-2xl border border-red-500/30 bg-white dark:bg-[#111C31] p-6 text-center">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Local Database Error
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B1120] p-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-sky-500" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            Initializing local SQLite workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <TopAppBar
        activeProject={snapshot.activeProject}
        projectCount={snapshot.projects.length}
        themeMode={snapshot.themeMode}
        isOnline={hardware.networkDiagnostic.online}
        networkDisplay={hardware.networkDisplay}
        wakeLockEnabled={hardware.wakeLockEnabled}
        onOpenProjectSwitcher={() => setProjectSwitcherOpen(true)}
        onOpenFieldTools={() => setFieldToolsOpen(true)}
        onToggleTheme={() => repository.toggleThemeMode()}
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        {activeTab === 'survey' ? (
          <SurveyTab
            project={snapshot.activeProject}
            departments={snapshot.departments}
            sitePhotos={snapshot.sitePhotos}
            audioMemos={snapshot.audioMemos}
            compassBearings={snapshot.compassBearings}
            networkDisplay={hardware.networkDisplay}
            onRefreshNetwork={hardware.refreshNetworkDiagnostic}
            onUpdateProject={(patch) => repository.updateActiveProject(patch)}
            onAddDepartment={(draft) => repository.addDepartment(draft)}
            onUpdateDepartment={(id, draft) => repository.updateDepartment(id, draft)}
            onUpdateDepartmentGps={(id, gps) => repository.updateDepartmentGps(id, gps)}
            onDeleteDepartment={(id) => repository.deleteDepartment(id)}
            onMoveDepartment={(id, dir) => repository.moveDepartment(id, dir)}
            onAddSitePhoto={(payload) => repository.addSitePhoto(payload)}
            onDeleteSitePhoto={(id) => repository.deleteSitePhoto(id)}
            onAddAudioMemo={(payload) => repository.addAudioMemo(payload)}
            onDeleteAudioMemo={(id) => repository.deleteAudioMemo(id)}
            onCreateBlankProject={() => repository.createBlankProject()}
            onLoadSample={() => repository.loadHararBrewerySample()}
          />
        ) : activeTab === 'vlsm' ? (
          <VlsmTab
            project={snapshot.activeProject}
            departments={snapshot.departments}
            vlsmConfig={snapshot.vlsmConfig}
            onUpdateVlsmConfig={(patch) => repository.updateVlsmConfig(patch)}
            onGoToSurvey={() => setActiveTab('survey')}
            onOpenProjectSwitcher={() => setProjectSwitcherOpen(true)}
          />
        ) : activeTab === 'cli' ? (
          <CliTab
            project={snapshot.activeProject}
            departments={snapshot.departments}
            vlsmAllocations={snapshot.vlsmAllocations}
            vlsmConfig={snapshot.vlsmConfig}
            cliOptions={snapshot.cliOptions}
            wakeLockEnabled={hardware.wakeLockEnabled}
            onToggleWakeLock={() => void hardware.toggleWakeLock()}
            onOpenFieldTools={() => setFieldToolsOpen(true)}
            onUpdateCliOptions={(patch) => repository.updateCliOptions(patch)}
            onGoToVlsm={() => setActiveTab('vlsm')}
            onOpenProjectSwitcher={() => setProjectSwitcherOpen(true)}
          />
        ) : (
          <BomTab
            project={snapshot.activeProject}
            departments={snapshot.departments}
            sitePhotos={snapshot.sitePhotos}
            audioMemos={snapshot.audioMemos}
            compassBearings={snapshot.compassBearings}
            vlsmConfig={snapshot.vlsmConfig}
            vlsmAllocations={snapshot.vlsmAllocations}
            cliOptions={snapshot.cliOptions}
            bomItems={snapshot.bomItems}
            onUpdateProject={(patch) => repository.updateActiveProject(patch)}
            onRecalculateBom={() => repository.recalculateBomFromSurvey()}
            onAddBomItem={(draft) => repository.addCustomBomItem(draft)}
            onUpdateBomItem={(id, patch) => repository.updateBomItem(id, patch)}
            onDeleteBomItem={(id) => repository.deleteBomItem(id)}
            onImportBackup={(backup) => repository.importProjectBackup(backup)}
            onOpenProjectSwitcher={() => setProjectSwitcherOpen(true)}
          />
        )}
      </main>

      <BottomNavBar activeTab={activeTab} onSelectTab={setActiveTab} />

      <ProjectSwitcherModal
        isOpen={projectSwitcherOpen}
        projects={snapshot.projects}
        activeProjectId={snapshot.activeProjectId}
        onClose={() => setProjectSwitcherOpen(false)}
        onSelectProject={(id) => repository.selectProject(id)}
        onCreateProject={(name) => repository.createBlankProject(name)}
        onDuplicateProject={(id) => repository.duplicateProject(id)}
        onDeleteProject={(id) => repository.deleteProject(id)}
        onLoadSample={() => repository.loadHararBrewerySample()}
      />

      <FieldToolsDrawer
        isOpen={fieldToolsOpen}
        activeProject={snapshot.activeProject}
        compassBearings={snapshot.compassBearings}
        networkDiagnostic={hardware.networkDiagnostic}
        networkDisplay={hardware.networkDisplay}
        wakeLockEnabled={hardware.wakeLockEnabled}
        wakeLockActive={hardware.wakeLockActive}
        wakeLockNote={hardware.wakeLockNote}
        closetLightOn={hardware.closetLightOn}
        closetLightTint={hardware.closetLightTint}
        onClose={() => setFieldToolsOpen(false)}
        onAddBearing={(payload) => repository.addCompassBearing(payload)}
        onDeleteBearing={(id) => repository.deleteCompassBearing(id)}
        onToggleWakeLock={() => void hardware.toggleWakeLock()}
        onToggleClosetLight={hardware.toggleClosetLight}
        onChangeClosetLightTint={hardware.setClosetLightTint}
        onRefreshNetwork={hardware.refreshNetworkDiagnostic}
        onApplyObservedConnection={(observed) =>
          repository.updateActiveProject({ observedConnectionType: observed })
        }
      />
    </div>
  );
}
