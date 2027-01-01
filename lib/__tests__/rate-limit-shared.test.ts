import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

// The counter that every server instance shares. Outside tests it is the only
// one, and it must refuse when it cannot count: failing open would remove the limit.
async function check() {
  vi.resetModules();
  const { checkRateLimit } = await import("../rate-limit");
  return checkRateLimit("chat:user-1", { limit: 20, windowMs: 60_000 });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("checkRateLimit across server instances", () => {
  it("counts in the database, without storing who it was", async () => {
    rpc.mockResolvedValue({ data: [{ allowed: true, remaining: 19, retry_after_seconds: 0 }], error: null });
    expect(await check()).toEqual({ ok: true, remaining: 19 });
    const [name, sent] = rpc.mock.calls[0];
    expect(name).toBe("check_rate_limit");
    expect(sent).toMatchObject({ p_limit: 20, p_window_seconds: 60 });
    expect(JSON.stringify(sent)).not.toContain("user-1");
  });

  it("says how long to wait once the limit is reached", async () => {
    rpc.mockResolvedValue({ data: [{ allowed: false, remaining: 0, retry_after_seconds: 12 }], error: null });
    expect(await check()).toEqual({ ok: false, retryAfterSec: 12 });
  });

  it("refuses when the counter fails, throws or is not set up", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "db down" } });
    expect(await check()).toMatchObject({ ok: false });
    rpc.mockRejectedValue(new Error("network"));
    expect(await check()).toMatchObject({ ok: false });
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await check()).toMatchObject({ ok: false });
  });
});
