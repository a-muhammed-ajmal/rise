"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";

// Loaded the first time it is needed: it is on every page, but rarely opened.
const loadPalette = () =>
  import("./command-palette").then((module) => module.CommandPalette);
const CommandPalette = dynamic(loadPalette, { ssr: false });

const never = () => () => {};
const isApple = () => /mac|iphone|ipad/i.test(navigator.userAgent);

/** The top bar's search button. Ctrl/Cmd + K opens it from anywhere. */
export function SearchLauncher() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const shortcut = useSyncExternalStore(never, isApple, () => false)
    ? "⌘K"
    : "Ctrl K";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
        return;
      if (event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (open) {
        setOpen(false);
        return;
      }
      // Leaving for another page would throw away what is typed in an open form.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
        return;
      setMounted(true);
      setOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onPointerEnter={() => void loadPalette()}
        onFocus={() => void loadPalette()}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        className="hit-area inline-flex size-9 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm text-muted-foreground transition-[color,background-color,border-color,transform] hover:border-[var(--border-brand)] hover:bg-accent hover:text-accent-foreground active:scale-95 md:w-56 md:justify-start md:px-3"
      >
        <Search className="size-[18px] shrink-0 md:size-4" aria-hidden="true" />
        <span className="hidden flex-1 text-left md:block" aria-hidden="true">
          Search
        </span>
        <kbd
          className="hidden rounded-sm border border-border px-1.5 text-xs md:block"
          aria-hidden="true"
        >
          {shortcut}
        </kbd>
      </button>
      {mounted && <CommandPalette open={open} onOpenChange={setOpen} />}
    </>
  );
}
