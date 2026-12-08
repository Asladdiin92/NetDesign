import test from 'node:test';
import assert from 'node:assert/strict';
import { NetDesignDatabase } from './database';

test('SQLite database seeds Harar Brewery S.C. once when empty and persists CRUD operations', async () => {
  const db = await NetDesignDatabase.open();
  try {
    assert.equal(db.getProjectCount(), 0);

    const seededId = db.seedHararBreweryIfEmpty();
    assert.ok(seededId);
    assert.equal(db.getProjectCount(), 1);

    // Calling seedHararBreweryIfEmpty again should be a no-op
    const secondSeed = db.seedHararBreweryIfEmpty();
    assert.equal(secondSeed, null);
    assert.equal(db.getProjectCount(), 1);

    const project = db.getProject(seededId);
    assert.equal(project?.organizationName, 'Harar Brewery S.C.');
    assert.equal(project?.location, 'Harar');
    assert.equal(project?.currentBandwidthMbps, 50);

    const depts = db.listDepartments(seededId);
    assert.equal(depts.length, 5);
    assert.equal(depts[0].name, 'Production & Bottling');

    // Update project fields
    db.updateProject(seededId, {
      location: 'Custom',
      customLocation: 'Harar East Campus',
      currentBandwidthMbps: 180,
    });
    const updatedProject = db.getProject(seededId);
    assert.equal(updatedProject?.location, 'Custom');
    assert.equal(updatedProject?.customLocation, 'Harar East Campus');
    assert.equal(updatedProject?.currentBandwidthMbps, 180);

    // Add, update, reorder, and delete department
    const added = db.addDepartment(seededId, {
      name: 'Guest Reception',
      buildingOrFloor: 'Gatehouse',
      currentPcs: 2,
      projectedUsers: 10,
      voipRequired: true,
      wifiRequired: true,
    });
    assert.equal(db.listDepartments(seededId).length, 6);

    db.updateDepartment(added.id, {
      name: 'Visitor Reception',
      buildingOrFloor: 'Main Gate',
      currentPcs: 3,
      projectedUsers: 12,
      voipRequired: false,
      wifiRequired: true,
    });
    const afterUpdate = db.listDepartments(seededId).find((d) => d.id === added.id);
    assert.equal(afterUpdate?.name, 'Visitor Reception');
    assert.equal(afterUpdate?.voipRequired, false);

    db.moveDepartment(seededId, added.id, 'up');
    const afterMove = db.listDepartments(seededId);
    assert.equal(afterMove[4].id, added.id);

    // Export binary buffer and reopen to simulate browser reload persistence
    const snapshotBytes = db.exportBytes();
    const reopened = await NetDesignDatabase.open(snapshotBytes);
    try {
      assert.equal(reopened.getProject(seededId)?.customLocation, 'Harar East Campus');
      assert.equal(reopened.listDepartments(seededId).length, 6);
    } finally {
      reopened.close();
    }
  } finally {
    db.close();
  }
});

test('SQLite enforces foreign-key ON DELETE CASCADE when deleting a project', async () => {
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    db.addSitePhoto(projectId, {
      localFilePath: 'data:image/png;base64,iVBORw0KGgo=',
      caption: 'Core MDF Rack',
      category: 'MDF/IDF Rack',
    });

    assert.equal(db.listDepartments(projectId).length, 5);
    assert.equal(db.listSitePhotos(projectId).length, 1);
    assert.ok(db.getVlsmConfig(projectId));
    assert.ok(db.getCliOptions(projectId));

    // Create a second blank project, then delete the first
    const blank = db.createBlankProject('Haramaya Main Campus');
    assert.equal(db.getProjectCount(), 2);

    db.deleteProject(projectId);

    assert.equal(db.getProjectCount(), 1);
    assert.equal(db.getProject(projectId), null);
    assert.equal(db.listDepartments(projectId).length, 0);
    assert.equal(db.listSitePhotos(projectId).length, 0);
    assert.equal(db.getVlsmConfig(projectId), null);
    assert.equal(db.listVlsmAllocations(projectId).length, 0);
    assert.equal(db.getCliOptions(projectId), null);
    assert.equal(db.getActiveProjectId(), blank.id);
  } finally {
    db.close();
  }
});

