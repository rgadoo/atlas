const HEADER = ["App code", "App name", "Business area", "Tier", "Lifecycle", "Description", "Business owner", "Dev manager", "Principal architect", "Developers", "Stack", "Database", "Hosting", "Repository", "Jenkins job", "Veracode profile"];
const EXAMPLE = ["BHB", "Billing Hub", "Finance", "1", "Active", "Central billing for customer invoices", "Alex Chen*; Morgan Hale", "Uma Patel", "NA", "Sam Ortiz*; Riya Kapoor; Developer (Open)", ".NET 8, ASP.NET Core MVC, EF Core 8", "SQL Server 2019", "AWS", "sample-org/billing-hub", "finance/billing-hub", "Billing Hub"];

const csv = (cells: string[]) => cells.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");

export function GET() {
  return new Response(`${csv(HEADER)}\n${csv(EXAMPLE)}\n`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="atlas-import-template.csv"' },
  });
}
