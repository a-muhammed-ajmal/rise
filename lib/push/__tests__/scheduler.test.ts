// @vitest-environment node
import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { authorizeSchedulerRun, bearerToken, schedulerStatus } from "../scheduler";
import { FakeAdmin } from "./fake-admin";

const TOKEN = "a".repeat(64);
const NOW = new Date("2026-12-26T13:00:00.000Z");
const hash = createHash("sha256").update(TOKEN).digest("hex");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();
const admin = (last_run_at: string | null = null) =>
  new FakeAdmin({ push_dispatch_state: [{ id: true, token_hash: hash, last_run_at }] });

describe("bearerToken", () => {
  const read = (authorization?: string) =>
    bearerToken(new Headers(authorization ? { authorization } : {}));

  it("reads a full-length bearer token", () => {
    expect(read(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(read(`bearer ${TOKEN}`)).toBe(TOKEN);
  });

  it.each([undefined, "Bearer", "Bearer short", `Basic ${TOKEN}`, `Bearer ${TOKEN} x`])(
    "refuses %s",
    (value) => expect(read(value)).toBeNull(),
  );
});

describe("authorizeSchedulerRun", () => {
  it("accepts the stored token and records the run", async () => {
    const db = admin();
    await expect(authorizeSchedulerRun(db.client, TOKEN, NOW)).resolves.toBe(true);
    expect(db.rows("push_dispatch_state")[0].last_run_at).toBe(NOW.toISOString());
  });

  it("refuses any other token and records nothing", async () => {
    const db = admin();
    await expect(authorizeSchedulerRun(db.client, "b".repeat(64), NOW)).resolves.toBe(false);
    expect(db.rows("push_dispatch_state")[0].last_run_at).toBeNull();
  });

  it("throws when the check itself fails", async () => {
    const db = admin();
    db.broken.add("push_dispatch_state");
    await expect(authorizeSchedulerRun(db.client, TOKEN, NOW)).rejects.toThrow(
      "Could not check the scheduler",
    );
  });
});

describe("schedulerStatus", () => {
  it.each([
    [minutesAgo(1), "running"],
    [minutesAgo(5), "running"],
    [minutesAgo(6), "stopped"],
    [null, "stopped"],
  ])("last run %s is %s", async (lastRunAt, state) => {
    await expect(schedulerStatus(admin(lastRunAt).client, NOW)).resolves.toEqual({
      state,
      lastRunAt,
    });
  });

  it("says when the migration has not been applied", async () => {
    const missing = admin();
    missing.broken.add("push_dispatch_state");
    const expected = { state: "not_set_up", lastRunAt: null };
    await expect(schedulerStatus(missing.client, NOW)).resolves.toEqual(expected);
    await expect(schedulerStatus(new FakeAdmin().client, NOW)).resolves.toEqual(expected);
  });
});
