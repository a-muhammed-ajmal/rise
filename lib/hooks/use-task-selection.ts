"use client";

import { useState } from "react";

export type TaskSelection = ReturnType<typeof useTaskSelection>;

/** Selection mode for a task list: which tasks are ticked for a bulk action. */
export function useTaskSelection() {
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  function clear() {
    setSelectedIds(new Set());
  }

  return {
    selecting,
    selectedIds,
    toggle(id: string) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      });
    },
    selectAll(ids: readonly string[]) {
      setSelectedIds(new Set(ids));
    },
    clear,
    start() {
      setSelecting(true);
    },
    exit() {
      setSelecting(false);
      clear();
    },
  };
}
