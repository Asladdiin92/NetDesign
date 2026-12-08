import type {
  ActiveWorkspaceSnapshot,
  BomItemDraft,
  BomItemEntity,
  CliOptionsEntity,
  DepartmentDraft,
  PhotoCategory,
  ProjectEntity,
  ThemeMode,
  VlsmConfigEntity,
} from '../domain/models';
import type { NetDesignBackupPayload } from '../domain/projectBackup';
import { NetDesignDatabase } from './database';
import {
  IndexedDbPersistenceAdapter,
  type BinaryPersistenceAdapter,
} from './sqliteStorage';

type Listener = () => void;

const EMPTY_SNAPSHOT: ActiveWorkspaceSnapshot = {
  projects: [],
  activeProjectId: null,
  activeProject: null,
  departments: [],
  sitePhotos: [],
  audioMemos: [],
  compassBearings: [],
  vlsmConfig: null,
  vlsmAllocations: [],
  cliOptions: null,
  bomItems: [],
  themeMode: 'dark',
};

export class NetDesignRepository {
  private db: NetDesignDatabase | null = null;
  private persistence: BinaryPersistenceAdapter;
  private listeners = new Set<Listener>();
  private snapshot: ActiveWorkspaceSnapshot = EMPTY_SNAPSHOT;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private persistChain: Promise<void> = Promise.resolve();

  constructor(persistence: BinaryPersistenceAdapter = new IndexedDbPersistenceAdapter()) {
    this.persistence = persistence;
  }

  isReady(): boolean {
    return this.ready;
  }

