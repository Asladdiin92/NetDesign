# NetDesign Companion — Offline Android Implementation Specification

## Document Control & Build Target

| Field | Specification |
|---|---|
| **App Name** | **NetDesign Companion** |
| **Target Platform** | Native Android (Kotlin, Jetpack Compose, Material 3, Min SDK 26 / Target SDK 35) |
| **Architecture Mode** | **100% Offline-First, Standalone Single-APK** (Zero backend servers, zero login walls, zero cloud dependencies) |
| **Local Persistence** | Room SQLite Database (with safe schema defaults) + App-Private Photo Storage |
| **Domain Purpose** | University Network Design Project Workbench (Phases 1–4 PPDIOO for Harar Brewery, Haramaya, Harar, and Dire Dawa institutional projects) |
| **Primary Output** | Ready-to-submit Site Survey Summaries, Exact VLSM Subnet/VLAN Tables, Syntax-Validated Cisco Packet Tracer IOS Scripts, Hardware BOM Estimates, and Markdown/CSV/TXT/JSON Exports |

---

## Executive Summary & Strict Scope Boundaries

**NetDesign Companion** is a fast, reliable, offline engineering utility built specifically to help university IT student groups complete Phases 1 through 4 of their Network Design project accurately and on schedule.

### Hard Scope Guardrails (DO NOT ADD)
To keep the app lightweight, bug-free, and focused entirely on network engineering:
1. **NO Backend Server:** Do not generate FastAPI, Node.js, REST APIs, or external HTTP services.
2. **NO Authentication / Login Screens:** Launch directly into the active project workspace.
3. **NO Cloud Database Sync Required:** Store all projects, departments, subnet plans, CLI options, BOM rows, and site photos locally on-device using Room SQLite.
4. **NO External AI API Calls:** Every calculation (VLSM math, VLAN assignment, Cisco IOS generation, IOS linting, bandwidth sizing, and BOM estimation) must run **100% deterministically on-device in Kotlin**.

### Core Reactive Principle (Single Source of Truth)
All four tabs share one reactive state flow driven by the active project in Room:
* Editing a department in **Tab 1 (Site Survey)** automatically updates **Tab 2 (VLSM Subnets)**, **Tab 3 (Cisco Packet Tracer CLI)**, and **Tab 4 (BOM & Export Hub)** in real time.

---

# PART I: Functional Requirements Matrix

## 1.1 Project Management (Multi-Project Support)
* **`FR-001` Multi-Project Switcher:** Users can create, open, rename, duplicate, and delete multiple independent Network Design projects from a Top AppBar Project Switcher bottom sheet.
* **`FR-002` Pre-Loaded Demo Preset:** Include a one-tap **"Load Harar Brewery Sample"** button on the empty state / project switcher so students and instructors can test all 4 tabs immediately.

## 1.2 Tab 1 — Site Survey & Interview Helper (Phases 1 & 2)
* **`FR-101` Institution Form:**
  * Organization Name (text, required)
  * Location selector: `Haramaya`, `Harar`, `Dire Dawa`, or `Custom` (reveals custom text field)
  * Project Type segmented control: `New`, `Upgrade`, `Modification`
  * ISP Name (default `Ethio Telecom`, editable) & Current Bandwidth in Mbps (numeric)
  * Top 3 Network Bottlenecks (3 dedicated text inputs)
  * General Surveyor Notes (multi-line optional field)
* **`FR-102` Dynamic Department List:** Add, edit, reorder, and delete department rows. Each row stores:
  * Department Name (unique per project)
  * Building / Floor label (optional, default `Main Building`)
  * Current PCs (integer $\ge 0$)
  * 3–5 Year Projected Users (integer $\ge 1$)
  * VoIP Required (checkbox/toggle)
  * Wi-Fi Required (checkbox/toggle)
* **`FR-103` Validation & Bandwidth Advisory:**
  * Prevent negative PC counts or blank department names.
  * Show a non-blocking amber warning pill if `Projected Users < Current PCs`.
  * Compute and display an offline **Recommended Institutional Bandwidth** badge comparing current Mbps against projected user demand.
* **`FR-104` Local Site Photos Strip:** Allow capturing or picking local photos (server racks, cabling, floorplans) with category tags (`Rack`, `Cabling`, `Floorplan`, `Equipment`) stored in app-private storage for field reference.
* **`FR-105` Generate Survey Summary:** Button that formats all Phase 1 & 2 metadata, bottlenecks, totals, growth percentages, and design drivers into a clean Markdown report preview sheet with **Copy** and **Share** buttons.

## 1.3 Tab 2 — Automatic VLSM Subnetting Engine (Phase 3.1)
* **`FR-201` Base Network Input:** Accept any valid IPv4 CIDR string (e.g., `192.168.1.0/24`, `10.10.0.0/22`, `172.16.0.0/20`) with quick-preset chips. Automatically normalize host bits if a non-network address is entered (with an informational note).
* **`FR-202` Descending VLSM Allocation:** Read all departments from Tab 1, apply optional growth buffer ($0\%$ default, configurable $0\text{--}100\%$), sort strictly in **descending order of needed hosts**, and execute exact 32-bit unsigned VLSM allocation with zero overlap.
* **`FR-203` VLAN & Infrastructure Subnets:**
  * Assign Data VLAN IDs sequentially (`10, 20, 30, ...`, configurable start & step).
  * Support VoIP VLAN allocation in two modes: **Shared Voice VLAN (`100`)** (default, saves IP space) or **Per-Department Voice VLAN (`Data VLAN + 100`)**.
  * Support optional **Management VLAN (`999`)** subnet (default 14 hosts) and **WAN Point-to-Point `/30` links** (configurable count, default 1).
  * Reserve **Native VLAN (`99`)** for 802.1Q trunking.