test('SQLite persists vlsm_configs and automatically syncs vlsm_allocations across edits and reload', async () => {
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    const initialAllocs = db.listVlsmAllocations(projectId);
    assert.equal(initialAllocs.length, 8);
    assert.equal(initialAllocs[0].networkAddress, '10.10.0.0');

    // Update base CIDR to a different /22 and verify allocations re-sync in SQLite
    db.updateVlsmConfig(projectId, { baseCidr: '172.16.0.0/22', wanP2pLinksCount: 2 });
    const updatedAllocs = db.listVlsmAllocations(projectId);
    assert.equal(updatedAllocs.length, 9);
    assert.equal(updatedAllocs[0].networkAddress, '172.16.0.0');

    // Verify blank project defaults to 192.168.10.0/24
    const blank = db.createBlankProject('New Blank Campus');
    assert.equal(db.getVlsmConfig(blank.id)?.baseCidr, '192.168.10.0/24');

    // Verify binary reload retains both vlsm_configs and vlsm_allocations
    const bytes = db.exportBytes();
    const reopened = await NetDesignDatabase.open(bytes);
    try {
      assert.equal(reopened.getVlsmConfig(projectId)?.baseCidr, '172.16.0.0/22');
      assert.equal(reopened.listVlsmAllocations(projectId).length, 9);
    } finally {
      reopened.close();
    }
  } finally {
    db.close();
  }
});

test('SQLite persists cli_options toggles and device settings across binary reload', async () => {
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    const initial = db.getCliOptions(projectId);
    assert.ok(initial);
    assert.equal(initial.enablePortSecurity, true);
    assert.equal(initial.enableInterVlanAcl, true);
    assert.equal(initial.enableSshHardening, true);

    db.updateCliOptions(projectId, {
      routerHostname: 'R1-HARAR',
      switchHostname: 'SW1-MAIN',
      enablePortSecurity: false,
      enableInterVlanAcl: false,
      enableSshHardening: false,
      enableOspf: true,
      dhcpReservedCount: 8,
    });

    const bytes = db.exportBytes();
    const reopened = await NetDesignDatabase.open(bytes);
    try {
      const saved = reopened.getCliOptions(projectId);
      assert.ok(saved);
      assert.equal(saved.routerHostname, 'R1-HARAR');
      assert.equal(saved.switchHostname, 'SW1-MAIN');
      assert.equal(saved.enablePortSecurity, false);
      assert.equal(saved.enableInterVlanAcl, false);
      assert.equal(saved.enableSshHardening, false);
      assert.equal(saved.enableOspf, true);
      assert.equal(saved.dhcpReservedCount, 8);
    } finally {
      reopened.close();
    }
  } finally {
    db.close();
  }
});

