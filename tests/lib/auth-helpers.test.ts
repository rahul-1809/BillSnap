import { describe, it, expect } from "vitest";
import {
  generateSetupToken,
  verifySetupToken,
  canInviteRole,
} from "@/lib/auth-helpers";

describe("setup tokens", () => {
  it("generates a raw token, SHA-256 hash, and future expiry ~7 days out", () => {
    const token = generateSetupToken();
    expect(token.raw.length).toBeGreaterThanOrEqual(32);
    expect(token.hash).toMatch(/^[a-f0-9]{64}$/);
    const diffMs = token.expiresAt.getTime() - Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(diffMs).toBeGreaterThan(sevenDaysMs - 60_000);
    expect(diffMs).toBeLessThanOrEqual(sevenDaysMs + 1_000);
  });

  it("verifies a valid matching token before expiry", () => {
    const token = generateSetupToken();
    expect(verifySetupToken(token.raw, token.hash, token.expiresAt)).toBe(true);
  });

  it("rejects an expired token", () => {
    const token = generateSetupToken();
    const expiredAt = new Date(Date.now() - 1000);
    expect(verifySetupToken(token.raw, token.hash, expiredAt)).toBe(false);
  });

  it("rejects a wrong token", () => {
    const token = generateSetupToken();
    expect(verifySetupToken("wrong-token", token.hash, token.expiresAt)).toBe(
      false
    );
  });

  it("rejects empty or mismatched hash inputs", () => {
    const token = generateSetupToken();
    expect(verifySetupToken("", token.hash, token.expiresAt)).toBe(false);
    expect(verifySetupToken(token.raw, "", token.expiresAt)).toBe(false);
    expect(verifySetupToken(token.raw, "not-a-valid-hash", token.expiresAt)).toBe(
      false
    );
  });
});

describe("canInviteRole", () => {
  it("blocks inviting a second active MANAGER", () => {
    expect(canInviteRole("MANAGER", true)).toBe(false);
  });

  it("allows inviting a MANAGER when no active manager exists", () => {
    expect(canInviteRole("MANAGER", false)).toBe(true);
  });

  it("allows inviting ASSISTANT and DIRECTOR regardless of active manager", () => {
    expect(canInviteRole("ASSISTANT", true)).toBe(true);
    expect(canInviteRole("ASSISTANT", false)).toBe(true);
    expect(canInviteRole("DIRECTOR", true)).toBe(true);
    expect(canInviteRole("DIRECTOR", false)).toBe(true);
  });
});