* **`FR-204` Overflow Guard:** If total allocated addresses exceed the Base CIDR block, display a clear red capacity error card showing `Required vs. Available` addresses and a one-tap button to expand to the minimum fitting prefix (e.g., *"Switch to `/22`"*).
* **`FR-205` Interactive VLSM Data Table:** Scrollable table with sticky Department column showing:
  1. Department / Subnet Label
  2. Needed Hosts vs. Allocated Hosts (+ Utilization `%`)
  3. Subnet Mask & CIDR (`/24`, `/25`, `/26`, etc.)
  4. Network Address
  5. Usable Host Range (`First IP - Last IP`) & Default Gateway
  6. Broadcast Address
  7. Assigned Data VLAN ID & Voice VLAN ID
  * Tapping any row opens a **Subnet Detail Sheet** showing binary subnet mask, wildcard mask, and usable lease breakdown.
* **`FR-206` Copy & Export Subnet Table:** Buttons for **Copy Markdown Table** and **Copy CSV**.

## 1.4 Tab 3 — Cisco Packet Tracer CLI Generator & Offline Linter (Phase 4)
* **`FR-301` Live CLI Compilation:** Automatically compile syntax-validated Cisco Packet Tracer (IOS 15.x) scripts directly from Tab 2's active VLSM table across 3 device views:
  1. **Core Router (Router-on-a-Stick + DHCP + NAT/Routing)**
  2. **Distribution Switch (Catalyst 2960/3560 — VLAN DB, Management SVI, 802.1Q Trunk)**
  3. **Access Switch Templates (Per-Department Access Ports, Voice VLAN, PortFast, BPDU Guard, Port Security)**
* **`FR-302` Router-on-a-Stick (ROAS):** Physical parent GigabitEthernet interface (`no ip address`, `no shutdown`), Native VLAN sub-interface (`encapsulation dot1Q 99 native`), and one sub-interface per VLAN (`encapsulation dot1Q <vlan>`, first usable IP as gateway, descriptive label).
* **`FR-303` DHCP Server Configuration:** `ip dhcp excluded-address` (auto-clamped for small subnets so leases are never exhausted), `ip dhcp pool <NAME>`, `network`, `default-router`, `dns-server`, and `option 150 ip <tftp_ip>` on Voice VLAN pools.
* **`FR-304` Configurable Engineering Toggles:**
  * Hostnames (`R1-CORE`, `SW1-DIST`), LAN/WAN interface names, DNS IP (`8.8.8.8`), Reserved static IP count (default 5).
  * Feature toggles: `SSHv2 Hardening`, `Port Security`, `NAT/PAT Overload`, `OSPFv2 Routing`, `Unused Port Shutdown`.
* **`FR-305` Offline Deterministic IOS Linter:** Runs 7 validation checks against generated scripts before display and surfaces a green **"0 Errors — Packet Tracer Verified"** badge or an expandable list of warnings.
* **`FR-306` Copy & Export CLI:** One-tap **Copy Device CLI**, **Copy All Devices**, and **Share `.txt` Script**.