test('SQLite persists BOM overrides, recalculation from survey, HA toggle, and JSON backup import', async () => {
  const { serializeProjectBackup, validateAndParseProjectBackup } = await import(
    '../domain/projectBackup'
  );
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    const initialBom = db.listBomItems(projectId);
    assert.ok(initialBom.length >= 7);
    const routerRow = initialBom.find((b) => b.category === 'Router');
    assert.equal(routerRow?.quantity, 1);

    // Toggle HA Redundancy -> Router updates from 1 to 2 automatically
    db.updateProject(projectId, { bomRedundancyHa: true, exchangeRateEtbPerUsd: 135 });
    const haBom = db.listBomItems(projectId);
    assert.equal(haBom.find((b) => b.category === 'Router')?.quantity, 2);

    // Add custom item and edit quantity -> marks manual override and persists
    const custom = db.addCustomBomItem(projectId, {
      category: 'Other',
      modelName: 'Fiber SFP+ 10G Transceiver Pair',
      quantity: 4,
      unitPriceUsd: 110,
      notes: 'Plant Floor fiber uplink',
    });
    assert.ok(custom);
    db.updateBomItem(custom.id, { quantity: 6, unitPriceUsd: 95 });
    assert.equal(db.listBomItems(projectId).find((b) => b.id === custom.id)?.quantity, 6);

    // Export backup JSON and import as a brand new project (preserving existing project)
    const project = db.getProject(projectId)!;
    const rawBackup = serializeProjectBackup({
      project,
      departments: db.listDepartments(projectId),
      vlsmConfig: db.getVlsmConfig(projectId)!,
      vlsmAllocations: db.listVlsmAllocations(projectId),
      cliOptions: db.getCliOptions(projectId)!,
      bomItems: db.listBomItems(projectId),
    });

    const parsed = validateAndParseProjectBackup(rawBackup);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const imported = db.importProjectBackup(parsed.data);
      assert.equal(db.getProjectCount(), 2);
      assert.equal(db.getActiveProjectId(), imported.id);
      assert.equal(imported.organizationName, 'Harar Brewery S.C. (Imported)');
      assert.equal(imported.exchangeRateEtbPerUsd, 135);
      assert.equal(db.listDepartments(imported.id).length, 5);
      assert.equal(db.listVlsmAllocations(imported.id).length, 8);
      assert.ok(
        db.listBomItems(imported.id).some((b) => b.modelName === 'Fiber SFP+ 10G Transceiver Pair'),
      );
    }

    // Recalculate from survey resets overrides back to auto-calculated rows
    db.recalculateBomFromSurvey(projectId);
    const resetBom = db.listBomItems(projectId);
    assert.equal(resetBom.every((b) => !b.isManualOverride), true);
    assert.equal(
      resetBom.some((b) => b.modelName === 'Fiber SFP+ 10G Transceiver Pair'),
      false,
    );
  } finally {
    db.close();
  }
});

test('Stage 5: SQLite persists GPS coordinates, feeds fiber cable meters into BOM, and round-trips sitePhotos in JSON backup', async () => {
  const { serializeProjectBackup, validateAndParseProjectBackup } = await import(
    '../domain/projectBackup'
  );
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    const project = db.getProject(projectId)!;
    assert.ok(project.gpsLatitude != null && project.gpsLongitude != null);

    // Harar sample has Production & Bottling IDF > 90m routed -> automatic Fiber Optic Cable + SFP Pair in BOM
    const bom = db.listBomItems(projectId);
    const fiberRow = bom.find((b) => b.modelName.includes('Fiber Optic Cable'));
    const sfpRow = bom.find((b) => b.modelName.includes('Fiber SFP Transceiver Pair'));
    assert.ok(fiberRow, 'Expected GPS-derived Fiber Optic Cable row in BOM');
    assert.ok(fiberRow.quantity >= 150, `Expected routed fiber meters >= 150, got ${fiberRow.quantity}`);
    assert.equal(sfpRow?.quantity, 1);

    // Pin Logistics & Warehouse ~300m away -> auto-recalculates BOM with 2 fiber links
    const depts = db.listDepartments(projectId);
    const warehouse = depts.find((d) => d.name === 'Logistics & Warehouse')!;
    db.updateDepartmentGps(warehouse.id, {
      gpsLatitude: 9.3165,
      gpsLongitude: 42.1182,
      gpsAltitudeMeters: 1882,
      gpsAccuracyMeters: 4,
      gpsCapturedAtEpochMs: Date.now(),
    });
    const updatedBom = db.listBomItems(projectId);
    const updatedSfp = updatedBom.find((b) => b.modelName.includes('Fiber SFP Transceiver Pair'));
    assert.equal(updatedSfp?.quantity, 2);

    // Add department-tagged Site Survey Photo Evidence
    db.addSitePhoto(projectId, {
      localFilePath: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      caption: 'Warehouse IDF Conduit Entry',
      category: 'Cabling Path',
      departmentId: warehouse.id,
      departmentName: warehouse.name,
    });

    // Serialize + validate + import backup and verify GPS + sitePhotos survive intact
    const backupJson = serializeProjectBackup({
      project: db.getProject(projectId)!,
      departments: db.listDepartments(projectId),
      sitePhotos: db.listSitePhotos(projectId),
      vlsmConfig: db.getVlsmConfig(projectId)!,
      vlsmAllocations: db.listVlsmAllocations(projectId),
      cliOptions: db.getCliOptions(projectId)!,
      bomItems: db.listBomItems(projectId),
    });
    const parsed = validateAndParseProjectBackup(backupJson);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const imported = db.importProjectBackup(parsed.data);
      assert.equal(imported.gpsLatitude, project.gpsLatitude);
      const importedPhotos = db.listSitePhotos(imported.id);
      assert.equal(importedPhotos.length, 1);
      assert.equal(importedPhotos[0].category, 'Cabling Path');
      assert.equal(importedPhotos[0].departmentName, 'Logistics & Warehouse');
      assert.equal(importedPhotos[0].caption, 'Warehouse IDF Conduit Entry');
    }
  } finally {
    db.close();
  }
});

