import { describe, expect, it } from "vitest";
import { findHeaderRow, readPasted, readUpload, unzippedSize } from "./read";

/** A zip holding one entry that claims to unpack to `size` bytes (contents aren't needed). */
function zipClaiming(size: number) {
  const name = new TextEncoder().encode("xl/worksheets/sheet1.xml");
  const buf = new ArrayBuffer(46 + name.length + 22);
  const v = new DataView(buf);
  v.setUint32(0, 0x02014b50, true);
  v.setUint32(24, size, true);
  v.setUint16(28, name.length, true);
  new Uint8Array(buf, 46, name.length).set(name);
  const e = 46 + name.length;
  v.setUint32(e, 0x06054b50, true);
  v.setUint16(e + 8, 1, true);
  v.setUint16(e + 10, 1, true);
  v.setUint32(e + 12, 46 + name.length, true);
  v.setUint32(e + 16, 0, true);
  return buf;
}

describe("reading uploads", () => {
  it("reads unpacked sizes from a zip's central directory", () => {
    expect(unzippedSize(zipClaiming(1234))).toBe(1234);
    expect(unzippedSize(new TextEncoder().encode("not a zip at all, just text").buffer)).toBeNull();
  });

  it("refuses a small workbook that would unpack to too much", async () => {
    const file = new File([zipClaiming(3_000_000_000)], "inventory.xlsx");
    await expect(readUpload(file)).rejects.toThrow("too big to read");
  });

  it("reads a CSV with a byte-order mark and a title row", async () => {
    const file = new File(["﻿App inventory\r\nApp Name,Tier\r\nBilling Hub (BHB),1\r\n"], "apps.csv");
    const [sheet] = await readUpload(file);
    expect(sheet!.rows).toEqual([["App inventory", ""], ["App Name", "Tier"], ["Billing Hub (BHB)", "1"]]);
    expect(findHeaderRow(sheet!.rows)).toBe(1);
  });

  it("reads rows copied out of a spreadsheet, commas and line breaks in cells included", () => {
    const [sheet] = readPasted('App name\tNotes\r\nBilling Hub\t"Two\nlines, one cell"\r\n');
    expect(sheet!.rows).toHaveLength(2);
    expect(sheet!.rows[1]![0]).toBe("Billing Hub");
    expect(sheet!.rows[1]![1]).toContain("lines, one cell");
    expect(() => readPasted("just one line")).toThrow("at least two rows");
  });
});
