"use client";

import {
  Calendar,
  LayoutGrid,
  List,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { ReactNode } from "react";

import { SelectToggle } from "@/components/productivity/select-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TaskSelection } from "@/lib/hooks/use-task-selection";
import type { useTaskViewOptions } from "@/lib/hooks/use-task-view-options";
import {
  GROUP_LABELS,
  SORT_LABELS,
  TAB_VIEW_CONFIG,
  activeViewOptionCount,
  isTaskGroup,
  isTaskSort,
  type TaskTab,
  type TaskViewMode,
} from "@/lib/tasks/view-options";
import { cn } from "@/lib/utils";

const VIEW_MODE_BUTTONS: Array<{
  mode: TaskViewMode;
  icon: ReactNode;
  label: string;
}> = [
  {
    mode: "list",
    icon: <List className="w-4 h-4" aria-hidden="true" />,
    label: "List view",
  },
  {
    mode: "grid",
    icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" />,
    label: "Grid view",
  },
  {
    mode: "calendar",
    icon: <Calendar className="w-4 h-4" aria-hidden="true" />,
    label: "Calendar view",
  },
];

// A removable chip for one active sort or group choice. The pseudo-element
// stretches the tap area to 44px tall without making the chip look bigger.
function OptionChip({
  label,
  clearLabel,
  onClear,
}: {
  label: string;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="relative inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs font-semibold
                 bg-[var(--mod-tasks-tint)] text-[var(--mod-tasks)]
                 border border-[var(--mod-tasks)]/20 hover:opacity-80 transition-opacity
                 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
      aria-label={clearLabel}
    >
      {label}
      <X className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

/** Layout, sort and group for one tab of the Tasks page, and the way into selecting. */
export function TaskViewBar({
  tab,
  viewOptions: { options, setSort, setGroup, setView, reset },
  selection,
}: {
  tab: TaskTab;
  viewOptions: ReturnType<typeof useTaskViewOptions>;
  selection: TaskSelection;
}) {
  const tabConfig = TAB_VIEW_CONFIG[tab];
  const { sort: sortBy, group: groupBy, view } = options[tab];
  // The calendar lays tasks out by day, so grouping has nothing to act on there.
  const groupingApplies = view !== "calendar";
  const activeOptionCount = activeViewOptionCount(tab, options[tab], {
    grouping: groupingApplies,
  });
  const sortIsDefault = sortBy === tabConfig.defaults.sort;
  const groupIsDefault = !groupingApplies || groupBy === tabConfig.defaults.group;

  return (
    <>
      <div className="flex items-center gap-2 slide-up stagger-2">
        {/* View mode — 3 icon buttons, 44px each */}
        <div
          role="group"
          aria-label="Layout"
          className="flex items-center rounded-lg border border-border overflow-hidden shrink-0"
        >
          {VIEW_MODE_BUTTONS.map(({ mode, icon, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(tab, mode)}
              className={cn(
                "inline-flex items-center justify-center size-11 transition-colors",
                view === mode
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent text-muted-foreground",
              )}
              aria-label={label}
              aria-pressed={view === mode}
            >
              {icon}
            </button>
          ))}
        </div>

        {/* Sort + Group — the count says how many choices differ from this tab's default */}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "inline-flex items-center gap-1.5 h-11 px-3 text-xs rounded-md border transition-colors font-medium",
              activeOptionCount > 0
                ? "border-[var(--brand)]/50 bg-[var(--brand-tint)] text-[var(--brand-text)]"
                : "border-border bg-background hover:bg-accent text-foreground",
            )}
            aria-label={
              activeOptionCount > 0
                ? `Sort and group, ${activeOptionCount} changed from default`
                : "Sort and group"
            }
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Sort</span>
            {activeOptionCount > 0 && (
              <span
                className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[11px] font-semibold tabular-nums bg-brand-action text-white"
                aria-hidden="true"
              >
                {activeOptionCount}
              </span>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs">
                Sort by
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={sortBy}
                onValueChange={(value) => {
                  if (isTaskSort(value)) setSort(tab, value);
                }}
              >
                {tabConfig.sorts.map((value) => (
                  <DropdownMenuRadioItem
                    key={value}
                    value={value}
                    className="min-h-11 text-sm md:min-h-9"
                  >
                    {SORT_LABELS[value]}
                    {value === tabConfig.defaults.sort && (
                      <span className="text-xs text-muted-foreground">
                        (default)
                      </span>
                    )}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            {groupingApplies && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs">
                    Group by
                  </DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={groupBy}
                    onValueChange={(value) => {
                      if (isTaskGroup(value)) setGroup(tab, value);
                    }}
                  >
                    {tabConfig.groups.map((value) => (
                      <DropdownMenuRadioItem
                        key={value}
                        value={value}
                        className="min-h-11 text-sm md:min-h-9"
                      >
                        {GROUP_LABELS[value]}
                        {value === tabConfig.defaults.group && (
                          <span className="text-xs text-muted-foreground">
                            (default)
                          </span>
                        )}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </>
            )}
            {activeOptionCount > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => reset(tab)}
                  className="min-h-11 gap-2 text-sm md:min-h-9"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset to default
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Select toggle — pushed to the right */}
        <SelectToggle selection={selection} className="ml-auto" />
      </div>

      {activeOptionCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 slide-up">
          {!sortIsDefault && (
            <OptionChip
              label={`Sort: ${SORT_LABELS[sortBy]}`}
              clearLabel={`Clear sort: ${SORT_LABELS[sortBy]}, back to ${SORT_LABELS[tabConfig.defaults.sort]}`}
              onClear={() => setSort(tab, tabConfig.defaults.sort)}
            />
          )}
          {!groupIsDefault && (
            <OptionChip
              label={`Group: ${GROUP_LABELS[groupBy]}`}
              clearLabel={`Clear group: ${GROUP_LABELS[groupBy]}`}
              onClear={() => setGroup(tab, tabConfig.defaults.group)}
            />
          )}
          {activeOptionCount > 1 && (
            <button
              type="button"
              onClick={() => reset(tab)}
              className="relative h-8 px-2 text-xs font-medium text-[var(--brand-text)] hover:underline before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
            >
              Reset
            </button>
          )}
        </div>
      )}
    </>
  );
}
