/**
 * Reference data every Atlas database needs, sample or real:
 * - the technology catalog: public vendor support dates and common spellings, so an
 *   imported "MS SQL 2019" or "On-prem" is recognised;
 * - the list of data sources (GitHub, Jenkins, ...), all "not connected" until set up.
 *
 * Loading only adds what is new since the last start: technologies, data sources and spellings.
 * It never changes dates or removes anything, and what you renamed or deleted in Atlas stays that way.
 *
 *   npx tsx prisma/catalog.ts
 */
import { techKey } from "../src/lib/import/cells";
import "dotenv/config";
import { createPrisma, type Db } from "../src/lib/db";

type Category = "runtime" | "framework" | "data_access" | "database" | "os" | "hosting" | "language" | "tool";

export interface CatalogTech {
  name: string;
  family: string;
  version?: string;
  category: Category;
  vendor?: string;
  /** Last day of regular support, then of security fixes (YYYY-MM-DD). */
  supportEnd?: string;
  securityEnd?: string;
  supportNote?: string;
  isLts?: boolean;
  /** endoflife.date product and cycle, for a future sync. */
  eol?: readonly [string, string];
  advisory?: string;
  /** Other spellings seen in inventories. Matching ignores case, spaces and punctuation. */
  aliases?: readonly string[];
}

const sql = (year: string) => [`SQL ${year}`, `MSSQL ${year}`, `MS SQL ${year}`, `SQL Server ${year}`, `Microsoft SQL Server ${year}`];
const win = (v: string) => [`Windows ${v}`, `Win Server ${v}`, `WS ${v}`, `WS${v}`, `Windows Server ${v}`];

