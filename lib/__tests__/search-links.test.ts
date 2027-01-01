import { describe, expect, it } from "vitest";
import { askAssistantHref, canOpen, hitHref, matchCommands } from "../search-links";

describe("search links", () => {
  it.each([
    ["task", "/productivity?task=1"],
    ["project", "/projects?project=1"],
    ["contact", "/crm?contact=1"],
    ["note", "/knowledge?note=1"],
    ["link", "/knowledge?link=1"],
    ["goal", "/goals?goal=1"],
    ["journal_entry", "/goals?journal=1"],
    ["transaction", "/finance?transaction=1"],
    ["debt", "/finance?debt=1"],
    ["habit", "/wellness?habit=1"],
  ] as const)("opens a %s at %s", (kind, href) => {
    expect(canOpen(kind)).toBe(true);
    expect(hitHref({ kind, id: "1" })).toBe(href);
  });

  it("has nowhere to open a document", () => {
    expect(canOpen("document")).toBe(false);
    expect(hitHref({ kind: "document", id: "1" })).toBeNull();
  });

  it("escapes a question for the assistant", () => {
    expect(askAssistantHref(" rent & food? ")).toBe("/assistant?q=rent%20%26%20food%3F");
  });

  it("matches commands on every word, in any order", () => {
    const commands = [{ label: "Add expense", keywords: "money spend" }, { label: "Add task" }];
    expect(matchCommands(commands, "SPEND add")).toEqual([commands[0]]);
    expect(matchCommands(commands, "")).toEqual(commands);
  });
});
