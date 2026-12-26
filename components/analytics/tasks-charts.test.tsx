import { cloneElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

// jsdom gives the container no size, so hand the chart one.
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
    cloneElement(children, { width: 600, height: 260 }),
}));

import { TasksCharts } from "./tasks-charts";

afterEach(cleanup);

describe("TasksCharts", () => {
  const days = ["28/06", "29/06", "30/06", "01/07", "02/07", "03/07", "04/07"];
  const show = () =>
    render(
      <TasksCharts
        byStatus={[{ status: "todo", count: 2 }, { status: "in_progress", count: 1 }, { status: "blocked", count: 1 }, { status: "done", count: 3 }]}
        byPriority={[{ priority: "P1", count: 2 }, { priority: "P4", count: 5 }]}
        completedPerDay={days.map((date, i) => ({ date, count: i }))}
      />,
    ).container;

  it("shows the days as DD/MM, in the order given", () => {
    const text = show().textContent ?? "";
    const shown = days.filter((day) => text.includes(day));
    expect(shown).toContain("28/06");
    expect(shown).toContain("02/07");
    expect(text.indexOf("28/06")).toBeLessThan(text.indexOf("02/07"));
    expect(text).not.toMatch(/Jan|Feb/);
  });

  it("uses theme colours a browser can read", () => {
    const html = show().innerHTML;
    // The theme's tokens are hex values, so hsl(var(--x)) draws nothing.
    expect(html).not.toContain("hsl(");
    expect(html).toContain('stroke="var(--mod-tasks)"');
    for (const colour of ["--chart-1", "--chart-2", "--chart-3", "--destructive"]) {
      expect(html).toContain(`fill="var(${colour})"`);
    }
  });
});