/** Support dates from vendor lifecycle pages (via endoflife.date), checked Dec 2026. */
export const TECH: readonly CatalogTech[] = [
  // Runtimes
  { name: ".NET Framework 4.8", family: ".NET Framework", version: "4.8", category: "runtime", vendor: "Microsoft", supportNote: "Tied to Windows", aliases: [".NET 4.8", "NET Framework 4.8", ".NET Framework 4.8.1", "dotnet framework 4.8"] },
  { name: ".NET Core 3.1", family: ".NET", version: "3.1", category: "runtime", vendor: "Microsoft", supportEnd: "2022-12-13", securityEnd: "2022-12-13", isLts: true, eol: ["dotnet", "3.1"], aliases: ["dotnet core 3.1"] },
  { name: ".NET 6", family: ".NET", version: "6", category: "runtime", vendor: "Microsoft", supportEnd: "2024-11-12", securityEnd: "2024-11-12", isLts: true, eol: ["dotnet", "6"], aliases: [".NET Core 6", "dotnet 6"] },
  { name: ".NET 8", family: ".NET", version: "8", category: "runtime", vendor: "Microsoft", supportEnd: "2026-11-10", securityEnd: "2026-11-10", isLts: true, eol: ["dotnet", "8"], aliases: [".NET Core 8", "dotnet 8"] },
  { name: ".NET 9", family: ".NET", version: "9", category: "runtime", vendor: "Microsoft", supportEnd: "2026-11-10", securityEnd: "2026-11-10", eol: ["dotnet", "9"], aliases: ["dotnet 9"] },
  { name: ".NET 10", family: ".NET", version: "10", category: "runtime", vendor: "Microsoft", supportEnd: "2028-11-14", securityEnd: "2028-11-14", isLts: true, eol: ["dotnet", "10"], aliases: ["dotnet 10"] },
  { name: "Node.js 18", family: "Node.js", version: "18", category: "runtime", vendor: "OpenJS", supportEnd: "2025-04-30", securityEnd: "2025-04-30", isLts: true, eol: ["nodejs", "18"], aliases: ["Node 18", "NodeJS 18"] },
  { name: "Node.js 20", family: "Node.js", version: "20", category: "runtime", vendor: "OpenJS", supportEnd: "2026-04-30", securityEnd: "2026-04-30", isLts: true, eol: ["nodejs", "20"], aliases: ["Node 20", "NodeJS 20"] },
  { name: "Node.js 22", family: "Node.js", version: "22", category: "runtime", vendor: "OpenJS", supportEnd: "2025-10-21", securityEnd: "2027-04-30", isLts: true, eol: ["nodejs", "22"], aliases: ["Node 22", "NodeJS 22"] },
  { name: "Node.js 24", family: "Node.js", version: "24", category: "runtime", vendor: "OpenJS", supportEnd: "2026-10-20", securityEnd: "2028-04-30", isLts: true, eol: ["nodejs", "24"], aliases: ["Node 24", "NodeJS 24"] },
  { name: "Java 8", family: "Java", version: "8", category: "runtime", vendor: "Depends on JDK", supportNote: "LTS; dates depend on the JDK vendor", isLts: true, aliases: ["JDK 8", "Java 1.8", "OpenJDK 8"] },
  { name: "Java 11", family: "Java", version: "11", category: "runtime", vendor: "Depends on JDK", supportNote: "LTS; dates depend on the JDK vendor", isLts: true, aliases: ["JDK 11", "OpenJDK 11"] },
  { name: "Java 17", family: "Java", version: "17", category: "runtime", vendor: "Depends on JDK", supportNote: "LTS; dates depend on the JDK vendor", isLts: true, aliases: ["JDK 17", "OpenJDK 17"] },
  { name: "Java 21", family: "Java", version: "21", category: "runtime", vendor: "Depends on JDK", supportNote: "LTS; dates depend on the JDK vendor", isLts: true, aliases: ["JDK 21", "OpenJDK 21"] },
  // Frameworks
  { name: "ASP.NET Web Forms", family: "ASP.NET", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework", advisory: "Web Forms: rewrite needed", aliases: ["Web Forms", "WebForms", "ASP.NET WebForms"] },
  { name: "ASP.NET MVC 5", family: "ASP.NET", version: "5", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework", aliases: ["MVC 5", "ASP.NET MVC"] },
  { name: "ASP.NET Core MVC", family: "ASP.NET Core", category: "framework", vendor: "Microsoft", supportNote: "Ships with .NET", aliases: ["ASP.NET Core", ".NET Core MVC"] },
  { name: "Razor Pages", family: "ASP.NET Core", category: "framework", vendor: "Microsoft", supportNote: "Ships with .NET" },
  { name: "Blazor", family: "ASP.NET Core", category: "framework", vendor: "Microsoft", supportNote: "Ships with .NET" },
  { name: "Classic ASP", family: "Classic ASP", category: "framework", vendor: "Microsoft", supportNote: "Tied to Windows and IIS", advisory: "Classic ASP: rewrite needed", aliases: ["ASP Classic", "ASP 3.0"] },
  { name: "Windows Forms", family: "Windows Forms", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework", aliases: ["WinForms"] },
  { name: "WCF", family: "WCF", category: "framework", vendor: "Microsoft", supportNote: "Tied to .NET Framework", aliases: ["Windows Communication Foundation"] },
  { name: "Spring Boot", family: "Spring", category: "framework", vendor: "Broadcom", supportNote: "Check the Spring release in use" },
  { name: "Express", family: "Express", category: "framework", vendor: "OpenJS", supportNote: "Follows Node.js", aliases: ["Express.js", "ExpressJS"] },
  { name: "Angular", family: "Angular", category: "framework", vendor: "Google", supportNote: "Check the Angular release in use" },
  { name: "AngularJS", family: "AngularJS", category: "framework", vendor: "Google", supportEnd: "2021-12-31", securityEnd: "2021-12-31", advisory: "AngularJS: rewrite needed", aliases: ["Angular JS", "Angular 1"] },
  { name: "React", family: "React", category: "framework", vendor: "Meta", supportNote: "Check the React release in use", aliases: ["ReactJS", "React.js"] },
  { name: "jQuery", family: "jQuery", category: "framework", vendor: "OpenJS", supportNote: "Check the jQuery release in use" },
  // Data access
  { name: "EF Core 8", family: "Entity Framework", version: "8", category: "data_access", vendor: "Microsoft", supportEnd: "2026-11-10", securityEnd: "2026-11-10", isLts: true, eol: ["efcore", "8"], aliases: ["Entity Framework Core 8", "EFCore 8"] },
  { name: "Entity Framework 6", family: "Entity Framework", version: "6", category: "data_access", vendor: "Microsoft", supportNote: "Tied to .NET Framework", aliases: ["EF6", "EF 6"] },
  // Databases
  { name: "SQL Server 2012", family: "SQL Server", version: "2012", category: "database", vendor: "Microsoft", supportEnd: "2017-07-11", securityEnd: "2022-07-12", eol: ["mssqlserver", "11.0"], aliases: sql("2012") },
  { name: "SQL Server 2014", family: "SQL Server", version: "2014", category: "database", vendor: "Microsoft", supportEnd: "2019-07-09", securityEnd: "2024-07-09", eol: ["mssqlserver", "12.0"], aliases: sql("2014") },
  { name: "SQL Server 2016", family: "SQL Server", version: "2016", category: "database", vendor: "Microsoft", supportEnd: "2021-07-13", securityEnd: "2026-07-14", eol: ["mssqlserver", "13.0"], aliases: sql("2016") },
  { name: "SQL Server 2017", family: "SQL Server", version: "2017", category: "database", vendor: "Microsoft", supportEnd: "2022-10-11", securityEnd: "2027-10-12", eol: ["mssqlserver", "14.0"], aliases: sql("2017") },
  { name: "SQL Server 2019", family: "SQL Server", version: "2019", category: "database", vendor: "Microsoft", supportEnd: "2025-02-28", securityEnd: "2030-01-08", eol: ["mssqlserver", "15.0"], aliases: sql("2019") },
  { name: "SQL Server 2022", family: "SQL Server", version: "2022", category: "database", vendor: "Microsoft", supportEnd: "2028-01-11", securityEnd: "2033-01-11", eol: ["mssqlserver", "16.0"], aliases: sql("2022") },
  { name: "Azure SQL", family: "Azure SQL", category: "database", vendor: "Microsoft", supportNote: "Managed service", aliases: ["Azure SQL Database", "Azure SQL DB"] },
  { name: "Access 2013", family: "Microsoft Access", version: "2013", category: "database", vendor: "Microsoft", supportEnd: "2018-04-10", securityEnd: "2023-04-11", advisory: "MS Access database", aliases: ["MS Access 2013"] },
  { name: "Access 2016", family: "Microsoft Access", version: "2016", category: "database", vendor: "Microsoft", supportEnd: "2020-10-13", securityEnd: "2025-10-14", advisory: "MS Access database", aliases: ["MS Access 2016"] },
  { name: "Access 2019", family: "Microsoft Access", version: "2019", category: "database", vendor: "Microsoft", supportEnd: "2023-10-10", securityEnd: "2025-10-14", advisory: "MS Access database", aliases: ["MS Access 2019"] },
  { name: "Oracle 12c", family: "Oracle Database", version: "12c", category: "database", vendor: "Oracle", aliases: ["Oracle 12"] },
  { name: "Oracle 19c", family: "Oracle Database", version: "19c", category: "database", vendor: "Oracle", aliases: ["Oracle 19"] },
  { name: "PostgreSQL 13", family: "PostgreSQL", version: "13", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2025-11-13", securityEnd: "2025-11-13", eol: ["postgresql", "13"], aliases: ["Postgres 13"] },
  { name: "PostgreSQL 14", family: "PostgreSQL", version: "14", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2026-11-12", securityEnd: "2026-11-12", eol: ["postgresql", "14"], aliases: ["Postgres 14"] },
  { name: "PostgreSQL 15", family: "PostgreSQL", version: "15", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2027-11-11", securityEnd: "2027-11-11", eol: ["postgresql", "15"], aliases: ["Postgres 15"] },
  { name: "PostgreSQL 16", family: "PostgreSQL", version: "16", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2028-11-09", securityEnd: "2028-11-09", eol: ["postgresql", "16"], aliases: ["Postgres 16"] },
  { name: "PostgreSQL 17", family: "PostgreSQL", version: "17", category: "database", vendor: "PostgreSQL Global Development Group", supportEnd: "2029-11-08", securityEnd: "2029-11-08", eol: ["postgresql", "17"], aliases: ["Postgres 17"] },
  // Operating systems and servers
  { name: "Windows Server 2012 R2", family: "Windows Server", version: "2012 R2", category: "os", vendor: "Microsoft", supportEnd: "2018-10-09", securityEnd: "2023-10-10", eol: ["windows-server", "2012-r2"], aliases: [...win("2012 R2"), "Windows Server 2012", "Windows 2012"] },
  { name: "Windows Server 2016", family: "Windows Server", version: "2016", category: "os", vendor: "Microsoft", supportEnd: "2022-01-11", securityEnd: "2027-01-12", eol: ["windows-server", "2016"], aliases: win("2016") },
  { name: "Windows Server 2019", family: "Windows Server", version: "2019", category: "os", vendor: "Microsoft", supportEnd: "2024-01-09", securityEnd: "2029-01-09", eol: ["windows-server", "2019"], aliases: win("2019") },
  { name: "Windows Server 2022", family: "Windows Server", version: "2022", category: "os", vendor: "Microsoft", supportEnd: "2026-10-13", securityEnd: "2031-10-14", eol: ["windows-server", "2022"], aliases: win("2022") },
  { name: "Windows Server 2025", family: "Windows Server", version: "2025", category: "os", vendor: "Microsoft", supportEnd: "2029-11-13", securityEnd: "2034-11-14", eol: ["windows-server", "2025"], aliases: win("2025") },
  { name: "RHEL 8", family: "Red Hat Enterprise Linux", version: "8", category: "os", vendor: "Red Hat", supportEnd: "2024-05-31", securityEnd: "2029-05-31", eol: ["rhel", "8"], aliases: ["Red Hat 8", "Red Hat Enterprise Linux 8"] },
  { name: "RHEL 9", family: "Red Hat Enterprise Linux", version: "9", category: "os", vendor: "Red Hat", supportEnd: "2027-05-31", securityEnd: "2032-05-31", eol: ["rhel", "9"], aliases: ["Red Hat 9", "Red Hat Enterprise Linux 9"] },
  { name: "IIS", family: "IIS", category: "tool", vendor: "Microsoft", supportNote: "Tied to Windows Server", aliases: ["Internet Information Services"] },
  { name: "SSRS", family: "SQL Server Reporting Services", category: "tool", vendor: "Microsoft", supportNote: "Tied to SQL Server", aliases: ["SQL Server Reporting Services", "Reporting Services"] },
  { name: "SSIS", family: "SQL Server Integration Services", category: "tool", vendor: "Microsoft", supportNote: "Tied to SQL Server", aliases: ["SQL Server Integration Services", "Integration Services"] },
  // Hosting
  { name: "On-premises", family: "On-premises", category: "hosting", supportNote: "Your data centre", aliases: ["On-prem", "On prem", "Onprem", "On premise", "On-premise", "Data center", "Data centre"] },
  { name: "AWS", family: "AWS", category: "hosting", vendor: "Amazon", supportNote: "Cloud service", aliases: ["Amazon Web Services", "Amazon"] },
  { name: "Azure", family: "Azure", category: "hosting", vendor: "Microsoft", supportNote: "Cloud service", aliases: ["Microsoft Azure"] },
  { name: "Google Cloud", family: "Google Cloud", category: "hosting", vendor: "Google", supportNote: "Cloud service", aliases: ["GCP", "Google Cloud Platform"] },
];

export const SOURCES: readonly { kind: string; name: string; secretEnv?: string; baseUrl?: string }[] = [
  { kind: "github", name: "GitHub", secretEnv: "GITHUB_TOKEN", baseUrl: "https://github.com" },
  { kind: "jenkins", name: "Jenkins", secretEnv: "JENKINS_TOKEN" },
  { kind: "endoflife", name: "endoflife.date", baseUrl: "https://endoflife.date" },
  { kind: "veracode", name: "Veracode", secretEnv: "VERACODE_API_KEY" },
  { kind: "dependabot", name: "Dependabot & secret scanning" },
  { kind: "azure_repos", name: "Azure Repos" },
  { kind: "azure_pipelines", name: "Azure Pipelines" },
  { kind: "github_actions", name: "GitHub Actions" },
  { kind: "sonarqube", name: "SonarQube" },
  { kind: "servicenow", name: "ServiceNow" },
  { kind: "monitoring", name: "Azure Monitor / CloudWatch" },
  { kind: "jira", name: "Jira / Azure Boards" },
  { kind: "sharepoint", name: "SharePoint / Confluence" },
  { kind: "cloud_cost", name: "Cloud cost" },
  { kind: "manual", name: "Manual entry" },
  { kind: "atlas", name: "Atlas nightly scores" },
];

const date = (s: string) => new Date(`${s}T00:00:00Z`);

/** The row a catalog entry becomes. */
export function techRow(t: CatalogTech) {
  return {
    name: t.name,
    family: t.family,
    version: t.version ?? null,
    category: t.category,
    vendor: t.vendor ?? null,
    supportEnd: t.supportEnd ? date(t.supportEnd) : null,
    securityEnd: t.securityEnd ? date(t.securityEnd) : null,
    supportNote: t.supportNote ?? null,
    isLts: t.isLts ?? false,
    eolProduct: t.eol?.[0] ?? null,
    eolCycle: t.eol?.[1] ?? null,
    datesSource: t.eol ? ("endoflife" as const) : t.supportEnd ? ("vendor" as const) : ("manual" as const),
    datesCheckedOn: t.supportEnd ? date("2026-12-09") : null,
    advisory: t.advisory ?? null,
    aliases: t.aliases ? [...t.aliases] : [],
  };
}

const LOADED = "catalog";

/**
 * Adds catalog technologies, spellings and data sources that are new since the last start. What was added
 * once is remembered, so something renamed, merged or deleted in Atlas doesn't come back.
 */
export async function loadCatalog(db: Db) {
  const have = await db.technology.findMany({ select: { id: true, name: true, aliases: true } });
  const row = await db.setting.findUnique({ where: { key: LOADED } });
  // An empty list was never loaded, or was cleared to start over: nothing to remember then.
  const loaded = new Map(Object.entries((have.length ? (row?.value ?? {}) : {}) as Record<string, string[]>));
  const byName = new Map(have.map((t) => [t.name, t]));
  // Every spelling somebody's technology already answers to: adding it again would make two of one thing.
  const taken = new Set(have.flatMap((t) => [t.name, ...t.aliases].map(techKey)));
  const fresh = TECH.filter((t) => !loaded.has(t.name) && ![t.name, ...(t.aliases ?? [])].some((n) => taken.has(techKey(n))));
  const tech = await db.technology.createMany({ data: fresh.map(techRow), skipDuplicates: true });
  // Technologies that existed before a catalog spelling was added still learn it.
  let aliases = 0;
  for (const t of TECH) {
    const known = byName.get(t.name);
    if (!known) continue;
    const missing = (t.aliases ?? []).filter((a) => !loaded.get(t.name)?.includes(a) && !taken.has(techKey(a)));
    if (!missing.length) continue;
    await db.technology.update({ where: { id: known.id }, data: { aliases: { push: missing } } });
    aliases += missing.length;
  }
  const value = Object.fromEntries(TECH.map((t) => [t.name, [...(t.aliases ?? [])]]));
  await db.setting.upsert({ where: { key: LOADED }, update: { value }, create: { key: LOADED, value } });
  const sources = await db.dataSource.createMany({
    data: SOURCES.map((s) => ({ kind: s.kind as never, name: s.name, secretEnv: s.secretEnv ?? null, baseUrl: s.baseUrl ?? null })),
    skipDuplicates: true,
  });
  return { technologies: tech.count, aliases, dataSources: sources.count };
}

async function main() {
  const db = createPrisma();
  const added = await loadCatalog(db);
  console.log(
    added.technologies + added.aliases + added.dataSources
      ? `Reference data: added ${added.technologies} technologies, ${added.aliases} spellings, ${added.dataSources} data sources.`
      : "Reference data up to date.",
  );
  await db.$disconnect();
}

if (process.argv[1]?.endsWith("catalog.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
