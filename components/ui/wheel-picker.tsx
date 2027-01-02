"use client";

import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

const ROW = 36;
/** Rows kept in the page for a wheel that goes round, so a strong flick has room. */
const LOOP_ROWS = 300;
/** Safari before 26.2 never says that scrolling ended; there it is timed. */
const STILL_MS = 140;
const SAYS_WHEN_STILL = typeof window !== "undefined" && "onscrollend" in window;
/** Mouse-wheel travel for one step. One notch is 100px, less on a zoomed screen. */
const NOTCH = 40;
/** A mouse that moves further than this is dragging, not clicking. */
const DRAG_SLOP = 4;

type Motion = {
  /** Row the wheel is turning to by itself, or null when a hand turns it. */
  target: number | null;
  turning: boolean;
  held: boolean;
  stillTimer: number;
  /** Mouse-wheel travel not yet turned into a step. */
  notch: number;
  drag: { y: number; top: number; moved: boolean } | null;
};

/** Wheels side by side, with one band across them that marks the chosen row. */
export function WheelGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex justify-center", className)}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-xl border border-border bg-popover"
        style={{ height: ROW + 4 }}
      />
      {children}
    </div>
  );
}

/** On its own so that a turning wheel redraws two values, not three hundred rows. */
const WheelRow = memo(function WheelRow({
  id,
  text,
  selected,
}: {
  /** Only the middle copy has one; the others are there for the eye alone. */
  id: string | undefined;
  text: string;
  selected: boolean;
}) {
  return (
    <div
      id={id}
      role={id ? "option" : undefined}
      aria-selected={id ? selected : undefined}
      aria-hidden={id ? undefined : true}
      className={cn(
        "wheel-row flex items-center justify-center text-lg tabular-nums",
        selected ? "font-semibold text-[var(--brand-text)]" : "font-medium text-foreground",
      )}
      style={{ height: ROW }}
    >
      {text}
    </div>
  );
});

type WheelProps = {
  label: string;
  items: string[];
  /** Index of the chosen item. */
  value: number;
  onChange: (index: number) => void;
  /** Goes round: the first item follows the last. */
  loop?: boolean;
  /** Items passed by one mouse-wheel notch; it stops on multiples of this. */
  notchStep?: number;
  className?: string;
};

/**
 * A column of values turned like a dial: flick, drag, mouse wheel, arrow keys,
 * or tap the value you want. Nothing is typed, so no keyboard opens on a phone.
 */
