import { describe, it, expect } from "vitest";
import {
  BCRYPT_COST,
  INVITE_TOKEN_TTL_MS,
  RESET_TOKEN_TTL_MS,
  generateSetupToken,
  verifySetupToken,
  canInviteRole,
} from "@/lib/auth-helpers";
import { authConfig } from "@/lib/auth.config";

describe("setup tokens", () => {
  it("uses strong bcrypt cost and shorter TTL for password resets", () => {
    expect(BCRYPT_COST).toBeGreaterThanOrEqual(12);
    expect(RESET_TOKEN_TTL_MS).toBeLessThan(INVITE_TOKEN_TTL_MS);
    expect(RESET_TOKEN_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });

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

describe("edge-safe authConfig.callbacks.session", () => {
  it("preserves id, role, and sessionVersion for active tokens", async () => {
    const result = await authConfig.callbacks.session({
      session: {
        user: {
          id: "",
          name: "",
          email: "",
          role: "ASSISTANT",
        },
        expires: "2099-01-01T00:00:00.000Z",
      },
      token: {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Test User",
        email: "user@test.local",
        role: "MANAGER",
        avatar: "male-1",
        isActive: true,
        sessionVersion: 2,
      },
    } as never);

    expect(result.user?.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(result.user?.role).toBe("MANAGER");
    expect(result.user?.sessionVersion).toBe(2);
    expect(result.user?.avatar).toBe("male-1");
  });

  it("clears user when token is inactive or missing sessionVersion", async () => {
    const inactive = await authConfig.callbacks.session({
      session: {
        user: { id: "", name: "", email: "", role: "ASSISTANT" },
        expires: "2099-01-01T00:00:00.000Z",
      },
      token: {
        id: "11111111-1111-4111-8111-111111111111",
        role: "MANAGER",
        isActive: false,
        sessionVersion: 0,
      },
    } as never);
    expect(inactive.user).toBeUndefined();

    const noVersion = await authConfig.callbacks.session({
      session: {
        user: { id: "", name: "", email: "", role: "ASSISTANT" },
        expires: "2099-01-01T00:00:00.000Z",
      },
      token: {
        id: "11111111-1111-4111-8111-111111111111",
        role: "MANAGER",
        isActive: true,
      },
    } as never);
    expect(noVersion.user).toBeUndefined();
  });
});
