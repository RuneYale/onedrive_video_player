/**
 * [INPUT]: depends on describe, expect, test from nsh/test; depends on getNativeKvStore, getNativeSecretStore, probeMpvRuntime from ../src/services/nativeBridge
 * [OUTPUT]: mock-free integration tests exercising real odvp-native KvStore, DPAPI SecretStore, and libmpv MpvRuntime
 * [POS]: tests/ native integration test suite running against the compiled Rust extension with zero mocks
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";
import {
  getNativeKvStore,
  getNativeSecretStore,
  probeMpvRuntime,
} from "../src/services/nativeBridge";

describe("odvp-native real integration (zero mocks)", () => {
  test("KvStore persists, reads, overwrites, and removes keys on real disk", async () => {
    const kv = await getNativeKvStore();
    expect(kv).not.toBeNull();
    if (!kv) return;

    const testKey = `__odvp_integration_kv_${Date.now()}`;
    try {
      expect(kv.getItem(testKey)).toBeNull();
      expect(kv.setItem(testKey, "first-value")).toBe(true);
      expect(kv.getItem(testKey)).toBe("first-value");
      expect(kv.setItem(testKey, "更新后的值")).toBe(true);
      expect(kv.getItem(testKey)).toBe("更新后的值");
      expect(kv.removeItem(testKey)).toBe(true);
      expect(kv.getItem(testKey)).toBeNull();
    } finally {
      kv.removeItem(testKey);
    }
  });

  test("SecretStore encrypts and decrypts via real Windows DPAPI", async () => {
    const secret = await getNativeSecretStore();
    expect(secret).not.toBeNull();
    if (!secret) return;

    const payload = JSON.stringify({
      accessToken: "integration-token",
      note: "中文凭据测试",
    });
    const cipher = secret.protect(payload);
    expect(cipher).not.toBeNull();
    expect(cipher).not.toBe(payload);
    expect(secret.unprotect(cipher!)).toBe(payload);
  });

  test("MpvRuntime.probe returns structured JSON runtime status", async () => {
    const raw = await probeMpvRuntime();
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { available?: boolean };
    expect(typeof parsed.available).toBe("boolean");
  });
});