test('Stage 6: SQLite persists audio_memos, compass_bearings, observed_connection_type, cascade delete, and JSON backup round-trip', async () => {
  const { serializeProjectBackup, validateAndParseProjectBackup } = await import(
    '../domain/projectBackup'
  );
  const db = await NetDesignDatabase.open();
  try {
    const projectId = db.insertHararBrewerySample();
    const depts = db.listDepartments(projectId);
    const firstDept = depts[0];
    assert.ok(firstDept);

    db.updateProject(projectId, { observedConnectionType: 'Wi-Fi (~24 Mbps, 35ms RTT)' });
    assert.equal(db.getProject(projectId)?.observedConnectionType, 'Wi-Fi (~24 Mbps, 35ms RTT)');

    const memo = db.addAudioMemo(projectId, {
      title: 'Plant Manager Interview',
      audioDataUrl:
        'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////',
      mimeType: 'audio/webm',
      durationSeconds: 42,
      departmentId: firstDept.id,
      departmentName: firstDept.name,
    });
    assert.equal(db.listAudioMemos(projectId).length, 1);
    assert.equal(db.listAudioMemos(projectId)[0].title, 'Plant Manager Interview');

    const bearing = db.addCompassBearing(projectId, {
      label: 'Admin MDF to Plant Floor Bridge',
      headingDegrees: 45,
      cardinal: 'NE',
      notes: 'Clear line of sight over courtyard',
    });
    assert.equal(db.listCompassBearings(projectId).length, 1);
    assert.equal(db.listCompassBearings(projectId)[0].headingDegrees, 45);
    assert.equal(db.listCompassBearings(projectId)[0].cardinal, 'NE');

    // Verify binary SQLite export/reload preserves Stage 6 tables
    const reopened = await NetDesignDatabase.open(db.exportBytes());
    try {
      assert.equal(reopened.listAudioMemos(projectId).length, 1);
      assert.equal(reopened.listCompassBearings(projectId).length, 1);
      assert.equal(
        reopened.getProject(projectId)?.observedConnectionType,
        'Wi-Fi (~24 Mbps, 35ms RTT)',
      );
    } finally {
      reopened.close();
    }

    // Verify JSON backup round-trips audioMemos and compassBearings
    const rawBackup = serializeProjectBackup({
      project: db.getProject(projectId)!,
      departments: db.listDepartments(projectId),
      sitePhotos: db.listSitePhotos(projectId),
      audioMemos: db.listAudioMemos(projectId),
      compassBearings: db.listCompassBearings(projectId),
      vlsmConfig: db.getVlsmConfig(projectId)!,
      vlsmAllocations: db.listVlsmAllocations(projectId),
      cliOptions: db.getCliOptions(projectId)!,
      bomItems: db.listBomItems(projectId),
    });
    const parsed = validateAndParseProjectBackup(rawBackup);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const imported = db.importProjectBackup(parsed.data);
      assert.equal(db.listAudioMemos(imported.id).length, 1);
      assert.equal(db.listCompassBearings(imported.id).length, 1);
      assert.equal(imported.observedConnectionType, 'Wi-Fi (~24 Mbps, 35ms RTT)');

      // Foreign-key cascade delete removes memos and bearings with project
      db.deleteProject(imported.id);
      assert.equal(db.listAudioMemos(imported.id).length, 0);
      assert.equal(db.listCompassBearings(imported.id).length, 0);
    }

    // Individual deletes work cleanly
    db.deleteAudioMemo(memo.id);
    db.deleteCompassBearing(bearing.id);
    assert.equal(db.listAudioMemos(projectId).length, 0);
    assert.equal(db.listCompassBearings(projectId).length, 0);
  } finally {
    db.close();
  }
});




