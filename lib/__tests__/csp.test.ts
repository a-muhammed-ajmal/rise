import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateSession } = vi.hoisted(() => ({ updateSession: vi.fn() }));
vi.mock("@/lib/supabase/middleware", () => ({ updateSession }));

import { proxy } from "@/proxy";
import { contentSecurityPolicy } from "../csp";

beforeEach(() => {
  updateSession.mockImplementation((request: NextRequest) => NextResponse.next({ request }));
});

const policyOf = (holder: { headers: Headers }) => holder.headers.get("Content-Security-Policy") ?? "";

describe("the page policy", () => {
  it("lets only this request's own inline scripts run", async () => {
    const request = new NextRequest("http://localhost:3000/finance");
    const policy = policyOf(await proxy(request));
    const scripts = policy.split("; ").find((part) => part.startsWith("script-src"));
    expect(scripts).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]{40,}'$/);
    // Next.js takes the nonce for its own scripts from the request.
    expect(policyOf(request)).toBe(policy);
  });

  it("makes a new nonce for every request", async () => {
    const load = async () => policyOf(await proxy(new NextRequest("http://localhost:3000/")));
    expect(await load()).not.toBe(await load());
  });

  it("covers a redirect too", async () => {
    updateSession.mockResolvedValue(NextResponse.redirect("http://localhost:3000/login"));
    expect(policyOf(await proxy(new NextRequest("http://localhost:3000/")))).toContain("'nonce-");
  });

  it("keeps the other rules for a page that cannot carry a nonce", () => {
    const policy = contentSecurityPolicy("'unsafe-inline'");
    for (const rule of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) {
      expect(policy).toContain(rule);
    }
  });
});
