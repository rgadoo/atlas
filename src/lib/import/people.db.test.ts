/** Applies and undoes a real holiday sheet on a scratch database. Skipped unless EDGE_DATABASE_URL is set. */
import { afterAll, beforeAll, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { applyPeople, PeopleError, undoPeople } from "./people";

const url = process.env.EDGE_DATABASE_URL;
const NAMES = ["Quentin Sheetman", "Ottoline Rowley", "Ottoline Former"];

it.skipIf(!url)("fills in known people, adds nobody, and undoes cleanly", async () => {
  const load = async (rows: string[][]) => {
    const run = await db.changeSet.create({ data: { source: "import", fileName: "cover.xlsx", actor: "Spreadsheet: cover.xlsx", rows: [{ name: "Holiday", rows }], columnMap: { people: true }, decisions: {} } });
    await applyPeople(db, run.id);
    return run.id;
  };
  const days = async () => (await db.workDay.findMany({ where: { person: { fullName: { in: NAMES } } }, orderBy: [{ day: "asc" }, { person: { fullName: "asc" } }], include: { person: true } })).map((d) => `${d.person.fullName.split(" ")[0]} ${d.day.toISOString().slice(0, 10)} ${d.working}`);
  const before = await db.person.count();

  const first = await load([["Name", "Phone", "12/24/2030", "12/25/2030"], ["Sheetman,Quentin R", "555-0142", "Yes", "NO"], ["Rowley,Ottoline", "", "no", ""], ["Nobody,Known", "555-0100", "Yes", "Yes"]]);
  expect(await db.person.count()).toBe(before);
  expect(await days()).toEqual(["Ottoline 2030-12-24 false", "Quentin 2030-12-24 true", "Quentin 2030-12-25 false"]);
  expect((await db.person.findFirstOrThrow({ where: { fullName: NAMES[0] } })).phone).toBe("555-0142");

  // A newer copy changes one day; undoing it brings the older answer back, and leaves the rest.
  const second = await load([["Name", "12/24/2030"], ["Quentin Sheetman", "no"]]);
  expect(await days()).toContain("Quentin 2030-12-24 false");
  await undoPeople(db, second);
  expect(await days()).toContain("Quentin 2030-12-24 true");
  await expect(undoPeople(db, second)).rejects.toThrow(PeopleError);

  await undoPeople(db, first);
  expect(await days()).toEqual([]);
  expect((await db.person.findFirstOrThrow({ where: { fullName: NAMES[0] } })).phone).toBeNull();

  // Undone oldest first: the newer sheet's word stays, and nothing is left at the end.
  const [a, b] = [await load([["Name", "12/24/2030"], ["Quentin Sheetman", "yes"]]), await load([["Name", "12/24/2030"], ["Quentin Sheetman", "yes"]])];
  await undoPeople(db, a);
  expect(await days()).toEqual(["Quentin 2030-12-24 true"]);
  await undoPeople(db, b);
  expect(await days()).toEqual([]);

  // An email a former colleague's record still holds doesn't stop the rest of the file.
  await db.person.create({ data: { fullName: NAMES[2]!, isActive: false, email: "ottoline@example.org" } });
  await undoPeople(db, await load([["Name", "Email", "Phone"], ["Ottoline Rowley", "ottoline@example.org", "555-0143"]]));
}, 60_000);

let db: PrismaClient;
beforeAll(async () => {
  if (!url) return;
  assertEdgeDatabase(url);
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  await db.person.deleteMany({ where: { fullName: { in: NAMES } } });
  for (const fullName of NAMES.slice(0, 2)) await db.person.create({ data: { fullName } });
});
afterAll(async () => {
  if (!db) return;
  await db.person.deleteMany({ where: { fullName: { in: NAMES } } });
  await db.$disconnect();
});
