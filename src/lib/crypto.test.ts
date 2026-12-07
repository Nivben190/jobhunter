import { describe, expect, it } from "vitest";
import { base32Encode, decrypt, encrypt, hashPassword, totpCode, verifyPassword, verifyTotp } from "./crypto";

describe("crypto", () => {
  it("hashes and verifies passwords", async () => {
    const h = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });

  it("round-trips encryption", () => {
    expect(decrypt(encrypt("refresh-token-123"))).toBe("refresh-token-123");
  });

  it("matches the RFC 6238 SHA1 test vector", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpCode(secret, 59_000, 30, 8)).toBe("94287082");
    expect(verifyTotp(secret, totpCode(secret, 1_000_000), 1_000_000 + 25_000)).toBe(true);
  });
});