  init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.bootstrap();
    }
    return this.initPromise;
  }

  private async bootstrap(): Promise<void> {
    const storedBytes = await this.persistence.load();
    this.db = await NetDesignDatabase.open(storedBytes);

    // Seed Harar Brewery S.C. ONLY on very first launch when DB is completely empty
    const hasBootstrappedBefore = this.db.getSetting('initial_seed_completed') === 'true';
    let needsPersist = false;
    if (!hasBootstrappedBefore && this.db.getProjectCount() === 0) {
      this.db.seedHararBreweryIfEmpty();
      this.db.setSetting('initial_seed_completed', 'true');
      needsPersist = true;
    }

    // Backfill persisted VLSM allocations & BOM items for any existing projects created prior to Stages 2/4
    for (const overview of this.db.listProjectOverviews()) {
      if (this.db.ensureVlsmAllocationsSynced(overview.project.id)) {
        needsPersist = true;
      }
      if (this.db.ensureBomItemsSynced(overview.project.id)) {
        needsPersist = true;
      }
    }

    if (needsPersist) {
      await this.persistNow();
    }

    this.ready = true;
    this.refreshSnapshot();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): ActiveWorkspaceSnapshot => {
    return this.snapshot;
  };

  private refreshSnapshot(): void {
    if (!this.db) {
      this.snapshot = EMPTY_SNAPSHOT;
      this.emit();
      return;
    }

    const projects = this.db.listProjectOverviews();
    const activeProjectId = this.db.getActiveProjectId();
    const activeProject = activeProjectId ? this.db.getProject(activeProjectId) : null;

    this.snapshot = {
      projects,
      activeProjectId,
      activeProject,
      departments: activeProjectId ? this.db.listDepartments(activeProjectId) : [],
      sitePhotos: activeProjectId ? this.db.listSitePhotos(activeProjectId) : [],
      audioMemos: activeProjectId ? this.db.listAudioMemos(activeProjectId) : [],
      compassBearings: activeProjectId ? this.db.listCompassBearings(activeProjectId) : [],
      vlsmConfig: activeProjectId ? this.db.getVlsmConfig(activeProjectId) : null,
      vlsmAllocations: activeProjectId ? this.db.listVlsmAllocations(activeProjectId) : [],
      cliOptions: activeProjectId ? this.db.getCliOptions(activeProjectId) : null,
      bomItems: activeProjectId ? this.db.listBomItems(activeProjectId) : [],
      themeMode: this.db.getThemeMode(),
    };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private enqueuePersist(): void {
    if (!this.db) return;
    const bytes = this.db.exportBytes();
    this.persistChain = this.persistChain
      .then(() => this.persistence.save(bytes))
      .catch(() => {
        // Keep in-memory state operational even if storage quota is restricted
      });
  }

  private async persistNow(): Promise<void> {
    if (!this.db) return;
    await this.persistence.save(this.db.exportBytes());
  }

  private mutate(action: (db: NetDesignDatabase) => void): void {
    if (!this.db) return;
    action(this.db);
    this.refreshSnapshot();
    this.enqueuePersist();
  }

  // --- Theme ---

  setThemeMode(mode: ThemeMode): void {
    this.mutate((db) => db.setThemeMode(mode));
  }

  toggleThemeMode(): void {
    const next: ThemeMode = this.snapshot.themeMode === 'dark' ? 'light' : 'dark';
    this.setThemeMode(next);
  }

  // --- Projects ---

  selectProject(projectId: string): void {
    this.mutate((db) => db.setActiveProjectId(projectId));
  }

  createBlankProject(organizationName?: string): void {
    this.mutate((db) => {
      db.createBlankProject(organizationName);
    });
  }

  loadHararBrewerySample(): void {
    this.mutate((db) => {
      db.insertHararBrewerySample();
    });
  }

  duplicateProject(projectId: string): void {
    this.mutate((db) => {
      db.duplicateProject(projectId);
    });
  }

  updateActiveProject(
    patch: Partial<Omit<ProjectEntity, 'id' | 'createdAtEpochMs' | 'updatedAtEpochMs'>>,
  ): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.updateProject(activeId, patch);
    });
  }

  renameProject(projectId: string, organizationName: string): void {
    const trimmed = organizationName.trim();
    if (!trimmed) return;
    this.mutate((db) => {
      db.updateProject(projectId, { organizationName: trimmed });
    });
  }

  deleteProject(projectId: string): void {
    this.mutate((db) => {
      db.deleteProject(projectId);
    });
  }

  // --- Departments ---

  addDepartment(draft: DepartmentDraft): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.addDepartment(activeId, draft);
    });
  }

  updateDepartment(departmentId: string, draft: DepartmentDraft): void {
    this.mutate((db) => {
      db.updateDepartment(departmentId, draft);
    });
  }

  updateDepartmentGps(
    departmentId: string,
    gps: {
      gpsLatitude: number | null;
      gpsLongitude: number | null;
      gpsAltitudeMeters: number | null;
      gpsAccuracyMeters: number | null;
      gpsCapturedAtEpochMs: number | null;
    },
  ): void {
    this.mutate((db) => {
      db.updateDepartmentGps(departmentId, gps);
    });
  }

  deleteDepartment(departmentId: string): void {
    this.mutate((db) => {
      db.deleteDepartment(departmentId);
    });
  }

  moveDepartment(departmentId: string, direction: 'up' | 'down'): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.moveDepartment(activeId, departmentId, direction);
    });
  }

  // --- Site Photos ---

  addSitePhoto(payload: {
    localFilePath: string;
    caption: string;
    category: PhotoCategory;
    departmentId?: string | null;
    departmentName?: string;
  }): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.addSitePhoto(activeId, payload);
    });
  }

  deleteSitePhoto(photoId: string): void {
    this.mutate((db) => {
      db.deleteSitePhoto(photoId);
    });
  }

  // --- Audio Interview Memos ---

  addAudioMemo(payload: {
    title: string;
    audioDataUrl: string;
    mimeType: string;
    durationSeconds: number;
    departmentId?: string | null;
    departmentName?: string;
  }): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.addAudioMemo(activeId, payload);
    });
  }

  deleteAudioMemo(memoId: string): void {
    this.mutate((db) => {
      db.deleteAudioMemo(memoId);
    });
  }

  // --- Wireless Alignment Compass Bearings ---

  addCompassBearing(payload: {
    label: string;
    headingDegrees: number;
    cardinal: string;
    notes?: string;
  }): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.addCompassBearing(activeId, payload);
    });
  }

  deleteCompassBearing(bearingId: string): void {
    this.mutate((db) => {
      db.deleteCompassBearing(bearingId);
    });
  }

  // --- VLSM Config ---

  updateVlsmConfig(patch: Partial<Omit<VlsmConfigEntity, 'projectId'>>): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.updateVlsmConfig(activeId, patch);
    });
  }

  // --- CLI Options ---

  updateCliOptions(patch: Partial<Omit<CliOptionsEntity, 'projectId'>>): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.updateCliOptions(activeId, patch);
    });
  }

  // --- BOM Items & Offline JSON Import ---

  recalculateBomFromSurvey(): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.recalculateBomFromSurvey(activeId);
    });
  }

  addCustomBomItem(draft: BomItemDraft): void {
    const activeId = this.snapshot.activeProjectId;
    if (!activeId) return;
    this.mutate((db) => {
      db.addCustomBomItem(activeId, draft);
    });
  }

  updateBomItem(
    itemId: string,
    patch: Partial<Pick<BomItemEntity, 'category' | 'modelName' | 'quantity' | 'unitPriceUsd' | 'notes'>>,
  ): void {
    this.mutate((db) => {
      db.updateBomItem(itemId, patch);
    });
  }

  deleteBomItem(itemId: string): void {
    this.mutate((db) => {
      db.deleteBomItem(itemId);
    });
  }

  importProjectBackup(backup: NetDesignBackupPayload): ProjectEntity | null {
    if (!this.db) return null;
    let imported: ProjectEntity | null = null;
    this.mutate((db) => {
      imported = db.importProjectBackup(backup);
    });
    return imported;
  }
}

export const netDesignRepository = new NetDesignRepository();