## 1.5 Tab 4 — BOM Estimator, Project Report & Export Hub
* **`FR-401` Automated Bill of Materials (BOM):** Calculates recommended hardware quantities from Tab 1 & Tab 2 (24/48-port switches with 20% spare-port headroom, PoE+ flagged for VoIP/Wi-Fi departments, Core Router, Wireless APs at 1 per 25 Wi-Fi users, Cat6 cable boxes, Patch Panels, 19" Rack, UPS) with editable quantities and **USD / ETB** pricing.
* **`FR-402` Unified Offline Export Hub:** One-tap generation and Android Share Sheet export of:
  1. **Complete Phase 1–4 Project Report (`.md` + Printable PDF)**
  2. **VLSM Subnet Spreadsheet (`.csv`)**
  3. **Complete Cisco Packet Tracer CLI Bundle (`.txt`)**
  4. **Project Backup File (`.ndc.json`)** with full **Import `.ndc.json`** support so teammates can share projects offline via Telegram or Bluetooth.

---

# PART II: Native Android Architecture (Kotlin + Jetpack Compose)

## 2.1 Technology Stack

| Layer | Technology |
|---|---|
| **Language** | Kotlin 2.x (Coroutines + `StateFlow`) |
| **UI Framework** | Jetpack Compose + Material 3 (`NavigationBar`, `SegmentedButton`, `ModalBottomSheet`) |
| **Architecture** | Single-Activity MVVM + Clean Domain Layer (Pure Kotlin engines) |
| **Local Database** | Room (`androidx.room`) backed by SQLite (WAL mode, Foreign Keys ON) |
| **File Sharing & PDF** | Android `FileProvider` + `Intent.ACTION_SEND` + Android `PdfDocument` API |
| **Serialization** | `kotlinx.serialization.json` (for `.ndc.json` project import/export) |
| **Testing** | JUnit 5 / JUnit 4 unit tests for VLSM math, IOS Compiler, IOS Linter, and BOM Sizing |

## 2.2 Clean Package Structure

```text
app/src/main/java/com/netdesign/companion/
├── MainActivity.kt
├── NetDesignApp.kt
├── ui/
│   ├── theme/
│   │   ├── Theme.kt                  # Material 3 Dark/Light engineering palette
│   │   └── Type.kt                   # Clean sans-serif UI + monospace CLI typography
│   ├── navigation/
│   │   └── MainScaffold.kt           # TopAppBar (Project Switcher) + 4-Tab Bottom NavigationBar
│   ├── projects/
│   │   └── ProjectSwitcherSheet.kt   # Create, Rename, Duplicate, Delete, Load Sample
│   ├── tab1_survey/
│   │   ├── SurveyScreen.kt           # Org form, Bottlenecks, Dept cards, Photo strip
│   │   ├── DepartmentEditorSheet.kt  # Add/Edit department modal
│   │   └── SurveySummarySheet.kt     # Phase 1 & 2 Markdown preview + Copy/Share
│   ├── tab2_vlsm/
│   │   ├── VlsmScreen.kt             # Base CIDR input, Capacity bar, Settings accordion
│   │   ├── VlsmDataTable.kt          # Horizontally scrollable table + sticky Dept column
│   │   └── SubnetDetailSheet.kt      # Binary mask, wildcard, usable IP breakdown
│   ├── tab3_cli/
│   │   ├── CliScreen.kt              # Device selector, Feature toggles, Linter banner
│   │   ├── CliOptionsSheet.kt        # Hostnames, interfaces, DNS, reserved IP count
│   │   └── IosCodeViewer.kt          # Monospace dark terminal card with syntax highlighting
│   └── tab4_export/
│       ├── ExportHubScreen.kt        # Sub-tabs: BOM & Budget | Reports & Backup
│       └── BomEditorDialog.kt        # Edit unit prices (USD/ETB) and quantities
├── domain/
│   ├── model/
│   │   └── DomainModels.kt           # Immutable Kotlin data classes
│   ├── engine/
│   │   ├── BandwidthEstimator.kt     # Phase 2 offline bandwidth formula
│   │   ├── SurveySummaryFormatter.kt # Phase 1 & 2 Markdown report generator
│   │   ├── VlsmEngine.kt             # Pure 32-bit unsigned bitwise VLSM engine
│   │   ├── VlsmExporter.kt           # Markdown & RFC-4180 CSV serializers
│   │   ├── CiscoIosCompiler.kt       # Packet Tracer IOS 15.x script compiler
│   │   ├── CiscoIosLinter.kt         # 7-rule offline IOS validator
│   │   ├── BomSizingEngine.kt        # Hardware quantity & cost calculator
│   │   └── MasterReportBuilder.kt    # Full Phase 1-4 report + JSON backup serializer
├── data/
│   ├── local/
│   │   ├── AppDatabase.kt            # Room database definition (version = 1)
│   │   ├── Entities.kt               # Room @Entity definitions
│   │   ├── Daos.kt                   # Reactive Flow-based Room @Dao interfaces
│   │   └── SampleDataSeeder.kt       # Harar Brewery S.C. realistic demo preset
│   └── repository/
│       └── NetDesignRepository.kt    # Single repository coordinating Room & photo files
└── viewmodel/
    └── NetDesignViewModel.kt         # Unified reactive StateFlow orchestrator
```

---

# PART III: Room SQLite Database Specification

All foreign keys use `onDelete = ForeignKey.CASCADE` so deleting a project cleans up all child rows automatically.

## 3.1 Room Entities (`Entities.kt`)

```kotlin
@Entity(tableName = "projects")
data class ProjectEntity(
    @PrimaryKey val id: String,
    val organizationName: String,
    val location: String = "Haramaya",          // Haramaya | Harar | Dire Dawa | Custom
    val customLocation: String = "",
    val projectType: String = "Upgrade",        // New | Upgrade | Modification
    val ispName: String = "Ethio Telecom",
    val currentBandwidthMbps: Double = 20.0,
    val bottleneck1: String = "",
    val bottleneck2: String = "",
    val bottleneck3: String = "",
    val surveyorNotes: String = "",
    val exchangeRateEtbPerUsd: Double = 125.0,
    val createdAtEpochMs: Long,
    val updatedAtEpochMs: Long
)

@Entity(
    tableName = "departments",
    foreignKeys = [ForeignKey(
        entity = ProjectEntity::class,
        parentColumns = ["id"],
        childColumns = ["projectId"],
        onDelete = ForeignKey.CASCADE
    )],
    indices = [Index("projectId")]
)
data class DepartmentEntity(
    @PrimaryKey val id: String,
    val projectId: String,
    val name: String,
    val buildingOrFloor: String = "Main Building",
    val currentPcs: Int = 0,
    val projectedUsers: Int = 10,
    val voipRequired: Boolean = false,
    val wifiRequired: Boolean = true,
    val sortOrder: Int = 0
)

@Entity(
    tableName = "site_photos",
    foreignKeys = [ForeignKey(
        entity = ProjectEntity::class,
        parentColumns = ["id"],
        childColumns = ["projectId"],
        onDelete = ForeignKey.CASCADE
    )],
    indices = [Index("projectId")]
)
data class SitePhotoEntity(
    @PrimaryKey val id: String,
    val projectId: String,
    val localFilePath: String,
    val caption: String = "",
    val category: String = "Rack",              // Rack | Cabling | Floorplan | Equipment
    val createdAtEpochMs: Long
)

@Entity(
    tableName = "vlsm_configs",
    foreignKeys = [ForeignKey(
        entity = ProjectEntity::class,
        parentColumns = ["id"],
        childColumns = ["projectId"],
        onDelete = ForeignKey.CASCADE
    )]
)
data class VlsmConfigEntity(
    @PrimaryKey val projectId: String,
    val baseCidr: String = "192.168.1.0/24",
    val growthBufferPercent: Double = 0.0,
    val vlanStartId: Int = 10,
    val vlanStep: Int = 10,
    val voiceVlanMode: String = "shared_single", // shared_single | per_department
    val sharedVoiceVlanId: Int = 100,
    val voiceVlanOffset: Int = 100,
    val nativeVlanId: Int = 99,
    val managementVlanId: Int = 999,
    val includeMgmtSubnet: Boolean = true,
    val mgmtHostsNeeded: Int = 14,
    val wanP2pLinksCount: Int = 1
)

@Entity(
    tableName = "cli_options",
    foreignKeys = [ForeignKey(
        entity = ProjectEntity::class,
        parentColumns = ["id"],
        childColumns = ["projectId"],
        onDelete = ForeignKey.CASCADE
    )]
)
data class CliOptionsEntity(
    @PrimaryKey val projectId: String,
    val routerHostname: String = "R1-CORE",
    val switchHostname: String = "SW1-DIST",
    val routerLanInterface: String = "GigabitEthernet0/0",
    val routerWanInterface: String = "GigabitEthernet0/1",
    val switchUplinkInterface: String = "GigabitEthernet0/1",
    val dnsServerIp: String = "8.8.8.8",
    val tftpOption150Ip: String = "",
    val dhcpReservedCount: Int = 5,
    val enableSshHardening: Boolean = true,
    val enablePortSecurity: Boolean = true,
    val enableNatOverload: Boolean = true,
    val enableOspf: Boolean = false,
    val ospfProcessId: Int = 1,
    val domainName: String = "netdesign.local"
)

@Entity(
    tableName = "bom_overrides",
    foreignKeys = [ForeignKey(
        entity = ProjectEntity::class,
        parentColumns = ["id"],
        childColumns = ["projectId"],
        onDelete = ForeignKey.CASCADE
    )],
    indices = [Index("projectId")]
)
data class BomItemEntity(
    @PrimaryKey val id: String,
    val projectId: String,
    val category: String,                       // Router | Switch | AP | Cabling | Rack | UPS
    val modelName: String,
    val quantity: Int,
    val unitPriceUsd: Double,
    val isManualOverride: Boolean = false,
    val notes: String = ""
)
```

---

# PART IV: Tab 1 — Site Survey & Interview Helper (LLD)

## 4.1 Validation & Calculations
1. **Sanitized Cisco Identifier Helper:** Convert any department name into a Packet Tracer–safe uppercase token:
   * Replace non-alphanumeric runs with `_`, trim leading/trailing `_`, uppercase, truncate to 24 characters (e.g., `"Quality Control & Lab"` $\to$ `QUALITY_CONTROL_LAB`).
2. **Department Growth Percentage:**
   $$G_i = \begin{cases} 100\% & \text{if } \text{currentPcs}_i = 0 \\ \frac{\text{projectedUsers}_i - \text{currentPcs}_i}{\text{currentPcs}_i} \times 100\% & \text{otherwise} \end{cases}$$
3. **Offline Bandwidth Recommendation Heuristic:**
   $$B_{\text{rec}} = \left(\sum_{i=1}^{k} U_i \times 1.5\text{ Mbps} \times 0.35\right) + \left(\sum_{i \in \text{VoIP}} U_i \times 0.1\text{ Mbps} \times 0.25\right)$$
   * Display **Adequate** (green) if $B_{\text{current}} \ge B_{\text{rec}}$, **Tight** (amber) if $0.5 B_{\text{rec}} \le B_{\text{current}} < B_{\text{rec}}$, or **Upgrade Required** (red) if $B_{\text{current}} < 0.5 B_{\text{rec}}$.

## 4.2 Survey Summary Markdown Output Template
Tapping **"Generate Survey Summary"** produces:
* Header with Organization Name, Location, Project Type, Date, ISP, Current vs. Recommended Bandwidth.
* Numbered Top 3 Bottlenecks.
* Markdown Table of all Departments (`Department | Building | Current PCs | 3-5 Yr Users | Growth | VoIP | Wi-Fi`) with a bold **Totals** row.
* Auto-generated **Engineering Design Drivers** bullet list (PoE requirement count, Wireless AP coverage zones, VoIP QoS flags, WAN upgrade recommendation).

---

# PART V: Tab 2 — Automatic VLSM Subnetting Engine (LLD & Mathematical Proof)

## 5.1 Mathematical Specification

Given Base Network $A_{\text{base}} / P_{\text{base}}$ represented as an unsigned 32-bit integer (`Long` in Kotlin to avoid signed overflow):
* Total addresses in base block: $S_{\text{base}} = 2^{32 - P_{\text{base}}}$.
* For each subnet request needing $N_i$ usable hosts (after optional growth buffer $g\%$):
  $$N_i = \left\lceil U_i \times \left(1 + \frac{g}{100}\right) \right\rceil$$
  $$h_i = \max\left(2,\ \left\lceil \log_2(N_i + 2) \right\rceil\right), \quad p_i = 32 - h_i, \quad B_i = 2^{h_i}, \quad H_i = 2^{h_i} - 2$$
* **Feasibility Condition:** Allocation succeeds if and only if $\sum B_i \le S_{\text{base}}$.
* **Alignment Guarantee:** Sorting all requests strictly in **descending order of** $B_i$ guarantees every sequential cursor lands on an exact power-of-two boundary (`cursor % B_i == 0`), ensuring zero gaps and zero overlaps.

## 5.2 Exact Kotlin Bitwise Reference Implementation (`VlsmEngine.kt`)

Use Kotlin `Long` (64-bit) masked with `0xFFFFFFFFL` so bit shifts never overflow into negative signed 32-bit integers.

```kotlin
object VlsmEngine {

    data class ParsedCidr(
        val networkLong: Long,
        val prefix: Int,
        val wasNormalized: Boolean,
        val normalizedCidr: String
    )

    fun parseCidr(input: String): Result<ParsedCidr> {
        val parts = input.trim().split("/")
        if (parts.size != 2) return Result.failure(IllegalArgumentException("Use format A.B.C.D/P"))
        val prefix = parts[1].toIntOrNull()
            ?: return Result.failure(IllegalArgumentException("Prefix must be an integer"))
        if (prefix !in 8..30) {
            return Result.failure(IllegalArgumentException("Prefix must be between /8 and /30"))
        }
        val octets = parts[0].split(".")
        if (octets.size != 4) return Result.failure(IllegalArgumentException("Invalid IPv4 address"))
        var rawIp = 0L
        for (octetStr in octets) {
            val octet = octetStr.toIntOrNull()
            if (octet == null || octet !in 0..255) {
                return Result.failure(IllegalArgumentException("Each octet must be 0..255"))
            }
            rawIp = (rawIp shl 8) or octet.toLong()
        }
        val mask = (0xFFFFFFFFL shl (32 - prefix)) and 0xFFFFFFFFL
        val networkLong = rawIp and mask
        val normalized = "${longToIpv4(networkLong)}/$prefix"
        return Result.success(
            ParsedCidr(
                networkLong = networkLong,
                prefix = prefix,
                wasNormalized = (rawIp != networkLong),
                normalizedCidr = normalized
            )
        )
    }

    fun calculate(
        baseCidr: String,
        departments: List<DepartmentEntity>,
        config: VlsmConfigEntity
    ): VlsmResult {
        val parsed = parseCidr(baseCidr).getOrElse {
            return VlsmResult.InvalidInput(it.message ?: "Invalid Base CIDR")
        }
        if (departments.isEmpty()) {
            return VlsmResult.Empty("Add at least one department in Tab 1 to calculate VLSM.")
        }

        val baseStart = parsed.networkLong
        val baseSize = 1L shl (32 - parsed.prefix)
        val baseEnd = baseStart + baseSize - 1L

        val requests = mutableListOf<VlsmRequest>()
        var nextVlan = config.vlanStartId

        for (dept in departments) {
            val needed = kotlin.math.ceil(
                dept.projectedUsers * (1.0 + config.growthBufferPercent / 100.0)
            ).toInt().coerceAtLeast(1)

            val dataVlan = nextVlan
            nextVlan += config.vlanStep

            val voiceVlan: Int? = if (dept.voipRequired) {
                if (config.voiceVlanMode == "per_department") {
                    dataVlan + config.voiceVlanOffset
                } else {
                    config.sharedVoiceVlanId
                }
            } else null

            requests.add(
                VlsmRequest(
                    departmentId = dept.id,
                    label = dept.name,
                    kind = AllocationKind.DATA,
                    neededHosts = needed,
                    dataVlanId = dataVlan,
                    voiceVlanId = voiceVlan
                )
            )

            if (dept.voipRequired && config.voiceVlanMode == "per_department") {
                requests.add(
                    VlsmRequest(
                        departmentId = dept.id,
                        label = "${dept.name} (Voice)",
                        kind = AllocationKind.VOICE,
                        neededHosts = needed,
                        dataVlanId = voiceVlan,
                        voiceVlanId = voiceVlan
                    )
                )
            }
        }

        if (config.voiceVlanMode == "shared_single") {
            val totalVoipUsers = departments.filter { it.voipRequired }.sumOf { it.projectedUsers }
            if (totalVoipUsers > 0) {
                requests.add(
                    VlsmRequest(
                        departmentId = null,
                        label = "Campus Voice (Shared)",
                        kind = AllocationKind.VOICE,
                        neededHosts = totalVoipUsers,
                        dataVlanId = config.sharedVoiceVlanId,
                        voiceVlanId = config.sharedVoiceVlanId
                    )
                )
            }
        }

        if (config.includeMgmtSubnet) {
            requests.add(
                VlsmRequest(
                    departmentId = null,
                    label = "Network Management",
                    kind = AllocationKind.MANAGEMENT,
                    neededHosts = config.mgmtHostsNeeded.coerceAtLeast(2),
                    dataVlanId = config.managementVlanId,
                    voiceVlanId = null
                )
            )
        }

        for (i in 1..config.wanP2pLinksCount) {
            requests.add(
                VlsmRequest(
                    departmentId = null,
                    label = "WAN Link #$i (P2P)",
                    kind = AllocationKind.WAN_P2P,
                    neededHosts = 2,
                    dataVlanId = null,
                    voiceVlanId = null
                )
            )
        }

        // Strict descending sort by neededHosts, deterministic tie-breaker by label
        val sorted = requests.sortedWith(
            compareByDescending<VlsmRequest> { it.neededHosts }.thenBy { it.label }
        )

        var cursor = baseStart
        var totalBlockAddresses = 0L
        val allocations = mutableListOf<SubnetAllocation>()

        for ((index, req) in sorted.withIndex()) {
            val hostBits = minHostBits(req.neededHosts)
            val prefix = 32 - hostBits
            val blockSize = 1L shl hostBits
            totalBlockAddresses += blockSize

            if (cursor % blockSize != 0L) {
                cursor = ((cursor / blockSize) + 1L) * blockSize
            }

            val netAddr = cursor
            val bcastAddr = cursor + blockSize - 1L
            if (bcastAddr > baseEnd) {
                val recBits = minTotalBits(totalBlockAddresses)
                val recPrefix = (32 - recBits).coerceIn(8, 30)
                return VlsmResult.Overflow(
                    baseCidr = parsed.normalizedCidr,
                    availableAddresses = baseSize,
                    requiredAddresses = totalBlockAddresses,
                    recommendedPrefix = recPrefix
                )
            }

            val maskLong = (0xFFFFFFFFL shl hostBits) and 0xFFFFFFFFL
            val wildcardLong = maskLong.inv() and 0xFFFFFFFFL
            val allocatedHosts = (blockSize - 2L).toInt()

            allocations.add(
                SubnetAllocation(
                    order = index + 1,
                    departmentId = req.departmentId,
                    label = req.label,
                    kind = req.kind,
                    neededHosts = req.neededHosts,
                    allocatedHosts = allocatedHosts,
                    cidrPrefix = prefix,
                    subnetMask = longToIpv4(maskLong),
                    wildcardMask = longToIpv4(wildcardLong),
                    networkAddress = longToIpv4(netAddr),
                    gatewayIp = longToIpv4(netAddr + 1L),
                    firstUsableIp = longToIpv4(netAddr + 1L),
                    lastUsableIp = longToIpv4(bcastAddr - 1L),
                    broadcastAddress = longToIpv4(bcastAddr),
                    dataVlanId = req.dataVlanId,
                    voiceVlanId = req.voiceVlanId,
                    utilizationPct = (req.neededHosts.toDouble() / allocatedHosts.toDouble()) * 100.0
                )
            )
            cursor = bcastAddr + 1L
        }

        val used = cursor - baseStart
        return VlsmResult.Success(
            baseCidr = parsed.normalizedCidr,
            wasNormalized = parsed.wasNormalized,
            allocations = allocations,
            usedAddresses = used,
            totalAddresses = baseSize,
            remainingAddresses = baseSize - used
        )
    }

    private fun minHostBits(neededHosts: Int): Int {
        var h = 2
        while (((1L shl h) - 2L) < neededHosts) h++
        return h
    }

    private fun minTotalBits(totalAddresses: Long): Int {
        var b = 2
        while ((1L shl b) < totalAddresses) b++
        return b
    }

    fun longToIpv4(v: Long): String =
        "${(v ushr 24) and 0xFF}.${(v ushr 16) and 0xFF}.${(v ushr 8) and 0xFF}.${v and 0xFF}"
}
```

## 5.3 Reference Test Case (Harar Brewery S.C. Pre-Loaded Preset)

Base Network: `10.10.0.0/22` ($1024$ total addresses), Shared Voice VLAN `100`, Management VLAN `999` (14 hosts), 1 WAN P2P link.

| # | Department / Subnet | Needed | Alloc | CIDR & Mask | Network | Gateway / Range | Broadcast | Data VLAN | Voice VLAN | Eff % |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Production & Bottling | 140 | 254 | `/24` (`255.255.255.0`) | `10.10.0.0` | `10.10.0.1` – `.254` | `10.10.0.255` | 10 | 100 | 55.1% |
| 2 | Campus Voice (Shared) | 253 | 254 | `/24` (`255.255.255.0`) | `10.10.1.0` | `10.10.1.1` – `.254` | `10.10.1.255` | 100 | 100 | 99.6% |
| 3 | Finance & Admin | 60 | 62 | `/26` (`255.255.255.192`) | `10.10.2.0` | `10.10.2.1` – `.62` | `10.10.2.63` | 20 | 100 | 96.8% |
| 4 | Quality Control & Lab | 35 | 62 | `/26` (`255.255.255.192`) | `10.10.2.64` | `10.10.2.65` – `.126` | `10.10.2.127` | 30 | 100 | 56.5% |
| 5 | Logistics & Warehouse | 28 | 30 | `/27` (`255.255.255.224`) | `10.10.2.128` | `10.10.2.129` – `.158` | `10.10.2.159` | 40 | — | 93.3% |
| 6 | IT & Server Room | 18 | 30 | `/27` (`255.255.255.224`) | `10.10.2.160` | `10.10.2.161` – `.190` | `10.10.2.191` | 50 | 100 | 60.0% |
| 7 | Network Management | 14 | 14 | `/28` (`255.255.255.240`) | `10.10.2.192` | `10.10.2.193` – `.206` | `10.10.2.207` | 999 | — | 100.0% |
| 8 | WAN Link #1 (P2P) | 2 | 2 | `/30` (`255.255.255.252`) | `10.10.2.208` | `10.10.2.209` – `.210` | `10.10.2.211` | — | — | 100.0% |

*(Total VoIP users = Production 140 + Finance 60 + QC 35 + IT 18 = 253 users $\implies$ `/24` cleanly allocates 254 hosts. Total addresses used: $724 / 1024 = 70.7\%$, leaving $300$ contiguous addresses free for future growth.)*

---

# PART VI: Tab 3 — Cisco Packet Tracer CLI Compiler & Offline Linter (LLD)

## 6.1 Compiler Generation Rules (Packet Tracer IOS 15.x Compatible)

### Device 1: Core Router (`R1-CORE` — Cisco 2911 / 4321)
1. **Base System & Hardening:** `hostname`, `no ip domain-lookup`, `service password-encryption`, `enable secret`, `banner motd`. If SSH toggle ON: `ip domain-name`, `username netadmin privilege 15 secret ...`, `crypto key generate rsa general-keys modulus 2048`, `ip ssh version 2`, `line vty 0 4` with `login local` and `transport input ssh`.
2. **Router-on-a-Stick Parent Interface:** Always emit `interface <routerLanInterface>`, `no ip address`, and `no shutdown` BEFORE sub-interfaces.
3. **Native VLAN Sub-Interface:** `interface <routerLanInterface>.<nativeVlanId>` with `encapsulation dot1Q <nativeVlanId> native` (no IP assigned).
4. **VLAN Sub-Interfaces:** For every `SubnetAllocation` with `dataVlanId != null`:
   * `interface <routerLanInterface>.<dataVlanId>`
   * `description VLAN<id>_<SANITIZED_NAME>`
   * `encapsulation dot1Q <dataVlanId>`
   * `ip address <gatewayIp> <subnetMask>`
   * Add `ip nat inside` if NAT Overload toggle is ON and kind is `DATA`.
5. **DHCP Excluded Addresses & Pools:** For every `DATA` and `VOICE` allocation:
   * Compute safe reserved count: `safeReserve = min(cliOptions.dhcpReservedCount, max(1, allocation.allocatedHosts - allocation.neededHosts))`.
   * Emit `ip dhcp excluded-address <firstUsableIp> <firstUsableIp + safeReserve - 1>` (or single IP if `safeReserve == 1`).
   * Emit `ip dhcp pool POOL_VLAN<id>_<SHORT_NAME>`, `network <net> <mask>`, `default-router <gatewayIp>`, `dns-server <dnsServerIp>`.
   * For `VOICE` allocations, add `option 150 ip <tftpIpOrVoiceGateway>`.
6. **WAN Uplink, Default Route & NAT Overload:** If a `WAN_P2P` allocation exists, configure `<routerWanInterface>` with `firstUsableIp`, `ip nat outside`, `no shutdown`, `ip route 0.0.0.0 0.0.0.0 <lastUsableIp>`, plus `access-list 10 permit <baseNet> <baseWildcard>` and `ip nat inside source list 10 interface <routerWanInterface> overload`.
7. **Optional OSPFv2:** If OSPF toggle ON, emit `router ospf <processId>`, `passive-interface default`, `no passive-interface <routerWanInterface>`, and `network <net> <wildcard> area 0` for every allocation.

### Device 2: Distribution Switch (`SW1-DIST` — Cisco Catalyst 2960)
1. **VLAN Database:** Create every Data VLAN, Voice VLAN, Native VLAN (`99`), and Management VLAN (`999`) with Packet Tracer–legal names (no spaces, $\le 32$ characters).
2. **Management SVI:** `interface vlan <managementVlanId>` using the **second usable IP** of the Management subnet (first usable is the Router gateway!) + `no shutdown` + `ip default-gateway <mgmtGatewayIp>`.
3. **802.1Q Uplink Trunk:** On `<switchUplinkInterface>`, emit `switchport mode trunk`, `switchport trunk native vlan <nativeVlanId>`, `switchport trunk allowed vlan <comma_sorted_vlans>`, `switchport nonegotiate`, `no shutdown`.

### Device 3: Access Switch Port Templates (`SW-ACCESS`)
* Generate one clean `interface range` template block per Data department:
  * `switchport mode access`
  * `switchport access vlan <dataVlanId>`
  * If `voiceVlanId != null`: `switchport voice vlan <voiceVlanId>`
  * `spanning-tree portfast` and `spanning-tree bpduguard enable`
  * If Port Security toggle ON: `switchport port-security`, `switchport port-security maximum <2 if VoIP else 1>`, `switchport port-security violation restrict`, `switchport port-security mac-address sticky`.
* Include an **Unused Ports Lockdown** block assigning spare ports to Native VLAN `99` with `shutdown`.

## 6.2 Offline Deterministic IOS Linter (`CiscoIosLinter.kt`)

| Rule ID | Validation Check | Severity |
|---|---|---|
| `IOS-001` | ROAS parent interface includes `no shutdown` and has no direct IP address. | Error |
| `IOS-002` | Every `ip dhcp excluded-address` range falls strictly inside its pool subnet and leaves $\ge \text{neededHosts}$ usable leases. | Error |
| `IOS-003` | Every router `encapsulation dot1Q <vlan>` exists in Switch VLAN DB and trunk `allowed vlan` list. | Error |
| `IOS-004` | Native VLAN ID matches on Router `encapsulation dot1Q <id> native` and Switch `switchport trunk native vlan <id>`. | Error |
| `IOS-005` | Port Security `maximum` is $\ge 2$ whenever `switchport voice vlan` is present. | Warning |
| `IOS-006` | All VLAN names contain zero spaces and length $\le 32$ characters. | Error |
| `IOS-007` | Switch Management SVI IP does not equal Router Management Gateway IP. | Error |

---

# PART VII: Tab 4 — BOM Estimator, Project Report & Export Hub (LLD)

## 7.1 Automated Offline BOM Sizing Rules (`BomSizingEngine.kt`)

| Hardware Item | Automatic Formula | Default Unit Price (USD) |
|---|---|---|
| **Core Router (ISR 4321 / 2911)** | $1$ if $\sum U_i \le 250$, else $2$ (redundant pair) | `$1,200` |
| **Distribution L3 Switch (Catalyst 3560/3650)** | $1$ if $\sum U_i \le 250$, else $2$ | `$1,800` |
| **Access Switches (24-Port PoE+ for VoIP/Wi-Fi)** | $\lceil (\sum_{i \in \text{VoIP}\lor\text{WiFi}} U_i \times 1.2) / 24 \rceil$ | `$650` |
| **Access Switches (24-Port Standard)** | $\lceil (\sum_{i \notin (\text{VoIP}\lor\text{WiFi})} U_i \times 1.2) / 24 \rceil$ | `$380` |
| **Dual-Band Wireless Access Points** | $\sum_{i \in \text{WiFi}} \max(1,\ \lceil U_i / 25 \rceil)$ | `$140` |
| **Cat6 UTP Cable Box (305m)** | $\lceil (\sum U_i \times 35 \times 1.15) / 305 \rceil$ | `$135` |
| **24-Port Cat6 Patch Panels** | $\lceil (\sum U_i \times 1.2) / 24 \rceil$ | `$45` |
| **19" Equipment Rack + 2kVA UPS** | $1$ (22U if $\le 150$ users, 42U if $> 150$ users) | `$850` |

* Users can toggle display currency between **USD (`$`)** and **ETB (`Br`)**, adjust the exchange rate, and tap any row to manually override quantity or price.

## 7.2 Export Hub Artifacts
1. **Complete Phase 1–4 Report (`.md` & PDF):** Combines Survey Summary, Bandwidth Analysis, VLSM Table, Complete Cisco IOS Scripts, BOM Table, and Packet Tracer Lab Verification Checklist.
2. **VLSM Table (`.csv`):** Opens directly in Excel / Google Sheets.
3. **Cisco CLI Bundle (`.txt`):** Ready to paste directly into Cisco Packet Tracer.
4. **Offline Teammate Backup (`.ndc.json`):** Full lossless JSON export & import via Android Storage Access Framework (`ActivityResultContracts.OpenDocument`).

---

# PART VIII: UI/UX Design Tokens & Interaction Details

* **Visual Style:** Clean modern Material 3 engineering aesthetic supporting both **Dark Mode** (default, crisp slate-charcoal surface `#0F172A` with cyan/blue technical accents `#38BDF8` and emerald pass badges `#10B981`) and **Light Mode**.
* **Navigation:** Persistent bottom `NavigationBar` with 4 destinations:
  1. `Survey` (Icon: `Assignment`)
  2. `VLSM` (Icon: `Hub`)
  3. `IOS CLI` (Icon: `Terminal`)
  4. `BOM & Export` (Icon: `Inventory2`)
* **Top AppBar:** Active Project Name dropdown chip (opens Project Switcher), quick **Export** icon, and theme toggle.
* **Usability Details:**
  * Monospace code blocks in Tab 3 support horizontal scroll, line numbers, subtle syntax coloring (comments in muted gray, interfaces/VLANs in cyan, IP addresses in amber), and a floating **Copy** pill with Snackbar confirmation.
  * VLSM DataTable in Tab 2 keeps the **Department** column visually anchored while horizontally scrolling technical columns, with color-coded utilization pills (Green $< 80\%$, Amber $80\text{--}95\%$, Red $> 95\%$).

---

# PART IX: Unit Tests & Packet Tracer Verification Checklist

## 9.1 Required JUnit Unit Tests (`app/src/test/`)
1. `VlsmEngineTest`:
   * Verifies Harar Brewery preset produces 0 overlaps and matches the exact table in Section 5.3.
   * Verifies boundary math: $1 \text{ host} \to /30$, $62 \text{ hosts} \to /26$, $63 \text{ hosts} \to /25$.
   * Verifies non-network input (`192.168.1.55/24`) normalizes to `192.168.1.0/24`.
   * Verifies overflow detection returns `VlsmResult.Overflow` with the exact minimum recommended prefix.
2. `CiscoIosCompilerAndLinterTest`:
   * Verifies `no shutdown` exists on parent ROAS interface.
   * Verifies DHCP excluded-address clamping on a tight `/29` subnet (6 usable hosts, 5 needed $\implies$ excludes only 1 IP).
   * Verifies `port-security maximum 2` when VoIP is enabled and `maximum 1` when VoIP is disabled.
   * Verifies `CiscoIosLinter` returns 0 errors on all generated scripts.

## 9.2 Cisco Packet Tracer Lab Verification Checklist (Included in Exported Report)
* [ ] `R1-CORE# show ip interface brief` — Parent interface and all `.VLAN` sub-interfaces are `up/up`.
* [ ] `SW1-DIST# show interfaces trunk` — 802.1Q trunk active, Native VLAN `99`, all VLANs allowed.
* [ ] `R1-CORE# show ip dhcp binding` — End-user PCs receive dynamic IPs above excluded ranges.
* [ ] Cross-VLAN `ping` succeeds between Production (VLAN 10) and Finance (VLAN 20).
* [ ] IP Phone receives Voice VLAN 100 IP and Option 150 TFTP gateway.
* [ ] Management SSH login (`ssh -l netadmin <mgmt_gw>`) succeeds; Telnet is refused.

---

# Appendix A: `.ndc.json` Project Interchange Schema

```json
{
  "schemaVersion": 1,
  "project": {
    "organizationName": "Harar Brewery S.C.",
    "location": "Harar",
    "projectType": "Upgrade",
    "ispName": "Ethio Telecom",
    "currentBandwidthMbps": 50.0,
    "bottlenecks": [
      "Flat broadcast domain causing ARP storms",
      "No VLAN isolation between Finance and Production",
      "Weak Wi-Fi coverage in Warehouse and Admin offices"
    ],
    "exchangeRateEtbPerUsd": 125.0
  },
  "departments": [
    { "name": "Production & Bottling", "buildingOrFloor": "Plant Floor", "currentPcs": 65, "projectedUsers": 140, "voipRequired": true, "wifiRequired": true },
    { "name": "Finance & Admin", "buildingOrFloor": "Admin Block", "currentPcs": 32, "projectedUsers": 60, "voipRequired": true, "wifiRequired": true },
    { "name": "Quality Control & Lab", "buildingOrFloor": "Lab Wing", "currentPcs": 15, "projectedUsers": 35, "voipRequired": true, "wifiRequired": false },
    { "name": "Logistics & Warehouse", "buildingOrFloor": "Depot", "currentPcs": 12, "projectedUsers": 28, "voipRequired": false, "wifiRequired": true },
    { "name": "IT & Server Room", "buildingOrFloor": "Admin Block", "currentPcs": 10, "projectedUsers": 18, "voipRequired": true, "wifiRequired": true }
  ],
  "vlsmConfig": {
    "baseCidr": "10.10.0.0/22",
    "growthBufferPercent": 0.0,
    "vlanStartId": 10,
    "vlanStep": 10,
    "voiceVlanMode": "shared_single",
    "sharedVoiceVlanId": 100,
    "nativeVlanId": 99,
    "managementVlanId": 999,
    "includeMgmtSubnet": true,
    "mgmtHostsNeeded": 14,
    "wanP2pLinksCount": 1
  },
  "cliOptions": {
    "routerHostname": "R1-CORE",
    "switchHostname": "SW1-DIST",
    "routerLanInterface": "GigabitEthernet0/0",
    "routerWanInterface": "GigabitEthernet0/1",
    "switchUplinkInterface": "GigabitEthernet0/1",
    "dnsServerIp": "8.8.8.8",
    "dhcpReservedCount": 5,
    "enableSshHardening": true,
    "enablePortSecurity": true,
    "enableNatOverload": true,
    "enableOspf": false
  }
}
```