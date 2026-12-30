import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const status = (host: string) => proxy(new NextRequest("http://localhost/find", { headers: { host } })).status;

describe("which names Atlas answers to", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("answers this machine, with or without a port", () => {
    for (const h of ["localhost", "localhost:3000", "LOCALHOST:3000", "127.0.0.1:3000", "[::1]:3000", "atlas.localhost"]) expect(status(h), h).toBe(200);
  });
  it("refuses a page that points its own name here", () => {
    for (const h of ["evil.example", "evil.example:3000", "localhost.evil.example", "evillocalhost", "127.0.0.1.evil.example"]) expect(status(h), h).toBe(421);
  });
  it("answers names that were allowed", () => {
    vi.stubEnv("ATLAS_ALLOWED_HOSTS", " atlas.example.org , other.example ");
    expect(status("Atlas.example.org:443")).toBe(200);
    expect(status("third.example")).toBe(421);
  });
});
