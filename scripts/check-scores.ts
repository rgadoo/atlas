// Prints each app's computed score, for a quick sanity check of the sample data.
import "dotenv/config";
import { createPrisma } from "../src/lib/db";
import { loadPortfolio } from "../src/lib/portfolio";

const db = createPrisma();
async function main() {
const apps = await loadPortfolio(db, new Date());
const bands: Record<string, number> = {};
for (const a of apps) bands[a.rating.band] = (bands[a.rating.band] ?? 0) + 1;
const bhb = apps.find((a) => a.code === "BHB")!;
console.log("BHB", bhb.rating.score, bhb.rating.band, JSON.stringify(bhb.rating.factors), bhb.flags.map((f) => f.label));
console.log("bands", bands);
console.log("past end of support", apps.filter((a) => a.flags.some((f) => f.key.startsWith("ended:"))).length);
console.log("activity", apps.reduce<Record<string, number>>((m, a) => ((m[a.activity.status] = (m[a.activity.status] ?? 0) + 1), m), {}));
console.log(apps.map((a) => `${a.code}:${a.rating.score ?? "-"}`).join(" "));
await db.$disconnect();
}
main();
