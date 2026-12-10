/**
 * Fictional sample portfolio: 68 apps, 41 people, 7 teams, 7 open positions.
 * Every name here is made up. Real data is loaded through Import, never here.
 *
 *   npx tsx prisma/seed.ts            wipe and reload the sample data
 *   npx tsx prisma/seed.ts --if-empty load only when there are no apps yet
 */
import "dotenv/config";
import type { Prisma } from "../src/generated/prisma/client";
import { createPrisma } from "../src/lib/db";
import { M, READINESS, readinessMetric } from "../src/lib/metrics";
import { loadPortfolio } from "../src/lib/portfolio";

const db = createPrisma();
const today = new Date();
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(today.getTime() - n * DAY);
const date = (s: string) => new Date(`${s}T00:00:00Z`);

// Deterministic randomness, so every run produces the same portfolio.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(42);
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const chance = (p: number) => rand() < p;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ───────────────────────────── Reference data ─────────────────────────────

const AREAS = [
  { code: "FIN", name: "Finance", color: "#8B7CF6" },
  { code: "OPS", name: "Operations", color: "#38BDF8" },
  { code: "CUS", name: "Customer service", color: "#2DD4BF" },
  { code: "SAL", name: "Sales & orders", color: "#F472B6" },
  { code: "CMP", name: "Compliance", color: "#FBBF24" },
  { code: "SHR", name: "Shared services", color: "#9CA3AF" },
] as const;

const TEAMS = [
  { name: "Team Ledger", area: "FIN" },
  { name: "Team Abacus", area: "FIN" },
  { name: "Team Helix", area: "OPS" },
  { name: "Team Sentinel", area: "CUS" },
  { name: "Team Harbor", area: "SAL" },
  { name: "Team Anchor", area: "CMP" },
  { name: "Team Platform", area: "SHR" },
] as const;

// Developers listed most senior first; the first is the usual lead.
const DEVELOPERS: Record<string, [string, string][]> = {
  "Team Ledger": [["Sam Ortiz", "Principal Developer"], ["Riya Kapoor", "Senior Developer"], ["Jordan Lee", "Developer"]],
  "Team Abacus": [["Maya Brooks", "Senior Developer"], ["Mike Porter", "Developer"], ["Ethan Ward", "Developer"], ["Lina Haddad", "Associate Developer"]],
  "Team Helix": [["Dana Nguyen", "Principal Developer"], ["Chris Walker", "Senior Developer"], ["Elena Vasquez", "Developer"], ["Ana Torres", "Associate Developer"]],
  "Team Sentinel": [["Priya Raman", "Principal Developer"], ["Marcus Bell", "Senior Developer"], ["Tom Fischer", "Developer"], ["Grace Kim", "Associate Developer"]],
  "Team Harbor": [["Omar Siddiqui", "Senior Developer"], ["Hannah Price", "Developer"], ["Leo Martins", "Associate Developer"]],
  "Team Anchor": [["Nina Rossi", "Senior Developer"], ["Victor Osei", "Developer"], ["Kate Morgan", "Associate Developer"]],
  "Team Platform": [["Ben Carter", "Principal Developer"], ["Aisha Rahman", "Senior Developer"], ["Diego Morales", "Developer"], ["Wei Chen", "Developer"]],
};
const ARCHITECTS = ["Ravi Shah", "Claire Dubois", "Noah Becker"];
const MANAGERS: Record<string, string> = { FIN: "Uma Patel", OPS: "Ian Fletcher", CUS: "Ian Fletcher", SAL: "Sofia Reyes", CMP: "Sofia Reyes", SHR: "Kevin Duarte" };
const OWNERS: Record<string, string[]> = {
  FIN: ["Alex Chen", "Morgan Hale"],
  OPS: ["Jamie Lopez", "Taylor Grant"],
  CUS: ["Robin Ellis", "Taylor Grant"],
  SAL: ["Casey Ford"],
  CMP: ["Drew Park", "Pat Quinn"],
  SHR: ["Jesse Moreno"],
};

