import {
  searchWords,
  type SearchHit,
  type SearchKind,
} from "@/lib/data/search";

// Where a search result opens. Documents are left out: no screen shows them.
const RECORD_HREF: Partial<Record<SearchKind, (id: string) => string>> = {
  task: (id) => `/productivity?task=${id}`,
  project: (id) => `/projects?project=${id}`,
  contact: (id) => `/crm?contact=${id}`,
  note: (id) => `/knowledge?note=${id}`,
  link: (id) => `/knowledge?link=${id}`,
  goal: (id) => `/goals?goal=${id}`,
  journal_entry: (id) => `/goals?journal=${id}`,
  transaction: (id) => `/finance?transaction=${id}`,
  debt: (id) => `/finance?debt=${id}`,
  habit: (id) => `/wellness?habit=${id}`,
};

/** The kinds of record the search box can open. */
export function canOpen(kind: SearchKind): boolean {
  return kind in RECORD_HREF;
}

export function hitHref(hit: Pick<SearchHit, "kind" | "id">): string | null {
  return RECORD_HREF[hit.kind]?.(encodeURIComponent(hit.id)) ?? null;
}

export function askAssistantHref(question: string): string {
  return `/assistant?q=${encodeURIComponent(question.trim())}`;
}

/** Commands whose name or keywords contain every word typed. All of them when nothing is typed. */
export function matchCommands<T extends { label: string; keywords?: string }>(
  commands: readonly T[],
  text: string,
): T[] {
  const words = searchWords(text.toLowerCase());
  return commands.filter(({ label, keywords = "" }) => {
    const searchable = `${label} ${keywords}`.toLowerCase();
    return words.every((word) => searchable.includes(word));
  });
}
