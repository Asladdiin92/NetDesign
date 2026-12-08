export const SQLITE_SCHEMA_STATEMENTS: readonly string[] = [
  `PRAGMA foreign_keys = ON;`,

  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    organization_name TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT 'Haramaya',
    custom_location TEXT NOT NULL DEFAULT '',
    project_type TEXT NOT NULL DEFAULT 'Upgrade',
    isp_name TEXT NOT NULL DEFAULT 'Ethio Telecom',
    current_bandwidth_mbps REAL NOT NULL DEFAULT 20.0,
    bottleneck_1 TEXT NOT NULL DEFAULT '',
    bottleneck_2 TEXT NOT NULL DEFAULT '',
    bottleneck_3 TEXT NOT NULL DEFAULT '',
    surveyor_notes TEXT NOT NULL DEFAULT '',
    exchange_rate_etb_per_usd REAL NOT NULL DEFAULT 130.0,
    bom_redundancy_ha INTEGER NOT NULL DEFAULT 0,
    gps_latitude REAL,
    gps_longitude REAL,
    gps_altitude_m REAL,
    gps_accuracy_m REAL,
    gps_captured_at_ms INTEGER,
    observed_connection_type TEXT NOT NULL DEFAULT '',
    created_at_epoch_ms INTEGER NOT NULL,
    updated_at_epoch_ms INTEGER NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    building_or_floor TEXT NOT NULL DEFAULT 'Main Building',
    current_pcs INTEGER NOT NULL DEFAULT 0,
    projected_users INTEGER NOT NULL DEFAULT 10,
    voip_required INTEGER NOT NULL DEFAULT 0,
    wifi_required INTEGER NOT NULL DEFAULT 1,
    gps_latitude REAL,
    gps_longitude REAL,
    gps_altitude_m REAL,
    gps_accuracy_m REAL,
    gps_captured_at_ms INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_departments_project_id ON departments(project_id);`,

  `CREATE TABLE IF NOT EXISTS site_photos (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    department_id TEXT,
    department_name TEXT NOT NULL DEFAULT '',
    local_file_path TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'MDF/IDF Rack',
    created_at_epoch_ms INTEGER NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_site_photos_project_id ON site_photos(project_id);`,

  `CREATE TABLE IF NOT EXISTS audio_memos (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    department_id TEXT,
    department_name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    audio_data_url TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'audio/webm',
    duration_seconds REAL NOT NULL DEFAULT 0,
    created_at_epoch_ms INTEGER NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_audio_memos_project_id ON audio_memos(project_id);`,

  `CREATE TABLE IF NOT EXISTS compass_bearings (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    label TEXT NOT NULL,
    heading_degrees REAL NOT NULL,
    cardinal TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at_epoch_ms INTEGER NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_compass_bearings_project_id ON compass_bearings(project_id);`,

  `CREATE TABLE IF NOT EXISTS vlsm_configs (
    project_id TEXT PRIMARY KEY,
    base_cidr TEXT NOT NULL DEFAULT '192.168.10.0/24',
    growth_buffer_percent REAL NOT NULL DEFAULT 0.0,
    vlan_start_id INTEGER NOT NULL DEFAULT 10,
    vlan_step INTEGER NOT NULL DEFAULT 10,
    voice_vlan_mode TEXT NOT NULL DEFAULT 'shared_single',
    shared_voice_vlan_id INTEGER NOT NULL DEFAULT 100,
    voice_vlan_offset INTEGER NOT NULL DEFAULT 100,
    native_vlan_id INTEGER NOT NULL DEFAULT 99,
    management_vlan_id INTEGER NOT NULL DEFAULT 999,
    include_mgmt_subnet INTEGER NOT NULL DEFAULT 1,
    mgmt_hosts_needed INTEGER NOT NULL DEFAULT 14,
    wan_p2p_links_count INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS vlsm_allocations (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    department_id TEXT,
    label TEXT NOT NULL,
    kind TEXT NOT NULL,
    needed_hosts INTEGER NOT NULL,
    allocated_hosts INTEGER NOT NULL,
    cidr_prefix INTEGER NOT NULL,
    subnet_mask TEXT NOT NULL,
    wildcard_mask TEXT NOT NULL,
    network_address TEXT NOT NULL,
    gateway_ip TEXT NOT NULL,
    first_usable_ip TEXT NOT NULL,
    last_usable_ip TEXT NOT NULL,
    broadcast_address TEXT NOT NULL,
    data_vlan_id INTEGER,
    voice_vlan_id INTEGER,
    utilization_pct REAL NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
  );`,

  `CREATE INDEX IF NOT EXISTS idx_vlsm_allocations_project_id ON vlsm_allocations(project_id);`,

  `CREATE TABLE IF NOT EXISTS cli_options (
    project_id TEXT PRIMARY KEY,
    router_hostname TEXT NOT NULL DEFAULT 'R1-CORE',
    switch_hostname TEXT NOT NULL DEFAULT 'SW1-DIST',
    router_lan_interface TEXT NOT NULL DEFAULT 'GigabitEthernet0/0',
    router_wan_interface TEXT NOT NULL DEFAULT 'GigabitEthernet0/1',
    switch_uplink_interface TEXT NOT NULL DEFAULT 'GigabitEthernet0/1',
    dns_server_ip TEXT NOT NULL DEFAULT '8.8.8.8',
    tftp_option_150_ip TEXT NOT NULL DEFAULT '',
    dhcp_reserved_count INTEGER NOT NULL DEFAULT 5,
    enable_ssh_hardening INTEGER NOT NULL DEFAULT 1,
    enable_port_security INTEGER NOT NULL DEFAULT 1,
    enable_inter_vlan_acl INTEGER NOT NULL DEFAULT 1,
    enable_nat_overload INTEGER NOT NULL DEFAULT 1,
    enable_ospf INTEGER NOT NULL DEFAULT 0,
    ospf_process_id INTEGER NOT NULL DEFAULT 1,
    domain_name TEXT NOT NULL DEFAULT 'netdesign.local',
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS bom_overrides (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    category TEXT NOT NULL,
    model_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price_usd REAL NOT NULL,
    is_manual_override INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );`,

  `CREATE INDEX IF NOT EXISTS idx_bom_overrides_project_id ON bom_overrides(project_id);`,

  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`,
];
