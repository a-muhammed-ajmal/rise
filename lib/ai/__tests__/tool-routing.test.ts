import { describe, it, expect } from "vitest";
import { ALL_TOOLS } from "@/lib/ai/tools";
import { MCP_TOOLS, getMcpTools } from "@/lib/ai/mcp";
import { LOAD_MORE_TOOLS, TOOL_AREAS, addAreas, routeAreas, toolsForAreas } from "../tool-routing";

const user = (content: string) => ({ role: "user", content });
const reply = (...tools: string[]) => ({
  role: "assistant",
  content: "Here you go.",
  toolResults: tools.map((tool) => ({ tool })),
});
const namesFor = (...messages: Parameters<typeof routeAreas>[0]) =>
  toolsForAreas(routeAreas(messages)).map((tool) => tool.name);

describe("routeAreas", () => {
  it.each([
    ["I spent 45 AED on lunch", "log_expense"],
    ["add a task to renew my visa tomorrow", "create_task"],
    ["did I do my gym habit?", "log_habit"],
    ["how far along is my revenue goal", "list_goals"],
    ["add Sara as a new client", "add_contact"],
    ["save this link https://example.com", "create_link"],
    ["write in my journal that I felt calm", "create_journal_entry"],
    ["create a project for the website", "create_project"],
    ["delete my dentist contact", "delete_contact"],
    ["rename the Food category", "update_category"],
    ["turn on whatsapp reminders for my tasks", "set_whatsapp_reminders"],
  ])("loads the right tool for %j", (text, tool) => {
    expect(namesFor(user(text))).toContain(tool);
  });

  it("loads every tool when the message names no area", () => {
    expect(routeAreas([user("hello there")])).toBeNull();
    expect(toolsForAreas(null)).toBe(ALL_TOOLS);
  });

  it("loads every tool for a language the word lists do not cover", () => {
    expect(routeAreas([user("എനിക്ക് സഹായിക്കൂ")])).toBeNull();
  });

  it("loads every tool when a delete does not say what to delete", () => {
    expect(routeAreas([user("delete it")])).toBeNull();
  });

  it("uses the tools of the previous reply for a follow-up", () => {
    const names = namesFor(user("show my notes"), reply("list_notes"), user("delete the second one"));
    expect(names).toContain("delete_note");
    expect(names).not.toContain("delete_debt");
  });

  it("does not let an older topic decide for a new message that names none", () => {
    expect(
      routeAreas([user("I spent 20 AED"), { role: "assistant", content: "Ok" }, user("hmm, really?")]),
    ).toBeNull();
  });

  it("keeps the last few topics together", () => {
    const areas = routeAreas([user("show my budget"), user("and my goals")]);
    expect(areas).toEqual(expect.arrayContaining(["finance", "goals"]));
  });

  it("ignores a tool name it does not know", () => {
    expect(routeAreas([reply("no_such_tool"), user("hello")])).toBeNull();
  });
});

describe("toolsForAreas", () => {
  it("covers every tool between the core and the areas", () => {
    const names = new Set(toolsForAreas(TOOL_AREAS).map((tool) => tool.name));
    expect(ALL_TOOLS.filter((tool) => !names.has(tool.name))).toEqual([]);
  });

  it("always carries the briefing, search, memory and the way to load more", () => {
    const names = toolsForAreas(["finance"]).map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "get_daily_briefing",
        "search_data",
        "recall_memories",
        "restore_record",
        LOAD_MORE_TOOLS,
      ]),
    );
  });

  it("sends well under half of the schema text for a one-topic message", () => {
    const size = (tools: unknown) => JSON.stringify(tools).length;
    const all = size(ALL_TOOLS);
    for (const text of ["I spent 45 AED on lunch", "show my habits", "add a note about pricing"]) {
      expect(size(toolsForAreas(routeAreas([user(text)])))).toBeLessThan(all * 0.5);
    }
  });

  it("keeps load_more_tools off the tool list and the MCP endpoint", () => {
    expect(ALL_TOOLS.map((tool) => tool.name)).not.toContain(LOAD_MORE_TOOLS);
    expect([...MCP_TOOLS, ...getMcpTools(true)].map((tool) => tool.name)).not.toContain(LOAD_MORE_TOOLS);
  });
});

describe("addAreas", () => {
  it("adds the requested areas", () => {
    expect(addAreas(["finance"], ["goals", "finance"])).toEqual(["finance", "goals"]);
  });

  it("loads everything when nothing new or nothing valid is asked for", () => {
    expect(addAreas(["finance"], ["finance"])).toBeNull();
    expect(addAreas(["finance"], ["nonsense"])).toBeNull();
    expect(addAreas(["finance"], undefined)).toBeNull();
    expect(addAreas(null, ["goals"])).toBeNull();
  });
});
