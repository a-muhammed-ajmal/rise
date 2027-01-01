import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";

const charts = vi.hoisted(() => {
  const shown: Record<string, unknown> = {};
  const record = (props: Record<string, unknown>) => {
    Object.assign(shown, props);
    return null;
  };
  return { shown, record };
});
const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/components/analytics/finance-charts", () => ({ FinanceCharts: charts.record }));
vi.mock("@/components/analytics/wellness-charts", () => ({ WellnessCharts: charts.record }));
vi.mock("@/components/analytics/goals-charts", () => ({ GoalsCharts: charts.record }));
vi.mock("@/components/analytics/tasks-charts", () => ({ TasksCharts: charts.record }));
vi.mock("@/components/analytics/crm-charts", () => ({ CrmCharts: charts.record }));
vi.mock("@/components/analytics/knowledge-charts", () => ({ KnowledgeCharts: charts.record }));

vi.mock("@/components/layout/page-sync", () => ({ PageSync: () => null }));

import AnalyticsPage from "./page";

async function open(tables: Record<string, Row[]>) {
  createClient.mockResolvedValue(new FakeAdmin(tables).client);
  render(await AnalyticsPage());
  return charts.shown;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 1:00 AM on 01/07/2026 in Dubai, still 30/06 on the server's clock.
  vi.setSystemTime(new Date("2026-06-30T21:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("days on the Analytics page", () => {
  it("dates finished tasks, focus time and notes by the day in Dubai", async () => {
    const task = { status: "done", priority: "P1" };
    const shown = await open({
      tasks: [
        { ...task, completed_at: "2026-06-30T20:30:00+00:00" }, // 12:30 AM on 01/07
        { ...task, completed_at: "2026-06-30T19:30:00+00:00" }, // 11:30 PM on 30/06
        { ...task, completed_at: "2026-06-17T20:30:00+00:00" }, // 12:30 AM on 18/06
        { ...task, completed_at: "2026-06-17T19:30:00+00:00" }, // the day before the chart
        { status: "todo", priority: "P2", completed_at: null },
      ],
      focus_sessions: [
        { duration_minutes: 25, started_at: "2026-06-30T20:15:00+00:00" },
        { duration_minutes: 50, started_at: "2026-06-30T10:00:00+00:00" },
      ],
      notes: [{ created_at: "2026-06-30T20:45:00+00:00", linked_to_type: null, tags: [] }],
    });
    expect(shown.completedPerDay).toHaveLength(14);
    expect(shown.completedPerDay).toMatchObject({
      0: { date: "18/06", count: 1 },
      12: { date: "30/06", count: 1 },
      13: { date: "01/07", count: 1 },
    });
    expect(shown.focusMinutes).toMatchObject({
      12: { date: "30/06", minutes: 50 },
      13: { date: "01/07", minutes: 25 },
    });
    expect(shown.notesPerDay).toMatchObject({ 13: { date: "01/07", count: 1 } });
  });

  it("has already moved on to the new day and month", async () => {
    const spent = { type: "expense", category: "Food", date: "2026-07-01", amount: 40 };
    const shown = await open({
      transactions: [spent, { ...spent, date: "2026-06-30", amount: 70 }],
      budgets: [
        { category: "Food", amount: 500, period: "monthly", period_start: "2026-06-01", created_at: "2026-06-01T00:00:00Z" },
      ],
      habits: [{ id: "h1", name: "Read", icon: "x", target_days: [3], active: true }],
      // 01/07/2026 is a Wednesday, one of five in the 30 days up to it.
      habit_logs: [{ habit_id: "h1", logged_date: "2026-07-01", completed: true }],
    });
    expect(shown.dailyFlow).toMatchObject({
      28: { date: "30/06", expense: 70 },
      29: { date: "01/07", expense: 40 },
    });
    expect(shown.monthlyFlow).toMatchObject({
      4: { month: "Jun 26", expense: 70 },
      5: { month: "Jul 26", expense: 40 },
    });
    expect(shown.budgetActual).toEqual([{ category: "Food", budget: 500, actual: 40 }]);
    expect(shown.habitRates).toEqual([{ name: "Read", icon: "x", rate: 20 }]);
  });
});

describe("reading the data", () => {
  it("counts every row, not only the first page", async () => {
    const tasks = Array.from({ length: 1201 }, (_, i) => ({
      id: String(i).padStart(4, "0"),
      status: "todo",
      priority: "P1",
      completed_at: null,
    }));
    const shown = await open({ tasks });
    expect(shown.byPriority).toMatchObject({ 0: { count: 1201 } });
  });

  it("shows the error page when a read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = new FakeAdmin({});
    admin.broken.add("habit_logs");
    createClient.mockResolvedValue(admin.client);
    await expect(AnalyticsPage()).rejects.toThrow("Could not load analytics");
  });
});
