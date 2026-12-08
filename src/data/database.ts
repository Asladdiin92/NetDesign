import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js';
import {
  normalizePhotoCategory,
  type AudioMemoEntity,
  type BomItemDraft,
  type BomItemEntity,
  type CliOptionsEntity,
  type CompassBearingEntity,
  type DepartmentDraft,
  type DepartmentEntity,
  type LocationOption,
  type PhotoCategory,
  type ProjectEntity,
  type ProjectOverview,
  type ProjectType,
  type SitePhotoEntity,
  type ThemeMode,
  type VlsmAllocationEntity,
  type VlsmConfigEntity,
  type VoiceVlanMode,
} from '../domain/models';
import {
  buildHararBrewerySample,
  createDefaultCliOptions,
  createDefaultVlsmConfig,
  createId,
} from './sampleSeeder';
import { SQLITE_SCHEMA_STATEMENTS } from './schema';
import { calculateVlsm } from '../domain/vlsmEngine';
import { calculateRecommendedBom, DEFAULT_EXCHANGE_RATE_ETB } from '../domain/bomSizingEngine';
import type { NetDesignBackupPayload } from '../domain/projectBackup';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs(
      typeof window !== 'undefined'
        ? { locateFile: () => '/sql-wasm.wasm' }
        : undefined,
    );
  }
  return sqlJsPromise;
}

type SqlRow = Record<string, SqlValue>;

export class NetDesignDatabase {
  private db: Database;

  private constructor(db: Database) {
    this.db = db;
    this.ensureSchema();
  }

  static async open(existingBytes?: Uint8Array | null): Promise<NetDesignDatabase> {
    const SQL = await getSqlJs();
    const db =
      existingBytes && existingBytes.byteLength > 0
        ? new SQL.Database(existingBytes)
        : new SQL.Database();
    return new NetDesignDatabase(db);
  }

