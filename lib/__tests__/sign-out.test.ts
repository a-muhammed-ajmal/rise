import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pausePush: vi.fn(),
  syncPush: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/push/client", () => mocks);
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signOut: mocks.signOut } }),
}));

import { signOut } from "../sign-out";

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.pausePush.mockResolvedValue(undefined);
  mocks.syncPush.mockResolvedValue(null);
  mocks.signOut.mockResolvedValue({ error: null });
});

it("stops reminders before the session ends", async () => {
  await expect(signOut()).resolves.toBe(true);
  expect(mocks.pausePush.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.signOut.mock.invocationCallOrder[0],
  );
  expect(mocks.syncPush).not.toHaveBeenCalled();
});

it("signs out even when reminders cannot be stopped", async () => {
  mocks.pausePush.mockRejectedValue(new Error("offline"));
  await expect(signOut()).resolves.toBe(true);
});

it("turns reminders back on when signing out fails", async () => {
  mocks.signOut.mockResolvedValue({ error: new Error("offline") });
  await expect(signOut()).resolves.toBe(false);
  expect(mocks.syncPush).toHaveBeenCalled();
  mocks.syncPush.mockRejectedValue(new Error("offline"));
  await expect(signOut()).resolves.toBe(false);
});
