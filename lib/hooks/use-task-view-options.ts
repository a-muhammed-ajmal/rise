"use client";

import { useEffect, useState } from "react";
import {
  TAB_VIEW_CONFIG,
  VIEW_OPTIONS_STORAGE_KEY,
  defaultViewOptions,
  parseViewOptions,
  serializeViewOptions,
  type TaskGroup,
  type TaskSort,
  type TaskTab,
  type TaskViewMode,
  type TaskViewOptions,
} from "@/lib/tasks/view-options";

function persist(options: TaskViewOptions): void {
  try {
    window.localStorage.setItem(
      VIEW_OPTIONS_STORAGE_KEY,
      serializeViewOptions(options),
    );
  } catch {
    // Storage full or blocked (private mode): the choice still applies for this visit.
  }
}

/**
 * The Tasks page's sort, group and layout, remembered per tab on this device —
 * the same localStorage approach as the theme. The server render has no
 * storage, so it starts from the defaults and the stored choice applies after
 * mount. Choices a tab does not offer are ignored.
 */
export function useTaskViewOptions() {
  const [options, setOptions] = useState<TaskViewOptions>(defaultViewOptions);

  useEffect(() => {
    try {
      setOptions(
        parseViewOptions(window.localStorage.getItem(VIEW_OPTIONS_STORAGE_KEY)),
      );
    } catch {
      // Storage blocked: keep the defaults.
    }
  }, []);

  function apply(next: TaskViewOptions) {
    setOptions(next);
    persist(next);
  }

  function setSort(tab: TaskTab, sort: TaskSort) {
    if (!TAB_VIEW_CONFIG[tab].sorts.includes(sort)) return;
    apply({ ...options, [tab]: { ...options[tab], sort } });
  }

  function setGroup(tab: TaskTab, group: TaskGroup) {
    if (!TAB_VIEW_CONFIG[tab].groups.includes(group)) return;
    apply({ ...options, [tab]: { ...options[tab], group } });
  }

  function setView(tab: TaskTab, view: TaskViewMode) {
    apply({ ...options, [tab]: { ...options[tab], view } });
  }

  /** Back to the tab's default sort and group. The layout is kept: it has its own control. */
  function reset(tab: TaskTab) {
    const { sort, group } = TAB_VIEW_CONFIG[tab].defaults;
    apply({ ...options, [tab]: { ...options[tab], sort, group } });
  }

  return { options, setSort, setGroup, setView, reset };
}
