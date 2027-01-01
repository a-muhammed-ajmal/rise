"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ElementType,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Bookmark,
  CheckSquare,
  FolderPlus,
  HandCoins,
  HeartPulse,
  Loader2,
  NotebookPen,
  Search,
  StickyNote,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
} from "lucide-react";

import { RiseLogo } from "@/components/brand/rise-logo";
import { navItems } from "@/components/layout/nav-items";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { IconTile, type Tone } from "@/components/ui/icon-tile";
import { DELETABLE } from "@/lib/ai/deletable";
import {
  MIN_SEARCH_LENGTH,
  SEARCH_KINDS,
  searchEverything,
  type SearchHit,
} from "@/lib/data/search";
import { RECORD_ICON } from "@/lib/records/icon";
import {
  askAssistantHref,
  canOpen,
  hitHref,
  matchCommands,
} from "@/lib/search-links";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import { cn } from "@/lib/utils";

type Command = {
  label: string;
  /** Other words that find it. */
  keywords?: string;
  detail?: string | null;
  href: string;
  icon: ElementType;
  tone: Tone;
};

const ADD_COMMANDS: readonly Command[] = [
  {
    label: "Add task",
    keywords: "new create todo",
    href: "/productivity?add=task",
    icon: CheckSquare,
    tone: "tasks",
  },
  {
    label: "Add expense",
    keywords: "new spend money",
    href: "/finance?add=expense",
    icon: TrendingDown,
    tone: "finance",
  },
  {
    label: "Add income",
    keywords: "new earn money",
    href: "/finance?add=income",
    icon: TrendingUp,
    tone: "finance",
  },
  {
    label: "Add transfer",
    keywords: "new move money",
    href: "/finance?add=transfer",
    icon: ArrowLeftRight,
    tone: "finance",
  },
  {
    label: "Add debt",
    keywords: "new lend borrow repay",
    href: "/finance?add=debt",
    icon: HandCoins,
    tone: "finance",
  },
  {
    label: "Add contact",
    keywords: "new lead client person",
    href: "/crm?add=contact",
    icon: UserPlus,
    tone: "crm",
  },
  {
    label: "Add note",
    keywords: "new write",
    href: "/knowledge?add=note",
    icon: StickyNote,
    tone: "knowledge",
  },
  {
    label: "Add bookmark",
    keywords: "new link website",
    href: "/knowledge?add=link",
    icon: Bookmark,
    tone: "knowledge",
  },
  {
    label: "Add habit",
    keywords: "new",
    href: "/wellness?add=habit",
    icon: HeartPulse,
    tone: "wellness",
  },
  {
    label: "Add goal",
    keywords: "new target",
    href: "/goals?add=goal",
    icon: Target,
    tone: "goals",
  },
  {
    label: "Add project",
    keywords: "new",
    href: "/projects?add=project",
    icon: FolderPlus,
    tone: "tasks",
  },
  {
    label: "Write in journal",
    keywords: "add new diary mood",
    href: "/goals?add=journal",
    icon: NotebookPen,
    tone: "goals",
  },
];

const PAGE_COMMANDS: readonly Command[] = [
  ...navItems.map(({ label, href, icon, tone }) => ({
    label,
    href,
    icon,
    tone,
    keywords: "go to open page",
  })),
  {
    label: "Recycle bin",
    keywords: "go to open page deleted trash restore undo",
    href: "/settings/recycle-bin",
    icon: Trash2,
    tone: "neutral",
  },
];

const OPENABLE_KINDS = SEARCH_KINDS.filter(canOpen);
const TYPING_PAUSE_MS = 200;

function askCommand(question: string): Command {
  return {
    label: `Ask the assistant: “${question}”`,
    href: askAssistantHref(question),
    icon: RiseLogo,
    tone: "brand",
  };
}

type Results = { text: string; hits: SearchHit[]; failed: boolean };
const NO_RESULTS: Results = { text: "", hits: [], failed: false };

