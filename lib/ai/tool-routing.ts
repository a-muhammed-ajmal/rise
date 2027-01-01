// Which tools a chat turn gets.
//
// Every tool schema sent to Gemini is paid for in tokens and time on every
// request. Most turns are about one or two areas, so only those are sent, plus a
// small core. Nothing is ever out of reach: a message that matches no area gets
// everything, and `load_more_tools` adds an area in the middle of a turn.
//
// This decides what the model can see, never what it may do. Approval is
// enforced by tool name in the chat route, whatever was loaded here.
import { Type, type FunctionDeclaration } from "@google/genai";
import { ALL_TOOLS } from "@/lib/ai/tools";
import { crmHandlers } from "@/lib/ai/tool-handlers/crm";
import { financeHandlers } from "@/lib/ai/tool-handlers/finance";
import { goalHandlers } from "@/lib/ai/tool-handlers/goals";
import { insightHandlers } from "@/lib/ai/tool-handlers/insights";
import { knowledgeHandlers } from "@/lib/ai/tool-handlers/knowledge";
import { personalMemoryHandlers } from "@/lib/ai/tool-handlers/personal-memory";
import { projectHandlers } from "@/lib/ai/tool-handlers/projects";
import { recycleBinHandlers } from "@/lib/ai/tool-handlers/recycle-bin";
import { reflectionHandlers } from "@/lib/ai/tool-handlers/reflection";
import { taskHandlers } from "@/lib/ai/tool-handlers/tasks";
import { wellnessHandlers } from "@/lib/ai/tool-handlers/wellness";
import { whatsappHandlers } from "@/lib/ai/tool-handlers/whatsapp";

export const TOOL_AREAS = [
  "tasks",
  "projects",
  "goals",
  "wellness",
  "finance",
  "contacts",
  "knowledge",
  "journal",
  "recycle_bin",
  "whatsapp",
] as const;

export type ToolArea = (typeof TOOL_AREAS)[number];

/** Taken from the handler modules, so a new tool lands in its area by itself. */
const AREA_TOOLS: Record<ToolArea, readonly string[]> = {
  tasks: Object.keys(taskHandlers),
  projects: Object.keys(projectHandlers),
  goals: Object.keys(goalHandlers),
  wellness: Object.keys(wellnessHandlers),
  finance: Object.keys(financeHandlers),
  contacts: Object.keys(crmHandlers),
  knowledge: Object.keys(knowledgeHandlers),
  journal: Object.keys(reflectionHandlers),
  recycle_bin: Object.keys(recycleBinHandlers),
  whatsapp: Object.keys(whatsappHandlers),
};

/** In every turn: the briefing, search, memory, and finding or undoing a delete. */
const CORE_TOOLS: readonly string[] = [
  ...Object.keys(insightHandlers),
  ...Object.keys(personalMemoryHandlers),
  "list_deleted",
  "restore_record",
];

// Word starts, so "budget" also matches "budgets". Words that fit two areas load
// both: one area too many costs a little, a missing one costs a wrong answer.
const AREA_WORDS: Record<ToolArea, RegExp> = {
  tasks:
    /\b(tasks?|to-?dos?|remind|due|overdue|deadline|priorit|p[1-4]\b|schedul|resched|subtask|errand|today|tonight|tomorrow|morning|focus|complet|finish|done|plan|agenda|call|buy|send|pay)/i,
  projects: /\b(projects?)/i,
  goals: /\b(goals?|milestones?|targets?|objectives?|okrs?|progress|achiev|vision)/i,
  wellness:
    /\b(habits?|streaks?|routine|gym|work ?out|exercis|walk|run\b|running|water|sleep|slept|pray|prayer|salah|quran|meditat|read\b|reading|pomodoro|focus sessions?|deep work|timer|wellness|health)/i,
  finance:
    /\b(spen[dt]|expens|income|earn|salary|paid|pay|aed|dhs?\b|dirhams?|money|wallets?|cash|cards?\b|bank|transfer|budgets?|debts?|owes?\b|owed|lend|lent|borrow|loan|invoice|bills?\b|rent\b|price|cost|categor|net worth|balance|sav(e|ed|ing)s?\b|transactions?|financ|adcb|enbd|mashreq)/i,
  contacts:
    /\b(contacts?|clients?|leads?\b|prospects?|customers?|network|call|called|met\b|meet|meeting|follow.?ups?|touch base|e-?mail|phone|birthday|interactions?|relationship|crm|person|people|friend|company)/i,
  knowledge:
    /\b(notes?|documents?|docs?\b|links?|urls?|https?|websites?|bookmark|articles?|ideas?|write down|knowledge|save (this|that|it))/i,
  journal: /\b(journal|diary|mood|feel|feeling|felt|grateful|gratitude|reviews?|reflect|energy)/i,
  recycle_bin:
    /\b(delet|remov|trash|recycle|restor|undo|recover|permanent|purge|bring back|get rid|clear)/i,
  whatsapp: /\b(whats ?app|reminders?)/i,
};

