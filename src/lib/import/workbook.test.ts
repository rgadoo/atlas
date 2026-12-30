/** Real .xlsx files, built here byte by byte: ordinary ones, and small ones made to bring Atlas down. */
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decode, readUpload } from "./read";

function zip(files: Record<string, string>, claim?: number): ArrayBuffer {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const packed = deflateRawSync(Buffer.from(text));
    const n = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc(text), 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(claim ?? Buffer.byteLength(text), 22);
    head.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    head.copy(entry, 10, 8, 30);
    entry.writeUInt16LE(0, 30);
    entry.writeUInt32LE(at, 42);
    parts.push(head, n, packed);
    dir.push(entry, n);
    at += 30 + n.length + packed.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, d, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}
function crc(text: string): number {
  let c = ~0;
  for (const b of Buffer.from(text)) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
const workbook = (cells: string, claim?: number) =>
  new File(
    [
      zip(
        {
          "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
          "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Apps" sheetId="1" r:id="rId1"/></sheets></workbook>`,
          "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
          "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`,
        },
        claim,
      ),
    ],
    "inventory.xlsx",
  );
const cell = (r: string, t: string) => `<c r="${r}" t="inlineStr"><is><t>${t}</t></is></c>`;

describe("workbooks", () => {
  it("reads an ordinary one", async () => {
    const file = workbook(`<row r="1">${cell("A1", "Name")}${cell("B1", "Tier")}</row><row r="2">${cell("A2", "Billing Hub")}<c r="B2"><v>1</v></c></row>`);
    expect(await readUpload(file)).toEqual([{ name: "Apps", rows: [["Name", "Tier"], ["Billing Hub", "1"]] }]);
  });

  it("refuses a sheet with one cell so far away that reading it would fill the memory", async () => {
    const file = workbook(`<row r="1">${cell("A1", "Name")}</row><row r="1048576">${cell("XFD1048576", "x")}</row>`);
    expect(file.size).toBeLessThan(3000);
    await expect(readUpload(file)).rejects.toThrow("reaches down to row 1,048,576 and across 16,384 columns");
  });

  it("refuses one that unpacks to more than it says", async () => {
    await expect(readUpload(workbook(`<row r="1">${cell("A1", "x".repeat(5000))}</row>`, 100))).rejects.toThrow("couldn't be read");
  });
});

describe("text files as Excel saves them", () => {
  const csv = "Name\tOwner\nBilling Hub\tZoë";
  it("reads Unicode text, plain UTF-8 and older Windows files", () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, "utf16le")]);
    expect(decode(new Uint8Array(utf16).buffer)).toBe(csv);
    expect(decode(new Uint8Array(Buffer.from(`\ufeff${csv}`)).buffer)).toBe(csv);
    expect(decode(new Uint8Array(Buffer.from(csv, "latin1")).buffer)).toBe(csv);
  });
  it("drops codes the database refuses", async () => {
    const [sheet] = await readUpload(new File(["Name,Owner\nBill\u0000ing\u0007,Uma\ud83d"], "a.csv"));
    expect(sheet!.rows[1]![0]).toBe("Billing");
  });
});