export function Wheel({
  label,
  items,
  value,
  onChange,
  loop = false,
  notchStep = 1,
  className,
}: WheelProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const motion = useRef<Motion>({
    target: null,
    turning: false,
    held: false,
    stillTimer: 0,
    notch: 0,
    drag: null,
  });

  const count = items.length;
  const copies = loop ? Math.ceil(LOOP_ROWS / count / 2) * 2 + 1 : 1;
  const middle = Math.floor(copies / 2);

  function currentRow(el: HTMLDivElement) {
    const row = Math.round(el.scrollTop / ROW);
    return Math.min(count * copies - 1, Math.max(0, row));
  }

  // At rest the wheel sits on the middle copy, so it can go round either way.
  useLayoutEffect(() => {
    const { turning, held } = motion.current;
    if (ref.current && !turning && !held) {
      ref.current.scrollTop = (middle * count + value) * ROW;
    }
  }, [value, count, middle]);

  useEffect(() => {
    const state = motion.current;
    return () => window.clearTimeout(state.stillTimer);
  }, []);

  /** The wheel has stopped. Never call this while it may still be turning. */
  function settle() {
    const el = ref.current;
    const state = motion.current;
    if (!el || state.held) return;
    const row = state.target ?? currentRow(el);
    state.target = null;
    state.turning = false;
    el.scrollTop = (middle * count + (row % count)) * ROW;
  }

  function settleWhenStill() {
    const el = ref.current;
    if (!el || SAYS_WHEN_STILL) return;
    const top = el.scrollTop;
    window.clearTimeout(motion.current.stillTimer);
    motion.current.stillTimer = window.setTimeout(() => {
      if (el.scrollTop === top) settle();
      else settleWhenStill();
    }, STILL_MS);
  }

  /** Chooses the row in the middle, unless the wheel is on its way to another. */
  function report() {
    const el = ref.current;
    if (!el || motion.current.target !== null) return;
    const index = currentRow(el) % count;
    if (index !== value) onChange(index);
  }

  function turnTo(row: number) {
    const el = ref.current;
    if (!el) return;
    const next = Math.min(count * copies - 1, Math.max(0, row));
    motion.current.target = next;
    // Chosen at once, so Save is right even while the wheel is still turning.
    if (next % count !== value) onChange(next % count);
    if (el.scrollTop === next * ROW) {
      settle();
      return;
    }
    motion.current.turning = true;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo?.({ top: next * ROW, behavior: calm ? "auto" : "smooth" });
    settleWhenStill();
  }

  function startRow(el: HTMLDivElement) {
    return motion.current.target ?? currentRow(el);
  }

  function handleScroll() {
    motion.current.turning = true;
    report();
    settleWhenStill();
  }

  function hold() {
    motion.current.held = true;
    motion.current.target = null;
  }

  function release() {
    motion.current.held = false;
    report();
    settleWhenStill();
  }

  function handleWheel(event: WheelEvent) {
    const el = ref.current;
    if (!el) return;
    event.preventDefault();
    const state = motion.current;
    const delta = event.deltaMode === 0 ? event.deltaY : event.deltaY * ROW;
    // Turning back starts afresh instead of first undoing what was left over.
    state.notch = Math.sign(delta) === Math.sign(state.notch) ? state.notch + delta : delta;
    if (Math.abs(state.notch) < NOTCH) return;
    const down = state.notch > 0;
    state.notch = 0;

    const row = startRow(el);
    const index = row % count;
    const next = down
      ? (Math.floor(index / notchStep) + 1) * notchStep
      : (Math.ceil(index / notchStep) - 1) * notchStep;
    turnTo(row + next - index);
  }

  // React listens for "wheel" passively, which could not stop the picker
  // behind from scrolling as well.
  const wheelHandler = useRef(handleWheel);
  useEffect(() => {
    wheelHandler.current = handleWheel;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const listener = (event: WheelEvent) => wheelHandler.current(event);
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const row = startRow(el);
    const first = row - (row % count);
    const moves: Record<string, number> = {
      ArrowDown: row + 1,
      ArrowUp: row - 1,
      PageDown: row + 5,
      PageUp: row - 5,
      Home: first,
      End: first + count - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    turnTo(moves[event.key]);
  }

  // A finger scrolls the wheel natively; a mouse has to be followed by hand.
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || event.pointerType !== "mouse" || event.button !== 0) return;
    motion.current.drag = { y: event.clientY, top: el.scrollTop, moved: false };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    const { drag } = motion.current;
    if (!el || !drag) return;
    const travel = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(travel) < DRAG_SLOP) return;
      drag.moved = true;
      el.setPointerCapture(event.pointerId);
      // Snapping would hold the wheel on a row until the next one is reached.
      el.style.scrollSnapType = "none";
      hold();
    }
    el.scrollTop = drag.top - travel;
  }

  function handlePointerEnd() {
    const el = ref.current;
    const { drag } = motion.current;
    if (!el || !drag?.moved) {
      motion.current.drag = null;
      return;
    }
    motion.current.held = false;
    turnTo(currentRow(el));
    el.style.scrollSnapType = "";
  }

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    const dragged = motion.current.drag?.moved;
    motion.current.drag = null;
    if (!el || dragged) return;
    const box = el.getBoundingClientRect();
    const away = Math.round((event.clientY - box.top - box.height / 2) / ROW);
    if (away !== 0) turnTo(startRow(el) + away);
  }

  return (
    <div
      ref={ref}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${value}`}
      onScroll={handleScroll}
      onScrollEnd={settle}
      onKeyDown={handleKeyDown}
      onTouchStart={hold}
      onTouchEnd={release}
      onTouchCancel={release}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClick={handleClick}
      className={cn(
        "wheel relative w-16 cursor-grab rounded-xl outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {Array.from({ length: count * copies }, (_, row) => {
        const index = row % count;
        const real = Math.floor(row / count) === middle;
        return (
          <WheelRow
            key={row}
            id={real ? `${id}-${index}` : undefined}
            text={items[index]}
            selected={index === value}
          />
        );
      })}
    </div>
  );
}
