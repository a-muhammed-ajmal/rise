import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

// Stubbed so these cases never reach the network for the project's key set —
// jwks.test.ts covers the cache itself.
vi.mock("@/lib/supabase/jwks", () => ({
  cachedJwks: vi.fn().mockResolvedValue({
    keys: [{ kty: "EC", key_ops: ["verify"], kid: "test-kid" }],
  }),
}));

import { updateSession } from "../middleware";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextRequest } from "next/server";

function makeRequest(pathname: string): NextRequest {
  const url = new URL(pathname, "http://localhost:3000");
  return new NextRequest(url);
}

// updateSession authenticates with getClaims(), which verifies the access
// token's signature locally against the cached JWKS instead of calling the
// Auth server. `claims` is the decoded JWT payload, so `sub` stands in for the
// user id and `email` is read straight off it.
function setupMockAuth(
  user: { id: string; email?: string } | null,
  opts?: { signOut?: () => Promise<void> },
) {
  const mockSupabase = {
    auth: {
      getClaims: vi.fn().mockResolvedValue({
        data: user ? { claims: { sub: user.id, email: user.email } } : null,
        error: null,
      }),
      signOut: opts?.signOut ?? vi.fn().mockResolvedValue({}),
    },
  };
  vi.mocked(createServerClient).mockReturnValue(mockSupabase as never);
  return mockSupabase;
}

describe("updateSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";
    process.env.ALLOWED_USER_EMAIL = "owner@example.com";
  });

  it("redirects unauthenticated users to /login", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/productivity"));
    expect(response.headers.get("location")).toContain("/login");
    expect(response.status).toBe(307);
  });

  it("allows unauthenticated access to /login", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/login"));
    expect(response.headers.get("location")).toBeNull();
  });

  it("allows unauthenticated access to /auth paths", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/auth/callback"));
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects authenticated users away from /login to /", async () => {
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    const response = await updateSession(makeRequest("/login"));
    expect(response.headers.get("location")).toContain("/");
    expect(response.status).toBe(307);
  });

  it("passes through authenticated users on app routes", async () => {
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    const response = await updateSession(makeRequest("/productivity"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  it("blocks user with wrong email and redirects to /login?error=unauthorized", async () => {
    process.env.ALLOWED_USER_EMAIL = "allowed@example.com";
    const signOut = vi.fn().mockResolvedValue({});
    setupMockAuth({ id: "user-456", email: "hacker@example.com" }, { signOut });
    const response = await updateSession(makeRequest("/productivity"));
    expect(signOut).toHaveBeenCalled();
    expect(response.headers.get("location")).toContain("/login");
    expect(response.headers.get("location")).toContain("error=unauthorized");
  });

  it("allows user with matching ALLOWED_USER_EMAIL", async () => {
    process.env.ALLOWED_USER_EMAIL = "owner@example.com";
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    const response = await updateSession(makeRequest("/productivity"));
    expect(response.headers.get("location")).toBeNull();
  });

  it("invokes setAll cookie handler when cookies are set", async () => {
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    let capturedSetAll: SetAllCookies | null | undefined = null;
    vi.mocked(createServerClient).mockImplementationOnce((_url, _key, opts) => {
      capturedSetAll = opts.cookies.setAll;
      return {
        auth: {
          getClaims: vi.fn().mockResolvedValue({
            data: { claims: { sub: "user-123", email: "owner@example.com" } },
            error: null,
          }),
        },
      } as never;
    });
    await updateSession(makeRequest("/productivity"));
    expect(capturedSetAll).not.toBeNull();
    // Calling setAll should not throw
    expect(() =>
      capturedSetAll!([{ name: "sb-token", value: "abc", options: {} }], {}),
    ).not.toThrow();
  });

  it("passes through cookieless requests to /api/mcp without touching Supabase", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/api/mcp"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("passes through the daily-digest cron POST without a session", async () => {
    // The Vercel cron carries `Authorization: Bearer $CRON_SECRET` and no
    // Supabase cookie. Redirecting it to /login makes the digest silently never
    // run — Vercel records a 307, not a failure. The route enforces its own
    // CRON_SECRET check and fails closed at 503.
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/api/ai/daily-digest"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("passes through the reminder job, and only that push route", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/api/push/dispatch"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();

    for (const path of ["/api/push/test", "/api/push/status", "/api/push/dispatch/x"]) {
      const other = await updateSession(makeRequest(path));
      expect(other.headers.get("location")).toContain("/login");
    }
  });

  it("still redirects unauthenticated requests on other /api paths", async () => {
    setupMockAuth(null);
    const response = await updateSession(makeRequest("/api/push/subscribe"));
    expect(response.headers.get("location")).toContain("/login");
    expect(response.status).toBe(307);
  });

  it("creates Supabase client with correct env vars", async () => {
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    await updateSession(makeRequest("/"));

    expect(createServerClient).toHaveBeenCalledWith(
      "https://test.supabase.co",
      "test-key",
      expect.objectContaining({
        cookies: expect.objectContaining({
          getAll: expect.any(Function),
          setAll: expect.any(Function),
        }),
      }),
    );
  });

  it("fails closed when ALLOWED_USER_EMAIL is missing", async () => {
    delete process.env.ALLOWED_USER_EMAIL;
    setupMockAuth({ id: "user-123", email: "owner@example.com" });
    const response = await updateSession(makeRequest("/productivity"));
    expect(response.status).toBe(503);
    expect(createServerClient).not.toHaveBeenCalled();
  });
});
