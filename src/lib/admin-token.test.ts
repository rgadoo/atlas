import { describe, expect, it } from "vitest";
import { AttemptLimiter, keyMatches, keyStatus, makeToken, safeNext, SESSION_HOURS, tokenValid } from "./admin-token";

const KEY = "correct-horse-battery-staple";
const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

describe("keyStatus", () => {
  it("is off without a key and refuses short ones", () => {
    expect(keyStatus(undefined)).toBe("missing");
    expect(keyStatus("   ")).toBe("missing");
    expect(keyStatus("abc")).toBe("short");
    expect(keyStatus("abcd")).toBe("ok");
    // Where other machines can reach Atlas, a short key could be guessed.
    expect(keyStatus("abcd", true)).toBe("short");
    expect(keyStatus("a-key-of-16-char", true)).toBe("ok");
    expect(keyStatus(KEY)).toBe("ok");
  });
});

describe("keyMatches", () => {
  it("matches only the exact key, ignoring surrounding spaces", () => {
    expect(keyMatches(KEY, KEY)).toBe(true);
    expect(keyMatches(` ${KEY}\n`, KEY)).toBe(true);
    expect(keyMatches(KEY.toUpperCase(), KEY)).toBe(false);
    expect(keyMatches(KEY.slice(0, -1), KEY)).toBe(false);
    expect(keyMatches("", KEY)).toBe(false);
  });
});

describe("session token", () => {
  it("is valid until it expires", () => {
    const t = makeToken(KEY, NOW);
    expect(tokenValid(t, KEY, NOW)).toBe(true);
    expect(tokenValid(t, KEY, NOW + SESSION_HOURS * HOUR - 1)).toBe(true);
    expect(tokenValid(t, KEY, NOW + SESSION_HOURS * HOUR)).toBe(false);
  });

  it("stops working when the key changes", () => {
    expect(tokenValid(makeToken(KEY, NOW), `${KEY}-new`, NOW)).toBe(false);
  });

  it("rejects a forged or edited cookie", () => {
    const [expires, sig] = makeToken(KEY, NOW).split(".");
    expect(tokenValid(undefined, KEY, NOW)).toBe(false);
    expect(tokenValid("", KEY, NOW)).toBe(false);
    expect(tokenValid("yes", KEY, NOW)).toBe(false);
    // A later expiry with the old signature.
    expect(tokenValid(`${Number(expires) + HOUR}.${sig}`, KEY, NOW)).toBe(false);
    // One changed character in the signature.
    const flipped = sig!.slice(0, -1) + (sig!.endsWith("A") ? "B" : "A");
    expect(tokenValid(`${expires}.${flipped}`, KEY, NOW)).toBe(false);
  });

  it("rejects a token that claims to last longer than any session", () => {
    const farFuture = makeToken(KEY, NOW + 100 * HOUR);
    expect(tokenValid(farFuture, KEY, NOW)).toBe(false);
  });
});

describe("AttemptLimiter", () => {
  it("pauses one client after too many wrong keys, then lets it try again", () => {
    const l = new AttemptLimiter(3, 100, 15 * 60_000);
    for (let i = 0; i < 3; i++) l.fail("a", NOW + i);
    expect(l.blockedFor("a", NOW + 3)).toBeGreaterThan(0);
    expect(l.blockedFor("b", NOW + 3)).toBe(0);
    expect(l.blockedFor("a", NOW + 15 * 60_000 + 1)).toBe(0);
  });

  it("pauses everyone after too many wrong keys in all", () => {
    const l = new AttemptLimiter(100, 5, 15 * 60_000);
    for (let i = 0; i < 5; i++) l.fail(`client-${i}`, NOW + i);
    expect(l.blockedFor("someone-new", NOW + 10)).toBeGreaterThan(0);
  });

  it("forgets a client's mistakes once it gets the key right", () => {
    const l = new AttemptLimiter(2, 100, 15 * 60_000);
    l.fail("a", NOW);
    l.clear("a");
    l.fail("a", NOW + 1);
    expect(l.blockedFor("a", NOW + 2)).toBe(0);
  });
});

describe("safeNext", () => {
  it("keeps paths inside Atlas", () => {
    expect(safeNext("/import")).toBe("/import");
    expect(safeNext("/applications/BHB?tab=1")).toBe("/applications/BHB?tab=1");
  });

  it("never sends anyone to another site", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "evil", "", undefined, ["/import"], "/a b", "/.//evil.example", "/x/..//evil.example", "/%2e//evil.example", "/\t/evil.example"]) {
      expect(safeNext(bad)).toBe("/admin");
    }
  });
});