/** Deleting needs to know what is deleted, so this area alone is not an answer. */
const SUPPORTING_AREAS: ReadonlySet<ToolArea> = new Set(["recycle_bin", "whatsapp"]);

const RECENT_USER_MESSAGES = 3;
const RECENT_TOOL_TURNS = 5;

type RoutableMessage = {
  role: string;
  content: string;
  toolResults?: readonly { tool: string }[];
};

function areaOfTool(name: string): ToolArea | undefined {
  return TOOL_AREAS.find((area) => AREA_TOOLS[area].includes(name));
}

/**
 * The areas this conversation is about right now, from the latest user messages
 * and the tools recent replies used ("delete the second one" names nothing by
 * itself). Returns null when nothing matches, which means: load everything.
 */
export function routeAreas(messages: readonly RoutableMessage[]): ToolArea[] | null {
  const areas = new Set<ToolArea>();

  const recentText = messages
    .filter((message) => message.role === "user")
    .slice(-RECENT_USER_MESSAGES)
    .map((message) => message.content)
    .join("\n");
  for (const area of TOOL_AREAS) {
    if (AREA_WORDS[area].test(recentText)) areas.add(area);
  }

  // The newest message has to name its subject, here or through what was just
  // shown. Otherwise an unrelated earlier message would decide for it.
  const latest = messages.findLast((message) => message.role === "user")?.content ?? "";
  const latestNamesArea = TOOL_AREAS.some(
    (area) => !SUPPORTING_AREAS.has(area) && AREA_WORDS[area].test(latest),
  );

  let usedTools = false;
  const replies = messages.filter((message) => message.role !== "user").slice(-RECENT_TOOL_TURNS);
  for (const { tool } of replies.flatMap((reply) => reply.toolResults ?? [])) {
    const area = areaOfTool(tool);
    if (!area) continue;
    areas.add(area);
    usedTools ||= !SUPPORTING_AREAS.has(area);
  }

  return latestNamesArea || usedTools ? TOOL_AREAS.filter((area) => areas.has(area)) : null;
}

export const LOAD_MORE_TOOLS = "load_more_tools";

/**
 * Handled by the chat route itself. It is not in ALL_TOOLS, so it has no handler
 * and never appears on the MCP endpoint.
 */
const LOAD_MORE_DECLARATION: FunctionDeclaration = {
  name: LOAD_MORE_TOOLS,
  description:
    "Load the tools of another area when the request needs one you do not have. They are ready in your next step.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      areas: {
        type: Type.ARRAY,
        items: { type: Type.STRING, enum: [...TOOL_AREAS] },
        description: "The areas to load",
      },
    },
    required: ["areas"],
  },
};

/** The declarations for one Gemini request. `null` areas means every tool. */
export function toolsForAreas(areas: readonly ToolArea[] | null): FunctionDeclaration[] {
  if (areas === null) return ALL_TOOLS;
  const names = new Set([...CORE_TOOLS, ...areas.flatMap((area) => AREA_TOOLS[area])]);
  const picked = ALL_TOOLS.filter((tool) => tool.name !== undefined && names.has(tool.name));
  return [...picked, LOAD_MORE_DECLARATION];
}

/** Adds what the model asked for. An unusable request loads everything. */
export function addAreas(
  current: readonly ToolArea[] | null,
  requested: unknown,
): ToolArea[] | null {
  if (current === null || !Array.isArray(requested)) return null;
  const added = TOOL_AREAS.filter((area) => requested.includes(area) && !current.includes(area));
  return added.length > 0 ? [...current, ...added] : null;
}