/** Support dates from vendor lifecycle pages (via endoflife.date), checked Dec 2026. */
const TECH = [
  // runtimes
  { name: ".NET Framework 4.8", family: ".NET Framework", version: "4.8", category: "runtime", vendor: "Microsoft", supportNote: "Tied to Windows" },
  { name: ".NET 8", family: ".NET", version: "8", category: "runtime", vendor: "Microsoft", supportEnd: "2026-11-10", securityEnd: "2026-11-10", isLts: true, eol: ["dotnet", "8"] },
  { name: ".NET 10", family: ".NET", version: "10", category: "runtime", vendor: "Microsoft", supportEnd: "2028-11-14", securityEnd: "2028-11-14", isLts: true, eol: ["dotnet", "10"] },
  { name: "Node.js 20", family: "Node.js", version: "20", category: "runtime", vendor: "OpenJS", supportEnd: "2026-04-30", securityEnd: "2026-04-30", isLts: true, eol: ["nodejs", "20"] },
  { name: "Node.js 22", family: "Node.js", version: "22", category: "runtime", vendor: "OpenJS", supportEnd: "2025-10-21", securityEnd: "2027-04-30", isLts: true, eol: ["nodejs", "22"] },
  { name: "Java 11", family: "Java", version: "11", category: "runtime", vendor: "Depends on JDK" },
  { name: "Java 21", family: "Java", version: "21", category: "runtime", vendor: "Depends on JDK", supportNote: "LTS; dates depend on the JDK vendor", isLts: true },
  // frameworks
  { name: "ASP.NET Web Forms", family: "ASP.NET", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework", advisory: "Web Forms: rewrite needed" },
  { name: "ASP.NET MVC 5", family: "ASP.NET", version: "5", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework" },
  { name: "ASP.NET Core MVC", family: "ASP.NET Core", category: "framework", vendor: "Microsoft", supportNote: "Ships with .NET" },
  { name: "Razor Pages", family: "ASP.NET Core", category: "framework", vendor: "Microsoft", supportNote: "Ships with .NET" },
  { name: "Windows Forms", family: "Windows Forms", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework" },
  { name: "Spring Boot", family: "Spring", category: "framework", vendor: "Broadcom", supportNote: "Check the Spring release in use" },
  { name: "Express", family: "Express", category: "framework", vendor: "OpenJS", supportNote: "Follows Node.js" },
  // data access
  { name: "EF Core 8", family: "Entity Framework", version: "8", category: "data_access", vendor: "Microsoft", supportEnd: "2026-11-10", securityEnd: "2026-11-10", isLts: true, eol: ["efcore", "8"] },
  { name: "Entity Framework 6", family: "Entity Framework", version: "6", category: "data_access", vendor: "Microsoft", supportNote: "Tied to .NET Framework" },
  // databases
  { name: "SQL Server 2016", family: "SQL Server", version: "2016", category: "database", vendor: "Microsoft", supportEnd: "2021-07-13", securityEnd: "2026-07-14", eol: ["mssqlserver", "13.0"] },
  { name: "SQL Server 2019", family: "SQL Server", version: "2019", category: "database", vendor: "Microsoft", supportEnd: "2025-02-28", securityEnd: "2030-01-08", eol: ["mssqlserver", "15.0"] },
  { name: "SQL Server 2022", family: "SQL Server", version: "2022", category: "database", vendor: "Microsoft", supportEnd: "2028-01-11", securityEnd: "2033-01-11", eol: ["mssqlserver", "16.0"] },
  { name: "Azure SQL", family: "Azure SQL", category: "database", vendor: "Microsoft", supportNote: "Managed service" },
  { name: "Access 2016", family: "Microsoft Access", version: "2016", category: "database", vendor: "Microsoft", supportEnd: "2020-10-13", securityEnd: "2025-10-14", advisory: "MS Access database", aliases: ["MS Access", "Access"] },
  { name: "Oracle 19c", family: "Oracle Database", version: "19c", category: "database", vendor: "Oracle" },
  { name: "PostgreSQL 16", family: "PostgreSQL", version: "16", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2028-11-09", securityEnd: "2028-11-09", eol: ["postgresql", "16"] },
  // operating systems
  { name: "Windows Server 2016", family: "Windows Server", version: "2016", category: "os", vendor: "Microsoft", supportEnd: "2022-01-11", securityEnd: "2027-01-12", eol: ["windows-server", "2016"] },
  { name: "Windows Server 2019", family: "Windows Server", version: "2019", category: "os", vendor: "Microsoft", supportEnd: "2024-01-09", securityEnd: "2029-01-09", eol: ["windows-server", "2019"] },
  { name: "Windows Server 2022", family: "Windows Server", version: "2022", category: "os", vendor: "Microsoft", supportEnd: "2026-10-13", securityEnd: "2031-10-14", eol: ["windows-server", "2022"] },
  // hosting
  { name: "On-premises", family: "On-premises", category: "hosting", supportNote: "Your data centre" },
  { name: "AWS", family: "AWS", category: "hosting", vendor: "Amazon", supportNote: "Cloud service" },
  { name: "Azure", family: "Azure", category: "hosting", vendor: "Microsoft", supportNote: "Cloud service" },
] as const;

/** Stack templates. */
const PROFILES: Record<string, string[]> = {
  N8: [".NET 8", "ASP.NET Core MVC", "Razor Pages", "EF Core 8", "SQL Server 2019", "Windows Server 2019", "AWS"],
  A8: [".NET 8", "ASP.NET Core MVC", "EF Core 8", "Azure SQL", "Azure"],
  N10: [".NET 10", "ASP.NET Core MVC", "SQL Server 2022", "Azure"],
  W19: [".NET Framework 4.8", "ASP.NET Web Forms", "Entity Framework 6", "SQL Server 2019", "Windows Server 2019", "On-premises"],
  WG: [".NET Framework 4.8", "ASP.NET Web Forms", "Entity Framework 6", "SQL Server 2019", "Windows Server 2019", "AWS"],
  W16: [".NET Framework 4.8", "ASP.NET Web Forms", "SQL Server 2016", "Windows Server 2016", "On-premises"],
  M22: [".NET Framework 4.8", "ASP.NET MVC 5", "Entity Framework 6", "SQL Server 2022", "Windows Server 2022", "On-premises"],
  AC: [".NET Framework 4.8", "Windows Forms", "Access 2016", "Windows Server 2016", "On-premises"],
  J11: ["Java 11", "Spring Boot", "Oracle 19c", "Windows Server 2019", "On-premises"],
  J21: ["Java 21", "Spring Boot", "PostgreSQL 16", "On-premises"],
  ND22: ["Node.js 22", "Express", "PostgreSQL 16", "Azure"],
  ND20: ["Node.js 20", "Express", "PostgreSQL 16", "Azure"],
};

type AppSpec = [code: string, name: string, profile: string, tier: number | null, team: string, description: string, tags?: string[]];

const APPS: Record<string, AppSpec[]> = {
  FIN: [
    ["BHB", "Billing Hub", "N8", 1, "Team Ledger", "Central billing: invoices, payments and reconciliation for six business units.", ["PII", "payments"]],
    ["PRH", "Payment Report Handler", "WG", 2, "Team Ledger", "Builds the nightly payment reports sent to accounting.", ["payments"]],
    ["VTB", "Vendor 1099 Builder", "WG", 2, "Team Ledger", "Produces year-end tax forms for vendors.", ["PII"]],
    ["CPX", "Capex Tracker", "AC", 3, "Team Abacus", "Tracks capital projects, spending and approval deadlines."],
    ["BPL", "Budget Planner", "M22", 3, "Team Abacus", "Annual budget requests and revisions by business unit."],
    ["CAE", "Cost Allocation Engine", "W19", 2, "Team Ledger", "Splits shared costs across cost centres each month."],
    ["CTL", "Contract Ledger", "W19", 1, "Team Ledger", "Contract values, amendments and remaining balances.", ["PII"]],
    ["FSM", "Fee Schedule Manager", "W19", 2, "Team Ledger", "Maintains price and fee tables used by billing."],
    ["IVA", "Invoice Archive", "AC", 3, "Team Abacus", "Searchable archive of paid invoices."],
    ["PRB", "Payroll Bridge", "W16", 1, "Team Abacus", "Moves time and leave data into payroll.", ["PII"]],
    ["PRP", "Purchase Request Portal", "W19", 2, "Team Abacus", "Staff submit and approve purchase requests."],
    ["RVR", "Revenue Reconciler", "W19", 2, "Team Abacus", "Matches deposits to expected revenue.", ["payments"]],
    ["TVC", "Travel Claims", "AC", 3, "Team Abacus", "Travel expense claims.", ["PII"]],
    ["ASR", "Asset Register", "W19", null, "Team Abacus", "Equipment and software assets with owners and locations."],
  ],
  OPS: [
    ["WMS", "Warehouse Manager", "J21", 1, "Team Helix", "Tracks stock through receiving, storage and dispatch."],
    ["SPT", "Supplier Portal", "A8", 1, "Team Helix", "Suppliers view purchase orders and upload invoices.", ["PII"]],
    ["PLN", "Production Planner", "J11", 1, "Team Helix", "Plans production runs, materials and follow-up."],
    ["QAC", "Quality Console", "ND22", 2, "Team Helix", "Quality checks and corrective actions."],
    ["CTR", "Courier Tracker", "W19", 2, "Team Helix", "Pickups, deliveries and courier routes."],
    ["EIH", "Equipment Interface Hub", "W19", 1, "Team Helix", "Collects readings from shop-floor equipment."],
    ["SAU", "Supplier Audits", "M22", 3, "Team Helix", "Supplier audit events and scores."],
    ["PTI", "Parts Inventory", "AC", 3, "Team Helix", "Spare parts stock, batches and reorder levels."],
    ["OBB", "Operations Billing Bridge", "W19", 2, "Team Helix", "Sends billable work to Billing Hub.", ["payments"]],
    ["SVC", "Service Catalog", "ND22", 3, "Team Helix", "Public list of services, rules and turnaround times."],
    ["MTP", "Maintenance Portal", "W16", 2, "Team Helix", "Maintenance requests and work orders."],
  ],
  CUS: [
    ["SCH", "Support Case Hub", "A8", 1, "Team Sentinel", "Receives support cases from customers and partners.", ["PII"]],
    ["SDB", "Service Dashboard", "ND22", 1, "Team Sentinel", "Live view of open cases and response times."],
    ["CIV", "Customer Insights Viewer", "W19", 1, "Team Sentinel", "Analysts browse and filter customer data.", ["PII"]],
    ["LYL", "Loyalty Program Link", "W19", 1, "Team Sentinel", "Exchanges member records with the loyalty platform.", ["PII"]],
    ["CBD", "Callback Desk", "ND20", 2, "Team Sentinel", "Agents log callbacks and follow-ups.", ["PII"]],
    ["CVM", "Coverage Map", "M22", 2, "Team Sentinel", "Maps of customers and service coverage by region."],
    ["CCF", "Contact Centre Feed", "W19", 1, "Team Sentinel", "Call and chat volume feed.", ["PII"]],
    ["PFI", "Partner Feed Intake", "A8", 1, "Team Sentinel", "Order and case updates from partner systems.", ["PII"]],
    ["FBW", "Feedback Watch", "W19", 3, "Team Sentinel", "Survey and review monitoring."],
    ["WRT", "Warranty Tools", "W19", 2, "Team Sentinel", "Warranty claims and quality checks.", ["PII"]],
    ["CDM", "Complaints Data Mart", "M22", 3, "Team Sentinel", "Complaint and incident data for analysts."],
    ["SST", "Survey Studio", "ND20", 3, "Team Sentinel", "Builds and fields customer surveys."],
    ["ALB", "Alert Broadcaster", "W19", 2, "Team Sentinel", "Service alerts to customers by email and text."],
  ],
  SAL: [
    ["ORC", "Order Center", "W19", 1, "Team Harbor", "Captures orders and sends confirmations.", ["PII"]],
    ["RTS", "Returns System", "W19", 1, "Team Harbor", "Registers returns and issues refunds.", ["PII", "payments"]],
    ["AMD", "Amendments Desk", "W19", 2, "Team Harbor", "Corrections and amendments to orders.", ["PII"]],
    ["DPS", "Document Print Service", "W16", 1, "Team Harbor", "Prints invoices and shipping documents."],
    ["RSR", "Records Search", "M22", 2, "Team Harbor", "Staff search across order history.", ["PII"]],
    ["QTR", "Quote Register", "AC", 3, "Team Harbor", "Sales quotes and approvals.", ["PII"]],
    ["PLX", "Price List Index", "W19", 3, "Team Harbor", "Price lists and discount history."],
    ["SSE", "Sales Stats Export", "W19", 2, "Team Harbor", "Anonymised extracts for reporting."],
    ["ORO", "Order Online", "N10", 2, "Team Harbor", "Online ordering for customers.", ["PII", "payments"]],
  ],
  CMP: [
    ["INS", "Inspection Scheduler", "W19", 1, "Team Anchor", "Schedules and records site inspections."],
    ["TCR", "Training Certification", "W19", 1, "Team Anchor", "Tracks staff training and certifications.", ["PII"]],
    ["PRN", "Partner Renewal Portal", "WG", 1, "Team Anchor", "Online partner renewals and fee payment.", ["PII", "payments"]],
    ["CMT", "Complaint Tracker", "W19", 2, "Team Anchor", "Complaints and investigations."],
    ["SRG", "Site Registry", "M22", 2, "Team Anchor", "Registered sites and their status."],
    ["EXS", "Exam Scheduler", "W19", 3, "Team Anchor", "Schedules certification exams."],
    ["CAC", "Corrective Actions", "W19", 2, "Team Anchor", "Corrective actions and penalties."],
    ["PMF", "Permit Fees", "W19", 2, "Team Anchor", "Permit fee invoices and receipts.", ["payments"]],
    ["SSI", "Site Safety Inspections", "W19", 1, "Team Anchor", "Workplace safety inspections and scores."],
    ["CRV", "Credential Verify", "N10", 3, "Team Anchor", "Public lookup of certification status."],
  ],
  SHR: [
    ["DEX", "Data Exchange Gateway", "WG", 1, "Team Platform", "Moves files and messages between apps and partners.", ["PII"]],
    ["RPT", "Report Server", "W19", 1, "Team Platform", "Shared reporting for all business areas."],
    ["IDD", "Identity Directory", "M22", 1, "Team Platform", "Staff accounts, groups and access requests.", ["PII"]],
    ["DVT", "Document Vault", "W19", 2, "Team Platform", "Stores scanned documents for other apps.", ["PII"]],
    ["ADV", "Address Validator", "W19", 2, "Team Platform", "Standardises and validates addresses."],
    ["MCI", "Master Customer Index", "W19", 1, "Team Platform", "Links records for the same customer across apps.", ["PII"]],
    ["NTS", "Notification Service", "M22", 2, "Team Platform", "Sends email and text messages for other apps."],
    ["ALS", "Audit Log Service", "W19", 2, "Team Platform", "Central audit trail for all apps."],
    ["FMB", "Forms Builder", "W19", 3, "Team Platform", "Builds simple online forms."],
    ["PGA", "Payment Gateway Adapter", "WG", 1, "Team Platform", "Connects apps to the card payment processor.", ["payments", "PII"]],
    ["SCS", "Scheduler Service", "W19", 3, "Team Platform", "Runs batch jobs for other apps."],
  ],
};

const OPEN_POSITIONS: { title: string; team: string; role: "developer" | "dba" | "analyst"; apps: string[]; openedDaysAgo: number }[] = [
  { title: "Senior Developer", team: "Team Ledger", role: "developer", apps: ["BHB", "PRH", "VTB"], openedDaysAgo: 64 },
  { title: "Senior Developer", team: "Team Helix", role: "developer", apps: ["PLN", "SPT"], openedDaysAgo: 41 },
  { title: "Developer", team: "Team Harbor", role: "developer", apps: ["ORC", "RTS"], openedDaysAgo: 90 },
  { title: "Systems Analyst", team: "Team Sentinel", role: "analyst", apps: ["CIV"], openedDaysAgo: 30 },
  { title: "Associate Developer", team: "Team Anchor", role: "developer", apps: ["INS", "TCR"], openedDaysAgo: 18 },
  { title: "DBA", team: "Team Platform", role: "dba", apps: ["DEX", "RPT"], openedDaysAgo: 120 },
  { title: "Developer", team: "Team Abacus", role: "developer", apps: ["CPX", "BPL"], openedDaysAgo: 52 },
];

const EXTERNAL = [
  { name: "Corporate ERP", ownerOrg: "Corporate finance", description: "Company-wide accounting system." },
  { name: "Partner registry", ownerOrg: "Industry partner", description: "Shared registry of partner notifications." },
  { name: "Partner network", ownerOrg: "Channel partners", description: "Order and case updates from partner systems." },
  { name: "Card processor", ownerOrg: "Payment vendor", description: "Card payment processing." },
];

type End = { app?: string; ext?: string };
const FLOWS: { from: End; to: End; method: "rest_api" | "file" | "sftp" | "database_link" | "message_queue"; frequency: string; tags: string[]; owner: string; description: string }[] = [
  { from: { app: "BHB" }, to: { app: "DEX" }, method: "rest_api", frequency: "Real time", tags: ["invoices", "PII"], owner: "Team Platform", description: "Invoices sent for distribution." },
  { from: { ext: "Corporate ERP" }, to: { app: "DEX" }, method: "file", frequency: "Daily", tags: ["payments"], owner: "Team Platform", description: "Daily payment file." },
  { from: { app: "DEX" }, to: { app: "BHB" }, method: "file", frequency: "Daily", tags: ["payments"], owner: "Team Platform", description: "ERP payment file, passed on by the gateway." },
  { from: { app: "DEX" }, to: { app: "PRH" }, method: "file", frequency: "Nightly", tags: ["payments"], owner: "Team Platform", description: "Payments for the nightly report." },
  { from: { ext: "Partner registry" }, to: { app: "DEX" }, method: "sftp", frequency: "Nightly", tags: ["PII"], owner: "Team Platform", description: "Partner notifications." },
  { from: { app: "SPT" }, to: { app: "DEX" }, method: "rest_api", frequency: "Real time", tags: ["PII", "orders"], owner: "Team Helix", description: "Purchase orders shared with suppliers." },
  { from: { app: "SCH" }, to: { app: "DEX" }, method: "rest_api", frequency: "Real time", tags: ["PII"], owner: "Team Sentinel", description: "Cases forwarded to partners." },
  { from: { app: "DEX" }, to: { app: "SDB" }, method: "rest_api", frequency: "Hourly", tags: ["aggregates"], owner: "Team Sentinel", description: "Case counts for the dashboard." },
  { from: { ext: "Partner network" }, to: { app: "PFI" }, method: "sftp", frequency: "Hourly", tags: ["PII"], owner: "Team Sentinel", description: "Partner order and case updates." },
  { from: { app: "PFI" }, to: { app: "SCH" }, method: "message_queue", frequency: "Real time", tags: ["PII"], owner: "Team Sentinel", description: "Partner issues become support cases." },
  { from: { app: "WMS" }, to: { app: "SPT" }, method: "database_link", frequency: "Real time", tags: ["orders"], owner: "Team Helix", description: "Stock levels for suppliers." },
  { from: { app: "PLN" }, to: { app: "SPT" }, method: "rest_api", frequency: "Real time", tags: ["orders"], owner: "Team Helix", description: "Material orders from production plans." },
  { from: { app: "OBB" }, to: { app: "BHB" }, method: "file", frequency: "Nightly", tags: ["payments"], owner: "Team Helix", description: "Billable work." },
  { from: { app: "ORO" }, to: { app: "PGA" }, method: "rest_api", frequency: "Real time", tags: ["payments", "PII"], owner: "Team Platform", description: "Card payments for orders." },
  { from: { app: "PGA" }, to: { ext: "Card processor" }, method: "rest_api", frequency: "Real time", tags: ["payments", "PII"], owner: "Team Platform", description: "Payment authorisations." },
  { from: { app: "ORC" }, to: { app: "SSE" }, method: "file", frequency: "Nightly", tags: ["PII"], owner: "Team Harbor", description: "Orders for sales extracts." },
];

// ───────────────────────────── Seeding ─────────────────────────────

async function wipe() {
  await db.$executeRawUnsafe(`TRUNCATE TABLE
    signal, source_link, data_source, activity, import_run, note, assessment,
    integration, external_system, application_technology, technology,
    assignment, position, application, person, team, business_area
    RESTART IDENTITY CASCADE`);
}

/**
 * What the database holds, so the seed never wipes real data:
 * - empty: nothing in it
 * - sample: a finished sample load (marker on the "manual" data source)
 * - partial-sample: nothing but sample records, and no finished marker (an interrupted
 *   load, or a sample loaded before the marker existed)
 * - real: any record that is not one of the sample's own
 */
async function databaseState(): Promise<"empty" | "sample" | "partial-sample" | "real"> {
  const sampleApps = Object.values(APPS).flat().map((a) => a[0]);
  const sampleAreas = AREAS.map((a) => a.code);
  const sampleTeams = TEAMS.map((t) => t.name);
  const sampleTech = TECH.map((t) => t.name);
  const sampleExternal = EXTERNAL.map((x) => x.name);
  const counts = await Promise.all([
    db.application.count(),
    db.person.count(),
    db.businessArea.count(),
    db.team.count(),
    db.technology.count(),
    db.externalSystem.count(),
    db.dataSource.count(),
    db.position.count(),
    db.importRun.count(),
  ]);
  if (counts.every((n) => n === 0)) return "empty";
  const foreign = await Promise.all([
    db.application.count({ where: { code: { notIn: sampleApps } } }),
    db.person.count({ where: { OR: [{ email: null }, { NOT: { email: { endsWith: "@example.org" } } }] } }),
    db.businessArea.count({ where: { code: { notIn: sampleAreas } } }),
    db.team.count({ where: { name: { notIn: sampleTeams } } }),
    db.technology.count({ where: { name: { notIn: sampleTech } } }),
    db.externalSystem.count({ where: { name: { notIn: sampleExternal } } }),
    db.importRun.count(),
  ]);
  if (foreign.some((n) => n > 0)) return "real";
  const manual = await db.dataSource.findUnique({ where: { kind: "manual" } });
  return (manual?.settings as { sample?: string } | null)?.sample === "complete" ? "sample" : "partial-sample";
}

async function main() {
  const startup = process.argv.includes("--if-empty");
  const state = await databaseState();
  if (state === "real") {
    console.log(
      startup
        ? "Sample data skipped: the database holds real data."
        : "Refusing to load sample data: the database holds records that are not sample data, and loading would delete them.\n" +
            "To start over on purpose, run `npx prisma migrate reset` (it asks before deleting everything).",
    );
    if (!startup) process.exitCode = 1;
    return;
  }
  if (startup && state === "sample") {
    console.log("Sample data already loaded.");
    return;
  }
  if (state === "partial-sample") console.log("An earlier sample load did not finish; loading it again.");
  await wipe();

  // Areas, teams, people
  const areaId: Record<string, string> = {};
  for (const [i, a] of AREAS.entries()) {
    areaId[a.code] = (await db.businessArea.create({ data: { ...a, sortOrder: i } })).id;
  }
  const teamId: Record<string, string> = {};
  for (const t of TEAMS) {
    teamId[t.name] = (await db.team.create({ data: { name: t.name, businessAreaId: areaId[t.area] } })).id;
  }
  const personId: Record<string, string> = {};
  const addPerson = async (fullName: string, jobTitle: string, team?: string) => {
    if (personId[fullName]) return;
    const email = `${slug(fullName).replace("-", ".")}@example.org`;
    personId[fullName] = (await db.person.create({ data: { fullName, jobTitle, email, teamId: team ? teamId[team] : null } })).id;
  };
  for (const [team, devs] of Object.entries(DEVELOPERS)) for (const [n, title] of devs) await addPerson(n, title, team);
  for (const n of ARCHITECTS) await addPerson(n, "Principal Architect");
  for (const n of new Set(Object.values(MANAGERS))) await addPerson(n, "Dev Manager");
  for (const n of new Set(Object.values(OWNERS).flat())) await addPerson(n, "Business Owner");

  // Technology
  const techId: Record<string, string> = {};
  for (const t of TECH) {
    const x = t as typeof t & { supportEnd?: string; securityEnd?: string; supportNote?: string; isLts?: boolean; eol?: readonly string[]; advisory?: string; aliases?: readonly string[]; version?: string; vendor?: string };
    techId[t.name] = (
      await db.technology.create({
        data: {
          name: x.name,
          family: x.family,
          version: x.version ?? null,
          category: x.category,
          vendor: x.vendor ?? null,
          supportEnd: x.supportEnd ? date(x.supportEnd) : null,
          securityEnd: x.securityEnd ? date(x.securityEnd) : null,
          supportNote: x.supportNote ?? null,
          isLts: x.isLts ?? false,
          eolProduct: x.eol?.[0] ?? null,
          eolCycle: x.eol?.[1] ?? null,
          datesSource: x.eol ? "endoflife" : x.supportEnd ? "vendor" : "manual",
          datesCheckedOn: x.supportEnd ? date("2026-12-09") : null,
          advisory: x.advisory ?? null,
          aliases: x.aliases ? [...x.aliases] : [],
        },
      })
    ).id;
  }

  // Data sources
  const SOURCES: { kind: string; name: string; status: "connected" | "not_connected"; secretEnv?: string; settings?: object; baseUrl?: string }[] = [
    { kind: "github", name: "GitHub", status: "connected", secretEnv: "GITHUB_TOKEN", settings: { org: "sample-org" }, baseUrl: "https://github.com" },
    { kind: "jenkins", name: "Jenkins", status: "connected", secretEnv: "JENKINS_TOKEN", baseUrl: "https://jenkins.example.org" },
    { kind: "endoflife", name: "endoflife.date", status: "connected", baseUrl: "https://endoflife.date" },
    { kind: "veracode", name: "Veracode", status: "connected", secretEnv: "VERACODE_API_KEY" },
    { kind: "dependabot", name: "Dependabot & secret scanning", status: "connected", settings: { via: "github" } },
    { kind: "azure_repos", name: "Azure Repos", status: "not_connected" },
    { kind: "azure_pipelines", name: "Azure Pipelines", status: "not_connected" },
    { kind: "github_actions", name: "GitHub Actions", status: "not_connected" },
    { kind: "sonarqube", name: "SonarQube", status: "not_connected" },
    { kind: "servicenow", name: "ServiceNow", status: "not_connected" },
    { kind: "monitoring", name: "Azure Monitor / CloudWatch", status: "not_connected" },
    { kind: "jira", name: "Jira / Azure Boards", status: "not_connected" },
    { kind: "sharepoint", name: "SharePoint / Confluence", status: "not_connected" },
    { kind: "cloud_cost", name: "Cloud cost", status: "not_connected" },
    { kind: "manual", name: "Manual entry", status: "connected", settings: { sample: "loading" } },
    { kind: "atlas", name: "Atlas nightly scores", status: "connected" },
  ];
  const src: Record<string, string> = {};
  for (const s of SOURCES) {
    src[s.kind] = (
      await db.dataSource.create({
        data: {
          kind: s.kind as never,
          name: s.name,
          status: s.status,
          secretEnv: s.secretEnv ?? null,
          settings: s.settings ?? {},
          baseUrl: s.baseUrl ?? null,
          lastSyncAt: s.status === "connected" ? new Date(today.getTime() - 12 * 60_000) : null,
        },
      })
    ).id;
  }

  // Applications, stack, people
  const appId: Record<string, string> = {};
  const appTeam: Record<string, string> = {};
  const signals: Prisma.SignalCreateManyInput[] = [];
  const sig = (code: string, source: string, metric: string, v: { num?: number; text?: string; status?: "ok" | "warn" | "risk" | "none"; detail?: object; at?: Date }) =>
    (signals as object[]).push({
      applicationId: appId[code],
      dataSourceId: src[source],
      metric,
      valueNum: v.num ?? null,
      valueText: v.text ?? null,
      status: v.status ?? "none",
      detail: v.detail ?? undefined,
      capturedAt: v.at ?? new Date(today.getTime() - 12 * 60_000),
    });

  for (const [area, list] of Object.entries(APPS)) {
    for (const [code, name, profile, tier, team, description, tags] of list) {
      const a = await db.application.create({
        data: {
          code,
          name,
          description,
          businessAreaId: areaId[area]!,
          tier,
          lifecycle: code === "IVA" || code === "PLX" ? "maintenance" : "active",
          sourcing: "in_house",
          dataTags: tags ?? [],
          stackRaw: PROFILES[profile]!.join(", "),
        },
      });
      appId[code] = a.id;
      appTeam[code] = team;
      await db.applicationTechnology.createMany({
        data: PROFILES[profile]!.map((t) => ({ applicationId: a.id, technologyId: techId[t]! })),
      });
      if (PROFILES[profile]!.includes(".NET 8"))
        await db.applicationTechnology.create({ data: { applicationId: a.id, technologyId: techId[".NET 10"]!, status: "target", note: "Planned upgrade" } });

      // Developers
      const roster = DEVELOPERS[team]!;
      let devs: string[];
      if (code === "BHB") devs = ["Sam Ortiz", "Riya Kapoor", "Jordan Lee"];
      else {
        const n = code === "CPX" ? 1 : pick([1, 2, 2, 3]);
        const order = [...roster.map((r) => r[0])];
        // the senior developer leads most apps; sometimes the second does
        if (chance(0.3)) [order[0], order[1]] = [order[1]!, order[0]!];
        devs = order.slice(0, n);
        // Sam Ortiz carries the most apps (the key-person risk the screens point out)
        if (team === "Team Ledger" && !devs.includes("Sam Ortiz")) devs.push("Sam Ortiz");
        if (["PRB", "RVR", "PRP"].includes(code)) devs.push("Sam Ortiz");
      }
      for (const [i, d] of devs.entries())
        await db.assignment.create({ data: { applicationId: a.id, role: "developer", personId: personId[d], isPrimary: i === 0 } });

      await db.assignment.create({ data: { applicationId: a.id, role: "dev_manager", personId: personId[MANAGERS[area]!] } });
      const owners = code === "BHB" ? ["Alex Chen", "Morgan Hale"] : OWNERS[area]!.slice(0, chance(0.5) ? 2 : 1);
      for (const [i, o] of owners.entries())
        await db.assignment.create({ data: { applicationId: a.id, role: "business_owner", personId: personId[o], isPrimary: i === 0 } });
      const architectChance = tier === 1 ? 0.7 : 0.5;
      if (code !== "BHB" && code !== "CPX" && chance(architectChance))
        await db.assignment.create({ data: { applicationId: a.id, role: "principal_architect", personId: personId[pick(ARCHITECTS)] } });
    }
  }

  // Open positions
  for (const p of OPEN_POSITIONS) {
    const pos = await db.position.create({ data: { title: p.title, teamId: teamId[p.team], status: "open", openedOn: daysAgo(p.openedDaysAgo) } });
    for (const code of p.apps)
      await db.assignment.create({ data: { applicationId: appId[code]!, role: p.role, positionId: pos.id } });
  }

  // Integrations
  const extId: Record<string, string> = {};
  for (const e of EXTERNAL) extId[e.name] = (await db.externalSystem.create({ data: e })).id;
  for (const f of FLOWS)
    await db.integration.create({
      data: {
        fromApplicationId: f.from.app ? appId[f.from.app] : null,
        fromExternalId: f.from.ext ? extId[f.from.ext] : null,
        toApplicationId: f.to.app ? appId[f.to.app] : null,
        toExternalId: f.to.ext ? extId[f.to.ext] : null,
        method: f.method,
        frequency: f.frequency,
        dataTags: f.tags,
        ownerTeamId: teamId[f.owner],
        description: f.description,
      },
    });

  // Assessments: 56 of 68 apps
  const codes = Object.keys(appId);
  const notAssessed = new Set(["ASR", "SVC", "FBW", "SST", "PLX", "SSE", "EXS", "PMF", "FMB", "SCS", "ALS", "MTP"]);
  for (const code of codes) {
    if (notAssessed.has(code)) continue;
    await db.assessment.create({
      data: {
        applicationId: appId[code]!,
        assessedOn: code === "BHB" ? daysAgo(21) : code === "BPL" ? daysAgo(4) : daysAgo(int(10, 120)),
        assessedBy: "You",
        knowledgeScore: code === "BHB" ? 30 : code === "CPX" ? 25 : int(35, 90),
        timeDecision: code === "BHB" ? "invest" : pick(["tolerate", "invest", "migrate", "tolerate", "invest", "eliminate"] as const),
        summary: code === "BHB" ? "Critical app on .NET 8, which is now out of support. Knowledge sits with one lead developer." : "",
      },
    });
  }

  // Source links and signals
  const noRepo = new Set(["CPX", "IVA", "TVC", "PTI", "QTR", "ASR", "DPS", "MTP", "EXS", "PLX", "FMB", "SCS", "PMF", "FBW", "ALB", "CMT", "CDM", "CVM", "WRT", "AMD", "CAC", "CTR", "SAU", "ALS", "DVT", "NTS"]);
  const repoCodes = codes.filter((c) => !noRepo.has(c)); // 42
  const noPipeline = new Set(["VTB", "OBB", "SSE", "SRG"]);
  const pipelineCodes = repoCodes.filter((c) => !noPipeline.has(c)); // 38
  const veracodeCodes = pipelineCodes.filter((c, i) => c === "BHB" || i % 4 !== 3).slice(0, 29);
  const dormant = new Set(["RSR", "ADV"]);
  const slow = new Set(["PRH", "VTB", "PLN", "EIH", "LYL", "ORO", "INS", "PRB"]);

  for (const code of codes) {
    const name = Object.values(APPS).flat().find((a) => a[0] === code)![1];
    const repo = code === "PRH" ? "payment-report" : code === "WMS" ? "warehouse-mgr" : slug(name);
    if (repoCodes.includes(code)) {
      await db.sourceLink.create({ data: { applicationId: appId[code]!, dataSourceId: src.github!, linkKind: "repository", externalRef: repo, status: "linked", isPrimary: true } });
      const commits90d = code === "BHB" ? 94 : dormant.has(code) ? 0 : slow.has(code) ? int(1, 12) : int(25, 140);
      const lastCommit = code === "BHB" ? daysAgo(1) : dormant.has(code) ? daysAgo(int(200, 420)) : slow.has(code) ? daysAgo(int(35, 160)) : daysAgo(int(0, 20));
      sig(code, "github", M.commits90d, { num: commits90d });
      sig(code, "github", M.lastCommitAt, { text: lastCommit.toISOString() });
      sig(code, "github", M.prsOpen, { num: code === "BHB" ? 5 : int(0, 6) });
      sig(code, "github", M.contributors90d, { num: code === "BHB" ? 3 : commits90d ? int(1, 4) : 0 });
      sig(code, "github", M.branchProtection, { text: chance(0.75) || code === "BHB" ? "on" : "off", status: "ok" });
      sig(code, "github", M.lastRelease, { text: code === "BHB" ? "v4.12.0" : `v${int(1, 6)}.${int(0, 20)}.${int(0, 9)}` });
      // 26 weeks of commits for sparklines; the last 13 weeks add up to roughly commits90d
      const weekly = Array.from({ length: 26 }, (_, w) => {
        const base = w >= 13 ? commits90d / 13 : (commits90d / 13) * (0.6 + rand() * 0.8);
        return Math.max(0, Math.round(base * (0.5 + rand())));
      });
      weekly.forEach((n, w) => sig(code, "github", M.commitsWeek, { num: n, at: daysAgo((25 - w) * 7) }));
      // Dependabot
      const crit = code === "BHB" ? 2 : pick([0, 0, 0, 0, 1, 1, 2]);
      const high = code === "BHB" ? 4 : int(0, 4);
      const med = code === "BHB" ? 4 : int(0, 6);
      const low = code === "BHB" ? 2 : int(0, 5);
      sig(code, "dependabot", M.depsAlerts, { num: crit + high + med + low, status: crit ? "risk" : high ? "warn" : "ok", detail: { critical: crit, high, medium: med, low } });
      sig(code, "dependabot", M.secretsExposed, { num: 0, status: "ok" });
    } else if (codes.indexOf(code) % 2 === 0) {
      // Atlas suggests a repo by name match for some apps without one
      await db.sourceLink.create({ data: { applicationId: appId[code]!, dataSourceId: src.github!, linkKind: "repository", externalRef: slug(name), status: "suggested" } });
    }

    if (pipelineCodes.includes(code)) {
      await db.sourceLink.create({ data: { applicationId: appId[code]!, dataSourceId: src.jenkins!, linkKind: "pipeline", externalRef: `${repo}/main`, status: "linked", isPrimary: true } });
      const outcome = code === "BHB" ? "unstable" : pick(["success", "success", "success", "success", "unstable", "failed"] as const);
      const stages = ["Checkout", "Build", "Unit tests", "Veracode scan", "Deploy · test", "Deploy · prod"].map((s, i) => ({
        name: s,
        result: outcome === "success" ? (i === 5 ? "awaiting" : "passed") : outcome === "unstable" ? (i === 3 ? "failed" : i === 5 ? "awaiting" : "passed") : i < 2 ? "passed" : i === 2 ? "failed" : "skipped",
        seconds: code === "BHB" ? [12, 130, 182, 374, 100, 0][i] : int(8, 300),
      }));
      const builds = Array.from({ length: 20 }, (_, i) => (i === 19 ? outcome : chance(0.88) ? "success" : "failed"));
      sig(code, "jenkins", M.lastBuild, { text: outcome, status: outcome === "success" ? "ok" : outcome === "unstable" ? "warn" : "risk", detail: { number: code === "BHB" ? 482 : int(40, 900), branch: "main", stages, recent: builds } });
      sig(code, "jenkins", M.successRate30d, { num: code === "BHB" ? 90 : int(70, 100) });
      sig(code, "jenkins", M.medianDuration, { num: code === "BHB" ? 460 : int(120, 900) });
      sig(code, "jenkins", M.buildsPerWeek, { num: code === "BHB" ? 14 : int(1, 20) });
      const passed = code === "BHB" ? 1231 : int(80, 2000);
      sig(code, "jenkins", M.testsPassed, { num: passed });
      sig(code, "jenkins", M.testsFailed, { num: code === "BHB" ? 17 : outcome === "failed" ? int(1, 30) : 0 });
      sig(code, "jenkins", M.testsFlaky, { num: code === "BHB" ? 3 : int(0, 4) });
      sig(code, "jenkins", M.testsSkipped, { num: code === "BHB" ? 22 : int(0, 30) });
      sig(code, "jenkins", M.coveragePct, { num: code === "BHB" ? 61 : int(20, 88) });
      sig(code, "jenkins", M.deployVersion, { text: code === "BHB" ? "v4.12.0" : `v${int(1, 6)}.${int(0, 20)}.0`, detail: { environment: "prod", deployedAt: daysAgo(code === "BHB" ? 6 : int(1, 60)).toISOString() } });
    }

    if (veracodeCodes.includes(code)) {
      await db.sourceLink.create({ data: { applicationId: appId[code]!, dataSourceId: src.veracode!, linkKind: "security_profile", externalRef: name, status: "linked", isPrimary: true } });
      const policy = code === "BHB" ? "fail" : pick(["pass", "pass", "pass", "pass", "conditional", "fail"] as const);
      const findings = code === "BHB" ? { veryHigh: 0, high: 3, medium: 11, low: 24 } : { veryHigh: policy === "fail" && chance(0.3) ? 1 : 0, high: policy === "pass" ? 0 : int(1, 3), medium: int(0, 12), low: int(0, 25) };
      sig(code, "veracode", M.veracodePolicy, { text: policy, status: policy === "pass" ? "ok" : policy === "conditional" ? "warn" : "risk", at: code === "BHB" ? daysAgo(2) : daysAgo(int(1, 40)) });
      sig(code, "veracode", M.veracodeFindings, { num: findings.veryHigh + findings.high + findings.medium + findings.low, detail: findings, at: code === "BHB" ? daysAgo(2) : undefined });
      sig(code, "veracode", M.veracodeLastScan, { text: (code === "BHB" ? daysAgo(2) : daysAgo(int(1, 40))).toISOString() });
    }
  }

  // Readiness checklist (manual), Billing Hub as in the wireframe; others varied
  const BHB_READINESS: Record<string, [("ok" | "warn" | "risk" | "none"), string]> = {
    runbook: ["ok", "SharePoint link"],
    data_classification: ["ok", "PII · payments"],
    architecture_diagram: ["risk", "missing"],
    dr_test: ["warn", "last Mar 2026"],
    tls_cert: ["warn", "expires in 41 days"],
    accessibility: ["risk", "not done"],
    backups: ["ok", "Nov 2026"],
    vendor_contract: ["ok", "n/a · in-house"],
    cloud_cost: ["none", "placeholder · AWS cost data"],
  };
  for (const code of codes) {
    if (notAssessed.has(code)) continue;
    for (const item of READINESS) {
      const [status, text] = code === "BHB" ? BHB_READINESS[item.key]! : item.key === "cloud_cost" ? (["none", "placeholder"] as const) : pick([["ok", "done"], ["ok", "done"], ["warn", "needs review"], ["risk", "missing"]] as const);
      sig(code, "manual", readinessMetric(item.key), { text, status });
    }
  }

  await db.signal.createMany({ data: signals });

  // Notes
  const NOTES: [string, "interview" | "question" | "decision" | "risk", string, number][] = [
    ["BHB", "interview", "Upgrade to .NET 10 not budgeted yet; dev manager estimates 6–8 weeks.", 1],
    ["BHB", "question", "Who owns the daily payment file from the ERP?", 4],
    ["BHB", "risk", "Only the lead developer knows the month-end reconciliation batch.", 9],
    ["BHB", "decision", "Keep on AWS; no move to Azure planned this year.", 15],
    ["BHB", "interview", "Business owners want online payment receipts before the upgrade.", 21],
    ["PRH", "interview", "Report layout changes twice a year when accounting updates its template.", 3],
    ["CPX", "risk", "Access file lives on a shared drive with no backups beyond nightly copies.", 30],
    ["PLN", "question", "Which JDK vendor supports Java 11 here, and until when?", 12],
  ];
  for (const [code, kind, body, ago] of NOTES)
    await db.note.create({ data: { applicationId: appId[code]!, kind, body, author: "You", createdAt: daysAgo(ago) } });

  // Nightly score snapshots: today's real scores plus a gentle 12-week history
  const portfolio = await loadPortfolio(db, today);
  const history: object[] = [];
  for (const app of portfolio) {
    if (app.rating.score === null) continue;
    let s = app.rating.score;
    const points: [number, number][] = [[0, s]];
    if (app.code === "BHB") {
      // dropped from Watch to Critical two days ago, when the Veracode scan failed
      [52, 53, 51, 53, 52, 54, 53, 55, 54, 55, 54].forEach((v, i) => points.push([(i + 1) * 7, v]));
      points.push([3, 51]);
    } else {
      for (let w = 1; w <= 11; w++) {
        s = Math.max(5, Math.min(98, s + int(-3, 3)));
        points.push([w * 7, s]);
      }
    }
    for (const [ago, v] of points)
      history.push({ applicationId: app.id, dataSourceId: src.atlas, metric: M.score, valueNum: v, status: v >= 70 ? "ok" : v >= 50 ? "warn" : "risk", capturedAt: daysAgo(ago === 0 ? (app.code === "BHB" ? 2 : 0) : ago) });
  }
  await db.signal.createMany({ data: history as never });

  // Activity feed
  const dormantApp = portfolio.find((a) => a.activity.status === "dormant");
  const FEED: [number, string | null, "score_change" | "note" | "import" | "sync" | "link" | "edit" | "alert", string, string][] = [
    [2, "BHB", "score_change", "Billing Hub dropped to Critical: Veracode scan failed policy", "Atlas nightly"],
    [3, "PRH", "note", "You added notes to Payment Report Handler from an interview", "You"],
    [4, dormantApp?.code ?? null, "alert", `${dormantApp?.name ?? "A repo"} has had no commits for 180 days`, "GitHub sync"],
    [5, null, "import", "4 apps updated from inventory.xlsx re-import", "You"],
    [6, null, "sync", "GitHub sync linked 3 new repositories", "GitHub sync"],
    [8, "BHB", "link", "Jenkins job billing-hub/main linked to Billing Hub", "You"],
    [11, "QAC", "score_change", "Quality Console moved to Good", "Atlas nightly"],
    [13, "WMS", "edit", "Tier set to 1 for Warehouse Manager", "You"],
  ];
  for (const [ago, code, kind, summary, actor] of FEED)
    await db.activity.create({ data: { occurredAt: daysAgo(ago), applicationId: code ? appId[code] : null, kind, summary, actor } });

  // Written last: marks the sample load as finished (see databaseState).
  await db.dataSource.update({ where: { kind: "manual" }, data: { settings: { sample: "complete" } } });

  const counts = {
    apps: await db.application.count(),
    people: await db.person.count(),
    openPositions: await db.position.count({ where: { status: "open" } }),
    signals: await db.signal.count(),
  };
  console.log("Sample data loaded:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
