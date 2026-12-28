import { describe, it, expect } from "vitest";
import { changeDueDate, moveToProject, remindBeforeDue } from "../bulk-edit";

const NOW = new Date("2026-06-23T12:00:00Z"); // 4:00 PM in Dubai

describe("changeDueDate", () => {
  it("saves tasks without a reminder in one change and leaves their time alone", () => {
    const tasks = [
      { id: "a", due_date: "2026-06-20", reminder: null },
      { id: "b", due_date: null, reminder: null },
    ];
    expect(changeDueDate(tasks, "2026-06-24")).toEqual([
      { ids: ["a", "b"], patch: { due_date: "2026-06-24" } },
    ]);
  });

  it("moves a reminder by as many days as its task, at the same time of day", () => {
    const tasks = [
      {
        id: "a",
        due_date: "2026-06-20",
        reminder: "2026-06-19T05:00:00+00:00",
      },
    ];
    expect(changeDueDate(tasks, "2026-06-24")).toEqual([
      {
        ids: ["a"],
        patch: { due_date: "2026-06-24", reminder: "2026-06-23T05:00:00.000Z" },
      },
    ]);
  });

  it("keeps a reminder that had no due date to move with", () => {
    const tasks = [
      { id: "a", due_date: null, reminder: "2026-06-19T05:00:00+00:00" },
    ];
    expect(changeDueDate(tasks, "2026-06-24")).toEqual([
      { ids: ["a"], patch: { due_date: "2026-06-24" } },
    ]);
  });

  it("removes the time together with the date", () => {
    const tasks = [
      { id: "a", due_date: "2026-06-20", reminder: "2026-06-19T05:00:00Z" },
      { id: "b", due_date: null, reminder: null },
    ];
    expect(changeDueDate(tasks, null)).toEqual([
      { ids: ["a", "b"], patch: { due_date: null, due_time: null } },
    ]);
  });
});

describe("remindBeforeDue", () => {
  it("counts back from each task's own due time in Dubai, 9:00 AM without one", () => {
    const tasks = [
      { id: "timed", due_date: "2026-06-24", due_time: "17:00:00" },
      { id: "untimed", due_date: "2026-06-24", due_time: null },
      { id: "untimed-2", due_date: "2026-06-24", due_time: null },
    ];
    expect(remindBeforeDue(tasks, 60, NOW)).toEqual({
      changes: [
        { ids: ["timed"], patch: { reminder: "2026-06-24T12:00:00.000Z" } },
        {
          ids: ["untimed", "untimed-2"],
          patch: { reminder: "2026-06-24T04:00:00.000Z" },
        },
      ],
      skipped: 0,
    });
  });

  it("skips tasks without a date and moments that have passed", () => {
    const tasks = [
      { id: "none", due_date: null, due_time: null },
      { id: "overdue", due_date: "2026-06-20", due_time: "17:00:00" },
      // Due in 30 minutes: an hour before is already gone.
      { id: "soon", due_date: "2026-06-23", due_time: "16:30:00" },
      { id: "bad", due_date: "2026-06-24", due_time: "xx:yy" },
      { id: "ok", due_date: "2026-06-23", due_time: "18:00:00" },
    ];
    expect(remindBeforeDue(tasks, 60, NOW)).toEqual({
      changes: [{ ids: ["ok"], patch: { reminder: "2026-06-23T13:00:00.000Z" } }],
      skipped: 4,
    });
  });
});

describe("moveToProject", () => {
  it("takes on the project's area", () => {
    expect(
      moveToProject(["a", "b"], { id: "p1", category: "professional" }),
    ).toEqual([{ ids: ["a", "b"], patch: { project_id: "p1", area: "professional" } }]);
  });

  it("leaves the area alone when the project is removed", () => {
    expect(moveToProject(["a"], null)).toEqual([
      { ids: ["a"], patch: { project_id: null } },
    ]);
  });
});