  private ensureSchema(): void {
    for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
      this.db.run(stmt);
    }
    // Safe additive column migrations for existing persisted SQLite files from Stages 1-4
    this.ensureColumn('cli_options', 'enable_inter_vlan_acl', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumn('projects', 'bom_redundancy_ha', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('projects', 'gps_latitude', 'REAL');
    this.ensureColumn('projects', 'gps_longitude', 'REAL');
    this.ensureColumn('projects', 'gps_altitude_m', 'REAL');
    this.ensureColumn('projects', 'gps_accuracy_m', 'REAL');
    this.ensureColumn('projects', 'gps_captured_at_ms', 'INTEGER');
    this.ensureColumn('departments', 'gps_latitude', 'REAL');
    this.ensureColumn('departments', 'gps_longitude', 'REAL');
    this.ensureColumn('departments', 'gps_altitude_m', 'REAL');
    this.ensureColumn('departments', 'gps_accuracy_m', 'REAL');
    this.ensureColumn('departments', 'gps_captured_at_ms', 'INTEGER');
    this.ensureColumn('site_photos', 'department_id', 'TEXT');
    this.ensureColumn('site_photos', 'department_name', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('projects', 'observed_connection_type', "TEXT NOT NULL DEFAULT ''");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.queryAll(`PRAGMA table_info(${table})`);
    if (!cols.some((col) => String(col.name) === column)) {
      this.db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }

  exportBytes(): Uint8Array {
    return this.db.export();
  }

  close(): void {
    this.db.close();
  }

  private queryAll(sql: string, params: SqlValue[] = []): SqlRow[] {
    const stmt = this.db.prepare(sql);
    const rows: SqlRow[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  private queryOne(sql: string, params: SqlValue[] = []): SqlRow | null {
    const rows = this.queryAll(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  private run(sql: string, params: SqlValue[] = []): void {
    const stmt = this.db.prepare(sql);
    try {
      stmt.run(params);
    } finally {
      stmt.free();
    }
  }

  private runTransaction<T>(fn: () => T): T {
    this.db.run('BEGIN TRANSACTION;');
    try {
      const result = fn();
      this.db.run('COMMIT;');
      return result;
    } catch (error) {
      this.db.run('ROLLBACK;');
      throw error;
    }
  }

  // --- Settings ---

  getSetting(key: string): string | null {
    const row = this.queryOne(`SELECT value FROM app_settings WHERE key = ?`, [key]);
    return row ? String(row.value) : null;
  }

  setSetting(key: string, value: string): void {
    this.run(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }

  getThemeMode(): ThemeMode {
    const val = this.getSetting('theme_mode');
    return val === 'light' ? 'light' : 'dark';
  }

  setThemeMode(mode: ThemeMode): void {
    this.setSetting('theme_mode', mode);
  }

  getActiveProjectId(): string | null {
    const stored = this.getSetting('active_project_id');
    if (stored) {
      const exists = this.queryOne(`SELECT id FROM projects WHERE id = ?`, [stored]);
      if (exists) return stored;
    }
    const first = this.queryOne(
      `SELECT id FROM projects ORDER BY updated_at_epoch_ms DESC LIMIT 1`,
    );
    return first ? String(first.id) : null;
  }

  setActiveProjectId(projectId: string | null): void {
    this.setSetting('active_project_id', projectId ?? '');
  }

  // --- Seeding ---

  getProjectCount(): number {
    const row = this.queryOne(`SELECT COUNT(*) AS cnt FROM projects`);
    return row ? Number(row.cnt) : 0;
  }

  /**
   * Automatically seeds Harar Brewery S.C. ONLY if the database has zero projects
   * and has not been seeded previously (or when explicitly forced).
   */
  seedHararBreweryIfEmpty(): string | null {
    if (this.getProjectCount() > 0) {
      return null;
    }
    return this.insertHararBrewerySample();
  }

  insertHararBrewerySample(): string {
    const bundle = buildHararBrewerySample();
    return this.runTransaction(() => {
      this.insertProjectRow(bundle.project);
      for (const dept of bundle.departments) {
        this.insertDepartmentRow(dept);
      }
      this.insertVlsmConfigRow(bundle.vlsmConfig);
      this.insertCliOptionsRow(bundle.cliOptions);
      this.syncVlsmAllocationsInternal(bundle.project.id);
      this.syncBomItemsInternal(bundle.project.id);
      this.setActiveProjectId(bundle.project.id);
      return bundle.project.id;
    });
  }

  // --- Projects ---

  listProjectOverviews(): ProjectOverview[] {
    const rows = this.queryAll(`
      SELECT
        p.*,
        COUNT(d.id) AS dept_count,
        COALESCE(SUM(d.current_pcs), 0) AS total_current_pcs,
        COALESCE(SUM(d.projected_users), 0) AS total_projected_users
      FROM projects p
      LEFT JOIN departments d ON d.project_id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at_epoch_ms DESC, p.created_at_epoch_ms DESC
    `);

    return rows.map((row) => ({
      project: this.mapProject(row),
      departmentCount: Number(row.dept_count ?? 0),
      totalCurrentPcs: Number(row.total_current_pcs ?? 0),
      totalProjectedUsers: Number(row.total_projected_users ?? 0),
    }));
  }

  getProject(projectId: string): ProjectEntity | null {
    const row = this.queryOne(`SELECT * FROM projects WHERE id = ?`, [projectId]);
    return row ? this.mapProject(row) : null;
  }

  createBlankProject(organizationName = 'Untitled Network Project'): ProjectEntity {
    const now = Date.now();
    const id = createId('proj');
    const project: ProjectEntity = {
      id,
      organizationName: organizationName.trim() || 'Untitled Network Project',
      location: 'Haramaya',
      customLocation: '',
      projectType: 'New',
      ispName: 'Ethio Telecom',
      currentBandwidthMbps: 20,
      bottleneck1: '',
      bottleneck2: '',
      bottleneck3: '',
      surveyorNotes: '',
      exchangeRateEtbPerUsd: DEFAULT_EXCHANGE_RATE_ETB,
      bomRedundancyHa: false,
      gpsLatitude: null,
      gpsLongitude: null,
      gpsAltitudeMeters: null,
      gpsAccuracyMeters: null,
      gpsCapturedAtEpochMs: null,
      observedConnectionType: '',
      createdAtEpochMs: now,
      updatedAtEpochMs: now,
    };

    this.runTransaction(() => {
      this.insertProjectRow(project);
      this.insertVlsmConfigRow(createDefaultVlsmConfig(id));
      this.insertCliOptionsRow(createDefaultCliOptions(id));
      this.syncBomItemsInternal(id);
      this.setActiveProjectId(id);
    });

    return project;
  }

  duplicateProject(sourceProjectId: string): ProjectEntity | null {
    const source = this.getProject(sourceProjectId);
    if (!source) return null;

    const now = Date.now();
    const newId = createId('proj');
    const copy: ProjectEntity = {
      ...source,
      id: newId,
      organizationName: `${source.organizationName} (Copy)`,
      createdAtEpochMs: now,
      updatedAtEpochMs: now,
    };

    const depts = this.listDepartments(sourceProjectId);
    const photos = this.listSitePhotos(sourceProjectId);
    const memos = this.listAudioMemos(sourceProjectId);
    const bearings = this.listCompassBearings(sourceProjectId);
    const vlsm = this.getVlsmConfig(sourceProjectId) ?? createDefaultVlsmConfig(newId);
    const cli = this.getCliOptions(sourceProjectId) ?? createDefaultCliOptions(newId);
    const boms = this.listBomItems(sourceProjectId);
    const deptIdMap = new Map<string, string>();

    this.runTransaction(() => {
      this.insertProjectRow(copy);
      for (const dept of depts) {
        const newDeptId = createId('dept');
        deptIdMap.set(dept.id, newDeptId);
        this.insertDepartmentRow({
          ...dept,
          id: newDeptId,
          projectId: newId,
        });
      }
      for (const photo of photos) {
        this.insertSitePhotoRow({
          ...photo,
          id: createId('photo'),
          projectId: newId,
          departmentId: photo.departmentId ? (deptIdMap.get(photo.departmentId) ?? null) : null,
        });
      }
      for (const memo of memos) {
        this.insertAudioMemoRow({
          ...memo,
          id: createId('memo'),
          projectId: newId,
          departmentId: memo.departmentId ? (deptIdMap.get(memo.departmentId) ?? null) : null,
        });
      }
      for (const bearing of bearings) {
        this.insertCompassBearingRow({
          ...bearing,
          id: createId('brg'),
          projectId: newId,
        });
      }
      this.insertVlsmConfigRow({ ...vlsm, projectId: newId });
      this.insertCliOptionsRow({ ...cli, projectId: newId });
      this.syncVlsmAllocationsInternal(newId);
      for (const bom of boms) {
        this.insertBomItemRow({
          ...bom,
          id: createId('bom'),
          projectId: newId,
        });
      }
      this.setActiveProjectId(newId);
    });

    return copy;
  }

  updateProject(
    projectId: string,
    patch: Partial<Omit<ProjectEntity, 'id' | 'createdAtEpochMs' | 'updatedAtEpochMs'>>,
  ): ProjectEntity | null {
    const existing = this.getProject(projectId);
    if (!existing) return null;

    const updated: ProjectEntity = {
      ...existing,
      ...patch,
      updatedAtEpochMs: Date.now(),
    };

    this.run(
      `UPDATE projects SET
        organization_name = ?,
        location = ?,
        custom_location = ?,
        project_type = ?,
        isp_name = ?,
        current_bandwidth_mbps = ?,
        bottleneck_1 = ?,
        bottleneck_2 = ?,
        bottleneck_3 = ?,
        surveyor_notes = ?,
        exchange_rate_etb_per_usd = ?,
        bom_redundancy_ha = ?,
        gps_latitude = ?,
        gps_longitude = ?,
        gps_altitude_m = ?,
        gps_accuracy_m = ?,
        gps_captured_at_ms = ?,
        observed_connection_type = ?,
        updated_at_epoch_ms = ?
      WHERE id = ?`,
      [
        updated.organizationName,
        updated.location,
        updated.customLocation,
        updated.projectType,
        updated.ispName,
        updated.currentBandwidthMbps,
        updated.bottleneck1,
        updated.bottleneck2,
        updated.bottleneck3,
        updated.surveyorNotes,
        updated.exchangeRateEtbPerUsd,
        updated.bomRedundancyHa ? 1 : 0,
        updated.gpsLatitude,
        updated.gpsLongitude,
        updated.gpsAltitudeMeters,
        updated.gpsAccuracyMeters,
        updated.gpsCapturedAtEpochMs,
        updated.observedConnectionType ?? '',
        updated.updatedAtEpochMs,
        projectId,
      ],
    );

    const haChanged =
      patch.bomRedundancyHa !== undefined && patch.bomRedundancyHa !== existing.bomRedundancyHa;
    const gpsChanged =
      (patch.gpsLatitude !== undefined && patch.gpsLatitude !== existing.gpsLatitude) ||
      (patch.gpsLongitude !== undefined && patch.gpsLongitude !== existing.gpsLongitude);

    if (haChanged || gpsChanged) {
      this.syncAutoBomIfClean(projectId);
    }

    return updated;
  }

  deleteProject(projectId: string): void {
    this.runTransaction(() => {
      this.db.run('PRAGMA foreign_keys = ON;');
      this.run(`DELETE FROM projects WHERE id = ?`, [projectId]);

      const currentActive = this.getSetting('active_project_id');
      if (currentActive === projectId) {
        const nextRow = this.queryOne(
          `SELECT id FROM projects ORDER BY updated_at_epoch_ms DESC LIMIT 1`,
        );
        this.setActiveProjectId(nextRow ? String(nextRow.id) : null);
      }
    });
  }

  // --- Departments ---

  listDepartments(projectId: string): DepartmentEntity[] {
    const rows = this.queryAll(
      `SELECT * FROM departments WHERE project_id = ? ORDER BY sort_order ASC, name ASC`,
      [projectId],
    );
    return rows.map((row) => this.mapDepartment(row));
  }

  addDepartment(projectId: string, draft: DepartmentDraft): DepartmentEntity {
    const maxRow = this.queryOne(
      `SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM departments WHERE project_id = ?`,
      [projectId],
    );
    const nextOrder = Number(maxRow?.max_order ?? -1) + 1;
    const entity: DepartmentEntity = {
      id: createId('dept'),
      projectId,
      name: draft.name.trim(),
      buildingOrFloor: draft.buildingOrFloor.trim() || 'Main Building',
      currentPcs: Math.max(0, Math.floor(draft.currentPcs)),
      projectedUsers: Math.max(1, Math.floor(draft.projectedUsers)),
      voipRequired: Boolean(draft.voipRequired),
      wifiRequired: Boolean(draft.wifiRequired),
      gpsLatitude: draft.gpsLatitude ?? null,
      gpsLongitude: draft.gpsLongitude ?? null,
      gpsAltitudeMeters: draft.gpsAltitudeMeters ?? null,
      gpsAccuracyMeters: draft.gpsAccuracyMeters ?? null,
      gpsCapturedAtEpochMs: draft.gpsCapturedAtEpochMs ?? null,
      sortOrder: nextOrder,
    };

    this.runTransaction(() => {
      this.insertDepartmentRow(entity);
      this.syncVlsmAllocationsInternal(projectId);
      this.syncAutoBomIfClean(projectId);
      this.touchProject(projectId);
    });
    return entity;
  }

  updateDepartment(departmentId: string, draft: DepartmentDraft): DepartmentEntity | null {
    const existingRow = this.queryOne(`SELECT * FROM departments WHERE id = ?`, [departmentId]);
    if (!existingRow) return null;
    const existing = this.mapDepartment(existingRow);

    const updated: DepartmentEntity = {
      ...existing,
      name: draft.name.trim(),
      buildingOrFloor: draft.buildingOrFloor.trim() || 'Main Building',
      currentPcs: Math.max(0, Math.floor(draft.currentPcs)),
      projectedUsers: Math.max(1, Math.floor(draft.projectedUsers)),
      voipRequired: Boolean(draft.voipRequired),
      wifiRequired: Boolean(draft.wifiRequired),
      gpsLatitude:
        draft.gpsLatitude !== undefined ? draft.gpsLatitude : existing.gpsLatitude,
      gpsLongitude:
        draft.gpsLongitude !== undefined ? draft.gpsLongitude : existing.gpsLongitude,
      gpsAltitudeMeters:
        draft.gpsAltitudeMeters !== undefined
          ? draft.gpsAltitudeMeters
          : existing.gpsAltitudeMeters,
      gpsAccuracyMeters:
        draft.gpsAccuracyMeters !== undefined
          ? draft.gpsAccuracyMeters
          : existing.gpsAccuracyMeters,
      gpsCapturedAtEpochMs:
        draft.gpsCapturedAtEpochMs !== undefined
          ? draft.gpsCapturedAtEpochMs
          : existing.gpsCapturedAtEpochMs,
    };

    this.runTransaction(() => {
      this.run(
        `UPDATE departments SET
          name = ?,
          building_or_floor = ?,
          current_pcs = ?,
          projected_users = ?,
          voip_required = ?,
          wifi_required = ?,
          gps_latitude = ?,
          gps_longitude = ?,
          gps_altitude_m = ?,
          gps_accuracy_m = ?,
          gps_captured_at_ms = ?
        WHERE id = ?`,
        [
          updated.name,
          updated.buildingOrFloor,
          updated.currentPcs,
          updated.projectedUsers,
          updated.voipRequired ? 1 : 0,
          updated.wifiRequired ? 1 : 0,
          updated.gpsLatitude,
          updated.gpsLongitude,
          updated.gpsAltitudeMeters,
          updated.gpsAccuracyMeters,
          updated.gpsCapturedAtEpochMs,
          departmentId,
        ],
      );
      this.syncVlsmAllocationsInternal(existing.projectId);
      this.syncAutoBomIfClean(existing.projectId);
      this.touchProject(existing.projectId);
    });

    return updated;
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
  ): DepartmentEntity | null {
    const existingRow = this.queryOne(`SELECT * FROM departments WHERE id = ?`, [departmentId]);
    if (!existingRow) return null;
    const existing = this.mapDepartment(existingRow);

    const updated: DepartmentEntity = {
      ...existing,
      ...gps,
    };

    this.runTransaction(() => {
      this.run(
        `UPDATE departments SET
          gps_latitude = ?,
          gps_longitude = ?,
          gps_altitude_m = ?,
          gps_accuracy_m = ?,
          gps_captured_at_ms = ?
        WHERE id = ?`,
        [
          updated.gpsLatitude,
          updated.gpsLongitude,
          updated.gpsAltitudeMeters,
          updated.gpsAccuracyMeters,
          updated.gpsCapturedAtEpochMs,
          departmentId,
        ],
      );
      this.syncAutoBomIfClean(existing.projectId);
      this.touchProject(existing.projectId);
    });

    return updated;
  }

  deleteDepartment(departmentId: string): void {
    const existingRow = this.queryOne(`SELECT project_id FROM departments WHERE id = ?`, [
      departmentId,
    ]);
    if (!existingRow) return;
    const projectId = String(existingRow.project_id);

    this.runTransaction(() => {
      this.run(`DELETE FROM departments WHERE id = ?`, [departmentId]);
      this.syncVlsmAllocationsInternal(projectId);
      this.syncAutoBomIfClean(projectId);
      this.touchProject(projectId);
    });
  }

  moveDepartment(projectId: string, departmentId: string, direction: 'up' | 'down'): void {
    const depts = this.listDepartments(projectId);
    const idx = depts.findIndex((d) => d.id === departmentId);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= depts.length) return;

    const reordered = [...depts];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    this.runTransaction(() => {
      reordered.forEach((dept, order) => {
        this.run(`UPDATE departments SET sort_order = ? WHERE id = ?`, [order, dept.id]);
      });
      this.syncVlsmAllocationsInternal(projectId);
      this.touchProject(projectId);
    });
  }

  // --- Site Photos ---

  listSitePhotos(projectId: string): SitePhotoEntity[] {
    const rows = this.queryAll(
      `SELECT * FROM site_photos WHERE project_id = ? ORDER BY created_at_epoch_ms DESC`,
      [projectId],
    );
    return rows.map((row) => this.mapSitePhoto(row));
  }

  addSitePhoto(
    projectId: string,
    payload: {
      localFilePath: string;
      caption: string;
      category: PhotoCategory;
      departmentId?: string | null;
      departmentName?: string;
    },
  ): SitePhotoEntity {
    const entity: SitePhotoEntity = {
      id: createId('photo'),
      projectId,
      departmentId: payload.departmentId ?? null,
      departmentName: (payload.departmentName ?? '').trim(),
      localFilePath: payload.localFilePath,
      caption: payload.caption.trim(),
      category: payload.category,
      createdAtEpochMs: Date.now(),
    };
    this.runTransaction(() => {
      this.insertSitePhotoRow(entity);
      this.touchProject(projectId);
    });
    return entity;
  }

  deleteSitePhoto(photoId: string): void {
    const row = this.queryOne(`SELECT project_id FROM site_photos WHERE id = ?`, [photoId]);
    if (!row) return;
    const projectId = String(row.project_id);
    this.runTransaction(() => {
      this.run(`DELETE FROM site_photos WHERE id = ?`, [photoId]);
      this.touchProject(projectId);
    });
  }

  // --- Audio Interview Memos (Stage 6) ---

  listAudioMemos(projectId: string): AudioMemoEntity[] {
    const rows = this.queryAll(
      `SELECT * FROM audio_memos WHERE project_id = ? ORDER BY created_at_epoch_ms DESC`,
      [projectId],
    );
    return rows.map((row) => this.mapAudioMemo(row));
  }

  addAudioMemo(
    projectId: string,
    payload: {
      title: string;
      audioDataUrl: string;
      mimeType: string;
      durationSeconds: number;
      departmentId?: string | null;
      departmentName?: string;
    },
  ): AudioMemoEntity {
    const entity: AudioMemoEntity = {
      id: createId('memo'),
      projectId,
      departmentId: payload.departmentId ?? null,
      departmentName: (payload.departmentName ?? '').trim() || 'Site-Wide / Main MDF',
      title: payload.title.trim() || 'Stakeholder Interview Memo',
      audioDataUrl: payload.audioDataUrl,
      mimeType: payload.mimeType || 'audio/webm',
      durationSeconds: Math.max(0, Number.isFinite(payload.durationSeconds) ? payload.durationSeconds : 0),
      createdAtEpochMs: Date.now(),
    };
    this.runTransaction(() => {
      this.insertAudioMemoRow(entity);
      this.touchProject(projectId);
    });
    return entity;
  }

  deleteAudioMemo(memoId: string): void {
    const row = this.queryOne(`SELECT project_id FROM audio_memos WHERE id = ?`, [memoId]);
    if (!row) return;
    const projectId = String(row.project_id);
    this.runTransaction(() => {
      this.run(`DELETE FROM audio_memos WHERE id = ?`, [memoId]);
      this.touchProject(projectId);
    });
  }

  // --- Wireless Compass Bearings (Stage 6) ---

  listCompassBearings(projectId: string): CompassBearingEntity[] {
    const rows = this.queryAll(
      `SELECT * FROM compass_bearings WHERE project_id = ? ORDER BY created_at_epoch_ms DESC`,
      [projectId],
    );
    return rows.map((row) => this.mapCompassBearing(row));
  }

  addCompassBearing(
    projectId: string,
    payload: {
      label: string;
      headingDegrees: number;
      cardinal: string;
      notes?: string;
    },
  ): CompassBearingEntity {
    const entity: CompassBearingEntity = {
      id: createId('brg'),
      projectId,
      label: payload.label.trim() || 'Point-to-Point Wireless Bridge / AP',
      headingDegrees: Math.round(payload.headingDegrees * 10) / 10,
      cardinal: payload.cardinal.trim() || 'N',
      notes: (payload.notes ?? '').trim(),
      createdAtEpochMs: Date.now(),
    };
    this.runTransaction(() => {
      this.insertCompassBearingRow(entity);
      this.touchProject(projectId);
    });
    return entity;
  }

  deleteCompassBearing(bearingId: string): void {
    const row = this.queryOne(`SELECT project_id FROM compass_bearings WHERE id = ?`, [bearingId]);
    if (!row) return;
    const projectId = String(row.project_id);
    this.runTransaction(() => {
      this.run(`DELETE FROM compass_bearings WHERE id = ?`, [bearingId]);
      this.touchProject(projectId);
    });
  }

  // --- VLSM, CLI & BOM table readers (ready for Stages 2–4 & cascade verification) ---

  getVlsmConfig(projectId: string): VlsmConfigEntity | null {
    const row = this.queryOne(`SELECT * FROM vlsm_configs WHERE project_id = ?`, [projectId]);
    return row ? this.mapVlsmConfig(row) : null;
  }

  updateVlsmConfig(
    projectId: string,
    patch: Partial<Omit<VlsmConfigEntity, 'projectId'>>,
  ): VlsmConfigEntity | null {
    if (!this.getProject(projectId)) return null;
    const existing = this.getVlsmConfig(projectId) ?? createDefaultVlsmConfig(projectId);
    const updated: VlsmConfigEntity = {
      ...existing,
      ...patch,
      projectId,
    };

    this.runTransaction(() => {
      this.run(
        `INSERT INTO vlsm_configs (
          project_id, base_cidr, growth_buffer_percent, vlan_start_id, vlan_step,
          voice_vlan_mode, shared_voice_vlan_id, voice_vlan_offset, native_vlan_id,
          management_vlan_id, include_mgmt_subnet, mgmt_hosts_needed, wan_p2p_links_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id) DO UPDATE SET
          base_cidr = excluded.base_cidr,
          growth_buffer_percent = excluded.growth_buffer_percent,
          vlan_start_id = excluded.vlan_start_id,
          vlan_step = excluded.vlan_step,
          voice_vlan_mode = excluded.voice_vlan_mode,
          shared_voice_vlan_id = excluded.shared_voice_vlan_id,
          voice_vlan_offset = excluded.voice_vlan_offset,
          native_vlan_id = excluded.native_vlan_id,
          management_vlan_id = excluded.management_vlan_id,
          include_mgmt_subnet = excluded.include_mgmt_subnet,
          mgmt_hosts_needed = excluded.mgmt_hosts_needed,
          wan_p2p_links_count = excluded.wan_p2p_links_count`,
        [
          updated.projectId,
          updated.baseCidr,
          updated.growthBufferPercent,
          updated.vlanStartId,
          updated.vlanStep,
          updated.voiceVlanMode,
          updated.sharedVoiceVlanId,
          updated.voiceVlanOffset,
          updated.nativeVlanId,
          updated.managementVlanId,
          updated.includeMgmtSubnet ? 1 : 0,
          updated.mgmtHostsNeeded,
          updated.wanP2pLinksCount,
        ],
      );
      this.syncVlsmAllocationsInternal(projectId);
      this.touchProject(projectId);
    });

    return updated;
  }

  ensureVlsmAllocationsSynced(projectId: string): boolean {
    const existing = this.listVlsmAllocations(projectId);
    const departments = this.listDepartments(projectId);
    if (existing.length > 0 || departments.length === 0) {
      return false;
    }
    this.runTransaction(() => {
      this.syncVlsmAllocationsInternal(projectId);
    });
    return true;
  }

  private syncVlsmAllocationsInternal(projectId: string): void {
    const config = this.getVlsmConfig(projectId) ?? createDefaultVlsmConfig(projectId);
    const departments = this.listDepartments(projectId);
    const result = calculateVlsm(config.baseCidr, departments, config);

    this.run(`DELETE FROM vlsm_allocations WHERE project_id = ?`, [projectId]);

    if (result.status !== 'success') {
      return;
    }

    for (const alloc of result.allocations) {
      this.run(
        `INSERT INTO vlsm_allocations (
          id, project_id, department_id, label, kind, needed_hosts, allocated_hosts,
          cidr_prefix, subnet_mask, wildcard_mask, network_address, gateway_ip,
          first_usable_ip, last_usable_ip, broadcast_address, data_vlan_id,
          voice_vlan_id, utilization_pct, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          createId('vlsm'),
          projectId,
          alloc.departmentId,
          alloc.label,
          alloc.kind,
          alloc.neededHosts,
          alloc.allocatedHosts,
          alloc.cidrPrefix,
          alloc.subnetMask,
          alloc.wildcardMask,
          alloc.networkAddress,
          alloc.gatewayIp,
          alloc.firstUsableIp,
          alloc.lastUsableIp,
          alloc.broadcastAddress,
          alloc.dataVlanId,
          alloc.voiceVlanId,
          alloc.utilizationPct,
          alloc.order,
        ],
      );
    }
  }

  listVlsmAllocations(projectId: string): VlsmAllocationEntity[] {
    const rows = this.queryAll(
      `SELECT * FROM vlsm_allocations WHERE project_id = ? ORDER BY sort_order ASC`,
      [projectId],
    );
    return rows.map((row) => this.mapVlsmAllocation(row));
  }

  getCliOptions(projectId: string): CliOptionsEntity | null {
    const row = this.queryOne(`SELECT * FROM cli_options WHERE project_id = ?`, [projectId]);
    return row ? this.mapCliOptions(row) : null;
  }

  updateCliOptions(
    projectId: string,
    patch: Partial<Omit<CliOptionsEntity, 'projectId'>>,
  ): CliOptionsEntity | null {
    if (!this.getProject(projectId)) return null;
    const existing = this.getCliOptions(projectId) ?? createDefaultCliOptions(projectId);
    const updated: CliOptionsEntity = {
      ...existing,
      ...patch,
      projectId,
    };

    this.runTransaction(() => {
      this.run(
        `INSERT INTO cli_options (
          project_id, router_hostname, switch_hostname, router_lan_interface,
          router_wan_interface, switch_uplink_interface, dns_server_ip,
          tftp_option_150_ip, dhcp_reserved_count, enable_ssh_hardening,
          enable_port_security, enable_inter_vlan_acl, enable_nat_overload,
          enable_ospf, ospf_process_id, domain_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id) DO UPDATE SET
          router_hostname = excluded.router_hostname,
          switch_hostname = excluded.switch_hostname,
          router_lan_interface = excluded.router_lan_interface,
          router_wan_interface = excluded.router_wan_interface,
          switch_uplink_interface = excluded.switch_uplink_interface,
          dns_server_ip = excluded.dns_server_ip,
          tftp_option_150_ip = excluded.tftp_option_150_ip,
          dhcp_reserved_count = excluded.dhcp_reserved_count,
          enable_ssh_hardening = excluded.enable_ssh_hardening,
          enable_port_security = excluded.enable_port_security,
          enable_inter_vlan_acl = excluded.enable_inter_vlan_acl,
          enable_nat_overload = excluded.enable_nat_overload,
          enable_ospf = excluded.enable_ospf,
          ospf_process_id = excluded.ospf_process_id,
          domain_name = excluded.domain_name`,
        [
          updated.projectId,
          updated.routerHostname,
          updated.switchHostname,
          updated.routerLanInterface,
          updated.routerWanInterface,
          updated.switchUplinkInterface,
          updated.dnsServerIp,
          updated.tftpOption150Ip,
          updated.dhcpReservedCount,
          updated.enableSshHardening ? 1 : 0,
          updated.enablePortSecurity ? 1 : 0,
          updated.enableInterVlanAcl ? 1 : 0,
          updated.enableNatOverload ? 1 : 0,
          updated.enableOspf ? 1 : 0,
          updated.ospfProcessId,
          updated.domainName,
        ],
      );
      this.touchProject(projectId);
    });

    return updated;
  }

  listBomItems(projectId: string): BomItemEntity[] {
    const rows = this.queryAll(`SELECT * FROM bom_overrides WHERE project_id = ?`, [projectId]);
    return rows.map((row) => this.mapBomItem(row));
  }

  ensureBomItemsSynced(projectId: string): boolean {
    const existing = this.listBomItems(projectId);
    if (existing.length > 0) {
      return false;
    }
    this.runTransaction(() => {
      this.syncBomItemsInternal(projectId);
    });
    return true;
  }

  recalculateBomFromSurvey(projectId: string): BomItemEntity[] {
    if (!this.getProject(projectId)) return [];
    this.runTransaction(() => {
      this.syncBomItemsInternal(projectId);
      this.touchProject(projectId);
    });
    return this.listBomItems(projectId);
  }

  addCustomBomItem(projectId: string, draft: BomItemDraft): BomItemEntity | null {
    if (!this.getProject(projectId)) return null;
    const entity: BomItemEntity = {
      id: createId('bom'),
      projectId,
      category: draft.category,
      modelName: draft.modelName.trim(),
      quantity: Math.max(0, Math.floor(draft.quantity)),
      unitPriceUsd: Math.max(0, Number.isFinite(draft.unitPriceUsd) ? draft.unitPriceUsd : 0),
      isManualOverride: true,
      notes: draft.notes.trim(),
    };
    this.runTransaction(() => {
      this.insertBomItemRow(entity);
      this.touchProject(projectId);
    });
    return entity;
  }

  updateBomItem(
    itemId: string,
    patch: Partial<Pick<BomItemEntity, 'category' | 'modelName' | 'quantity' | 'unitPriceUsd' | 'notes'>>,
  ): BomItemEntity | null {
    const row = this.queryOne(`SELECT * FROM bom_overrides WHERE id = ?`, [itemId]);
    if (!row) return null;
    const existing = this.mapBomItem(row);
    const updated: BomItemEntity = {
      ...existing,
      ...patch,
      modelName: (patch.modelName ?? existing.modelName).trim() || existing.modelName,
      quantity: Math.max(0, Math.floor(patch.quantity ?? existing.quantity)),
      unitPriceUsd: Math.max(
        0,
        Number.isFinite(patch.unitPriceUsd ?? existing.unitPriceUsd)
          ? (patch.unitPriceUsd ?? existing.unitPriceUsd)
          : existing.unitPriceUsd,
      ),
      notes: (patch.notes ?? existing.notes).trim(),
      isManualOverride: true,
    };

    this.runTransaction(() => {
      this.run(
        `UPDATE bom_overrides SET
          category = ?,
          model_name = ?,
          quantity = ?,
          unit_price_usd = ?,
          is_manual_override = 1,
          notes = ?
        WHERE id = ?`,
        [
          updated.category,
          updated.modelName,
          updated.quantity,
          updated.unitPriceUsd,
          updated.notes,
          itemId,
        ],
      );
      this.touchProject(existing.projectId);
    });

    return updated;
  }

  deleteBomItem(itemId: string): void {
    const row = this.queryOne(`SELECT project_id FROM bom_overrides WHERE id = ?`, [itemId]);
    if (!row) return;
    const projectId = String(row.project_id);
    this.runTransaction(() => {
      this.run(`DELETE FROM bom_overrides WHERE id = ?`, [itemId]);
      this.touchProject(projectId);
    });
  }

  /**
   * Imports a validated offline JSON project backup into local SQLite as a brand new project,
   * preserving all existing projects and switching the active workspace to the imported project.
   */
  importProjectBackup(backup: NetDesignBackupPayload): ProjectEntity {
    const now = Date.now();
    const newProjectId = createId('proj');
    const existingNames = new Set(
      this.listProjectOverviews().map((o) => o.project.organizationName.toLowerCase()),
    );
    const baseName = backup.project.organizationName.trim() || 'Imported Network Project';
    const finalName = existingNames.has(baseName.toLowerCase())
      ? `${baseName} (Imported)`
      : baseName;

    const project: ProjectEntity = {
      ...backup.project,
      id: newProjectId,
      organizationName: finalName,
      createdAtEpochMs: now,
      updatedAtEpochMs: now,
    };

    const deptIdMap = new Map<string, string>();

    this.runTransaction(() => {
      this.insertProjectRow(project);

      backup.departments.forEach((dept, idx) => {
        const newDeptId = createId('dept');
        deptIdMap.set(dept.id, newDeptId);
        this.insertDepartmentRow({
          ...dept,
          id: newDeptId,
          projectId: newProjectId,
          sortOrder: idx,
        });
      });

      if (backup.sitePhotos && backup.sitePhotos.length > 0) {
        for (const photo of backup.sitePhotos) {
          this.insertSitePhotoRow({
            ...photo,
            id: createId('photo'),
            projectId: newProjectId,
            departmentId: photo.departmentId ? (deptIdMap.get(photo.departmentId) ?? null) : null,
          });
        }
      }

      if (backup.audioMemos && backup.audioMemos.length > 0) {
        for (const memo of backup.audioMemos) {
          this.insertAudioMemoRow({
            ...memo,
            id: createId('memo'),
            projectId: newProjectId,
            departmentId: memo.departmentId ? (deptIdMap.get(memo.departmentId) ?? null) : null,
          });
        }
      }

      if (backup.compassBearings && backup.compassBearings.length > 0) {
        for (const bearing of backup.compassBearings) {
          this.insertCompassBearingRow({
            ...bearing,
            id: createId('brg'),
            projectId: newProjectId,
          });
        }
      }

      this.insertVlsmConfigRow({
        ...backup.vlsmConfig,
        projectId: newProjectId,
      });

      this.insertCliOptionsRow({
        ...backup.cliOptions,
        projectId: newProjectId,
      });

      // Recompute deterministic VLSM allocations linked to the freshly assigned department IDs
      this.syncVlsmAllocationsInternal(newProjectId);

      if (backup.bomItems.length > 0) {
        for (const item of backup.bomItems) {
          this.insertBomItemRow({
            ...item,
            id: createId('bom'),
            projectId: newProjectId,
          });
        }
      } else {
        this.syncBomItemsInternal(newProjectId);
      }

      this.setActiveProjectId(newProjectId);
    });

    return project;
  }

  private syncAutoBomIfClean(projectId: string): void {
    const existing = this.listBomItems(projectId);
    if (existing.length === 0 || existing.every((item) => !item.isManualOverride)) {
      this.syncBomItemsInternal(projectId);
    }
  }

  private syncBomItemsInternal(projectId: string): void {
    const project = this.getProject(projectId);
    const departments = this.listDepartments(projectId);
    const vlsmAllocations = this.listVlsmAllocations(projectId);
    const sized = calculateRecommendedBom({
      project,
      departments,
      vlsmAllocations,
    });

    this.run(`DELETE FROM bom_overrides WHERE project_id = ?`, [projectId]);
    for (const draft of sized.items) {
      this.insertBomItemRow({
        id: createId('bom'),
        projectId,
        ...draft,
        isManualOverride: false,
      });
    }
  }

  // --- Internal insert helpers ---

  private touchProject(projectId: string): void {
    this.run(`UPDATE projects SET updated_at_epoch_ms = ? WHERE id = ?`, [Date.now(), projectId]);
  }

  private insertProjectRow(p: ProjectEntity): void {
    this.run(
      `INSERT INTO projects (
        id, organization_name, location, custom_location, project_type,
        isp_name, current_bandwidth_mbps, bottleneck_1, bottleneck_2, bottleneck_3,
        surveyor_notes, exchange_rate_etb_per_usd, bom_redundancy_ha,
        gps_latitude, gps_longitude, gps_altitude_m, gps_accuracy_m, gps_captured_at_ms,
        observed_connection_type,
        created_at_epoch_ms, updated_at_epoch_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.id,
        p.organizationName,
        p.location,
        p.customLocation,
        p.projectType,
        p.ispName,
        p.currentBandwidthMbps,
        p.bottleneck1,
        p.bottleneck2,
        p.bottleneck3,
        p.surveyorNotes,
        p.exchangeRateEtbPerUsd,
        p.bomRedundancyHa ? 1 : 0,
        p.gpsLatitude,
        p.gpsLongitude,
        p.gpsAltitudeMeters,
        p.gpsAccuracyMeters,
        p.gpsCapturedAtEpochMs,
        p.observedConnectionType ?? '',
        p.createdAtEpochMs,
        p.updatedAtEpochMs,
      ],
    );
  }

  private insertDepartmentRow(d: DepartmentEntity): void {
    this.run(
      `INSERT INTO departments (
        id, project_id, name, building_or_floor, current_pcs,
        projected_users, voip_required, wifi_required,
        gps_latitude, gps_longitude, gps_altitude_m, gps_accuracy_m, gps_captured_at_ms,
        sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.id,
        d.projectId,
        d.name,
        d.buildingOrFloor,
        d.currentPcs,
        d.projectedUsers,
        d.voipRequired ? 1 : 0,
        d.wifiRequired ? 1 : 0,
        d.gpsLatitude,
        d.gpsLongitude,
        d.gpsAltitudeMeters,
        d.gpsAccuracyMeters,
        d.gpsCapturedAtEpochMs,
        d.sortOrder,
      ],
    );
  }

  private insertSitePhotoRow(photo: SitePhotoEntity): void {
    this.run(
      `INSERT INTO site_photos (
        id, project_id, department_id, department_name,
        local_file_path, caption, category, created_at_epoch_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        photo.id,
        photo.projectId,
        photo.departmentId,
        photo.departmentName,
        photo.localFilePath,
        photo.caption,
        photo.category,
        photo.createdAtEpochMs,
      ],
    );
  }

  private insertAudioMemoRow(memo: AudioMemoEntity): void {
    this.run(
      `INSERT INTO audio_memos (
        id, project_id, department_id, department_name,
        title, audio_data_url, mime_type, duration_seconds, created_at_epoch_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        memo.id,
        memo.projectId,
        memo.departmentId,
        memo.departmentName,
        memo.title,
        memo.audioDataUrl,
        memo.mimeType,
        memo.durationSeconds,
        memo.createdAtEpochMs,
      ],
    );
  }

  private insertCompassBearingRow(bearing: CompassBearingEntity): void {
    this.run(
      `INSERT INTO compass_bearings (
        id, project_id, label, heading_degrees, cardinal, notes, created_at_epoch_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        bearing.id,
        bearing.projectId,
        bearing.label,
        bearing.headingDegrees,
        bearing.cardinal,
        bearing.notes,
        bearing.createdAtEpochMs,
      ],
    );
  }

  private insertVlsmConfigRow(cfg: VlsmConfigEntity): void {
    this.run(
      `INSERT INTO vlsm_configs (
        project_id, base_cidr, growth_buffer_percent, vlan_start_id, vlan_step,
        voice_vlan_mode, shared_voice_vlan_id, voice_vlan_offset, native_vlan_id,
        management_vlan_id, include_mgmt_subnet, mgmt_hosts_needed, wan_p2p_links_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cfg.projectId,
        cfg.baseCidr,
        cfg.growthBufferPercent,
        cfg.vlanStartId,
        cfg.vlanStep,
        cfg.voiceVlanMode,
        cfg.sharedVoiceVlanId,
        cfg.voiceVlanOffset,
        cfg.nativeVlanId,
        cfg.managementVlanId,
        cfg.includeMgmtSubnet ? 1 : 0,
        cfg.mgmtHostsNeeded,
        cfg.wanP2pLinksCount,
      ],
    );
  }

  private insertCliOptionsRow(cli: CliOptionsEntity): void {
    this.run(
      `INSERT INTO cli_options (
        project_id, router_hostname, switch_hostname, router_lan_interface,
        router_wan_interface, switch_uplink_interface, dns_server_ip,
        tftp_option_150_ip, dhcp_reserved_count, enable_ssh_hardening,
        enable_port_security, enable_inter_vlan_acl, enable_nat_overload,
        enable_ospf, ospf_process_id, domain_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cli.projectId,
        cli.routerHostname,
        cli.switchHostname,
        cli.routerLanInterface,
        cli.routerWanInterface,
        cli.switchUplinkInterface,
        cli.dnsServerIp,
        cli.tftpOption150Ip,
        cli.dhcpReservedCount,
        cli.enableSshHardening ? 1 : 0,
        cli.enablePortSecurity ? 1 : 0,
        cli.enableInterVlanAcl ? 1 : 0,
        cli.enableNatOverload ? 1 : 0,
        cli.enableOspf ? 1 : 0,
        cli.ospfProcessId,
        cli.domainName,
      ],
    );
  }

  private insertBomItemRow(item: BomItemEntity): void {
    this.run(
      `INSERT INTO bom_overrides (
        id, project_id, category, model_name, quantity,
        unit_price_usd, is_manual_override, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.projectId,
        item.category,
        item.modelName,
        item.quantity,
        item.unitPriceUsd,
        item.isManualOverride ? 1 : 0,
        item.notes,
      ],
    );
  }

  // --- Row Mappers ---

  private mapProject(row: SqlRow): ProjectEntity {
    return {
      id: String(row.id),
      organizationName: String(row.organization_name),
      location: String(row.location) as LocationOption,
      customLocation: String(row.custom_location ?? ''),
      projectType: String(row.project_type) as ProjectType,
      ispName: String(row.isp_name ?? 'Ethio Telecom'),
      currentBandwidthMbps: Number(row.current_bandwidth_mbps ?? 20),
      bottleneck1: String(row.bottleneck_1 ?? ''),
      bottleneck2: String(row.bottleneck_2 ?? ''),
      bottleneck3: String(row.bottleneck_3 ?? ''),
      surveyorNotes: String(row.surveyor_notes ?? ''),
      exchangeRateEtbPerUsd: Number(row.exchange_rate_etb_per_usd ?? DEFAULT_EXCHANGE_RATE_ETB),
      bomRedundancyHa: Number(row.bom_redundancy_ha ?? 0) === 1,
      gpsLatitude: row.gps_latitude != null ? Number(row.gps_latitude) : null,
      gpsLongitude: row.gps_longitude != null ? Number(row.gps_longitude) : null,
      gpsAltitudeMeters: row.gps_altitude_m != null ? Number(row.gps_altitude_m) : null,
      gpsAccuracyMeters: row.gps_accuracy_m != null ? Number(row.gps_accuracy_m) : null,
      gpsCapturedAtEpochMs: row.gps_captured_at_ms != null ? Number(row.gps_captured_at_ms) : null,
      observedConnectionType: String(row.observed_connection_type ?? ''),
      createdAtEpochMs: Number(row.created_at_epoch_ms ?? 0),
      updatedAtEpochMs: Number(row.updated_at_epoch_ms ?? 0),
    };
  }

  private mapDepartment(row: SqlRow): DepartmentEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      name: String(row.name),
      buildingOrFloor: String(row.building_or_floor ?? 'Main Building'),
      currentPcs: Number(row.current_pcs ?? 0),
      projectedUsers: Number(row.projected_users ?? 1),
      voipRequired: Number(row.voip_required ?? 0) === 1,
      wifiRequired: Number(row.wifi_required ?? 0) === 1,
      gpsLatitude: row.gps_latitude != null ? Number(row.gps_latitude) : null,
      gpsLongitude: row.gps_longitude != null ? Number(row.gps_longitude) : null,
      gpsAltitudeMeters: row.gps_altitude_m != null ? Number(row.gps_altitude_m) : null,
      gpsAccuracyMeters: row.gps_accuracy_m != null ? Number(row.gps_accuracy_m) : null,
      gpsCapturedAtEpochMs: row.gps_captured_at_ms != null ? Number(row.gps_captured_at_ms) : null,
      sortOrder: Number(row.sort_order ?? 0),
    };
  }

  private mapSitePhoto(row: SqlRow): SitePhotoEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      departmentId: row.department_id ? String(row.department_id) : null,
      departmentName: String(row.department_name ?? ''),
      localFilePath: String(row.local_file_path),
      caption: String(row.caption ?? ''),
      category: normalizePhotoCategory(String(row.category ?? 'MDF/IDF Rack')),
      createdAtEpochMs: Number(row.created_at_epoch_ms ?? 0),
    };
  }

  private mapAudioMemo(row: SqlRow): AudioMemoEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      departmentId: row.department_id ? String(row.department_id) : null,
      departmentName: String(row.department_name ?? ''),
      title: String(row.title ?? 'Interview Memo'),
      audioDataUrl: String(row.audio_data_url ?? ''),
      mimeType: String(row.mime_type ?? 'audio/webm'),
      durationSeconds: Number(row.duration_seconds ?? 0),
      createdAtEpochMs: Number(row.created_at_epoch_ms ?? 0),
    };
  }

  private mapCompassBearing(row: SqlRow): CompassBearingEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      label: String(row.label ?? 'Wireless Bridge'),
      headingDegrees: Number(row.heading_degrees ?? 0),
      cardinal: String(row.cardinal ?? 'N'),
      notes: String(row.notes ?? ''),
      createdAtEpochMs: Number(row.created_at_epoch_ms ?? 0),
    };
  }

  private mapVlsmConfig(row: SqlRow): VlsmConfigEntity {
    return {
      projectId: String(row.project_id),
      baseCidr: String(row.base_cidr),
      growthBufferPercent: Number(row.growth_buffer_percent ?? 0),
      vlanStartId: Number(row.vlan_start_id ?? 10),
      vlanStep: Number(row.vlan_step ?? 10),
      voiceVlanMode: String(row.voice_vlan_mode ?? 'shared_single') as VoiceVlanMode,
      sharedVoiceVlanId: Number(row.shared_voice_vlan_id ?? 100),
      voiceVlanOffset: Number(row.voice_vlan_offset ?? 100),
      nativeVlanId: Number(row.native_vlan_id ?? 99),
      managementVlanId: Number(row.management_vlan_id ?? 999),
      includeMgmtSubnet: Number(row.include_mgmt_subnet ?? 1) === 1,
      mgmtHostsNeeded: Number(row.mgmt_hosts_needed ?? 14),
      wanP2pLinksCount: Number(row.wan_p2p_links_count ?? 1),
    };
  }

  private mapVlsmAllocation(row: SqlRow): VlsmAllocationEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      departmentId: row.department_id ? String(row.department_id) : null,
      label: String(row.label),
      kind: String(row.kind) as VlsmAllocationEntity['kind'],
      neededHosts: Number(row.needed_hosts),
      allocatedHosts: Number(row.allocated_hosts),
      cidrPrefix: Number(row.cidr_prefix),
      subnetMask: String(row.subnet_mask),
      wildcardMask: String(row.wildcard_mask),
      networkAddress: String(row.network_address),
      gatewayIp: String(row.gateway_ip),
      firstUsableIp: String(row.first_usable_ip),
      lastUsableIp: String(row.last_usable_ip),
      broadcastAddress: String(row.broadcast_address),
      dataVlanId: row.data_vlan_id != null ? Number(row.data_vlan_id) : null,
      voiceVlanId: row.voice_vlan_id != null ? Number(row.voice_vlan_id) : null,
      utilizationPct: Number(row.utilization_pct),
      sortOrder: Number(row.sort_order ?? 0),
    };
  }

  private mapCliOptions(row: SqlRow): CliOptionsEntity {
    return {
      projectId: String(row.project_id),
      routerHostname: String(row.router_hostname),
      switchHostname: String(row.switch_hostname),
      routerLanInterface: String(row.router_lan_interface),
      routerWanInterface: String(row.router_wan_interface),
      switchUplinkInterface: String(row.switch_uplink_interface),
      dnsServerIp: String(row.dns_server_ip),
      tftpOption150Ip: String(row.tftp_option_150_ip ?? ''),
      dhcpReservedCount: Number(row.dhcp_reserved_count ?? 5),
      enableSshHardening: Number(row.enable_ssh_hardening ?? 1) === 1,
      enablePortSecurity: Number(row.enable_port_security ?? 1) === 1,
      enableInterVlanAcl: Number(row.enable_inter_vlan_acl ?? 1) === 1,
      enableNatOverload: Number(row.enable_nat_overload ?? 1) === 1,
      enableOspf: Number(row.enable_ospf ?? 0) === 1,
      ospfProcessId: Number(row.ospf_process_id ?? 1),
      domainName: String(row.domain_name ?? 'netdesign.local'),
    };
  }

  private mapBomItem(row: SqlRow): BomItemEntity {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      category: String(row.category) as BomItemEntity['category'],
      modelName: String(row.model_name),
      quantity: Number(row.quantity),
      unitPriceUsd: Number(row.unit_price_usd),
      isManualOverride: Number(row.is_manual_override ?? 0) === 1,
      notes: String(row.notes ?? ''),
    };
  }
}