/** Search everything, jump to a page or start adding something (Ctrl/Cmd + K). */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // Near the top, so a phone's keyboard never covers the results.
        className="top-[calc(env(safe-area-inset-top)+0.75rem)] flex max-h-[min(36rem,calc(100dvh-1.5rem))] translate-y-0 flex-col gap-0 overflow-hidden p-0 md:top-[12vh] md:max-w-xl"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Find anything in RISE, open a page or add something new.
        </DialogDescription>
        <PaletteBody onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [results, setResults] = useState<Results>(NO_RESULTS);
  const [activeIndex, setActiveIndex] = useState(0);

  const wanted = text.trim();
  const longEnough = wanted.length >= MIN_SEARCH_LENGTH;
  const searching = longEnough && results.text !== wanted;

  useEffect(() => {
    if (wanted.length < MIN_SEARCH_LENGTH) return;
    let current = true;
    const timer = setTimeout(async () => {
      let next: Results = { text: wanted, hits: [], failed: true };
      try {
        const userId = await currentUserId();
        if (userId) {
          const hits = await searchEverything(createClient(), {
            text: wanted,
            userId,
            kinds: OPENABLE_KINDS,
          });
          next = { text: wanted, hits, failed: false };
        }
      } catch (error) {
        console.error("[search] failed:", error);
      }
      if (current) setResults(next);
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  const groups = useMemo((): { title: string; commands: Command[] }[] => {
    const found = longEnough
      ? results.hits.flatMap((hit): Command[] => {
          const href = hitHref(hit);
          if (!href) return [];
          const kind = DELETABLE[hit.kind].label;
          return [
            {
              label: hit.title,
              detail: hit.detail ? `${kind} · ${hit.detail}` : kind,
              href,
              ...RECORD_ICON[hit.kind],
            },
          ];
        })
      : [];
    return [
      { title: "Results", commands: found },
      { title: "Add", commands: matchCommands(ADD_COMMANDS, wanted) },
      { title: "Go to", commands: matchCommands(PAGE_COMMANDS, wanted) },
      {
        title: "Assistant",
        commands: wanted ? [askCommand(wanted)] : [],
      },
    ].filter(({ commands }) => commands.length > 0);
  }, [longEnough, results.hits, wanted]);

  const commands = groups.flatMap((group) => group.commands);
  const active = Math.min(activeIndex, commands.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function run(command: Command | undefined) {
    if (!command) return;
    onClose();
    router.push(command.href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter that only confirms a word of an input method is not a choice.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((active + step + commands.length) % commands.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(commands[active]);
    }
  }

  let index = -1;
  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4">
        {searching ? (
          <Loader2
            className="size-4 shrink-0 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
        ) : (
          <Search
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        )}
        <input
          type="text"
          role="combobox"
          aria-label="Search everything"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            commands.length > 0 ? optionId(active) : undefined
          }
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={100}
          autoFocus
          placeholder="Search or add anything"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground md:block">
          Esc
        </kbd>
      </div>

      <p
        role="status"
        className={cn(
          "px-4 pt-3 text-sm text-muted-foreground",
          !longEnough && "sr-only",
        )}
      >
        {!longEnough
          ? ""
          : searching
            ? "Searching…"
            : results.failed
              ? "Could not search. Check your connection and try again."
              : results.hits.length === 0
                ? "No records match that."
                : `${results.hits.length} found`}
      </p>

      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Search results and actions"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
      >
        {groups.map((group) => (
          <div key={group.title} role="group" aria-label={group.title}>
            <p
              className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
              aria-hidden="true"
            >
              {group.title}
            </p>
            {group.commands.map((command) => {
              index += 1;
              const position = index;
              return (
                <div
                  key={command.href}
                  id={optionId(position)}
                  role="option"
                  aria-selected={position === active}
                  onPointerMove={() => setActiveIndex(position)}
                  // Keeps the cursor in the box, so typing can go on.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => run(command)}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 aria-selected:bg-accent aria-selected:text-accent-foreground"
                >
                  <IconTile
                    icon={command.icon}
                    tone={command.tone}
                    variant="soft"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {command.label}
                    </span>
                    {command.detail && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {command.detail}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
