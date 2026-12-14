import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreateClient = vi.hoisted(() => vi.fn(() => ({ tag: "admin" })));
vi.mock("@supabase/supabase-js", () => ({ createClient: mockCreateClient }));

import { __resetServiceRoleClient, getServiceRoleClient } from "../admin";

describe("getServiceRoleClient", () => {
  beforeEach(() => {
    __resetServiceRoleClient();
    mockCreateClient.mockClear();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  });

  afterEach(() => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("returns null when the key is missing", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(getServiceRoleClient()).toBeNull();
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("builds one non-persistent client and caches it", () => {
    const first = getServiceRoleClient();
    const second = getServiceRoleClient();
    expect(first).toBe(second);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "service-role-key",
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
  });
});
