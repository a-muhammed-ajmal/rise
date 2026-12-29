"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Shows a picker (date, duration, repeat) above whatever is on screen, a dialog
 * included: at the bottom on a phone, in the middle from the md breakpoint.
 * It is portalled out because a dialog clips and repositions fixed children.
 */
export function PickerOverlay({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Escape closes the picker alone. It is caught before the dialog underneath
  // hears it, which would otherwise close too and lose what was typed.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  // Focus moves into the picker, then back to the button that opened it. Never
  // back to a text field: that would raise the phone's keyboard again.
  useEffect(() => {
    const opener = document.activeElement;
    panelRef.current?.focus();
    return () => {
      if (opener instanceof HTMLButtonElement) opener.focus();
    };
  }, []);

  return createPortal(
    <>
      <div
        className="picker-backdrop fixed inset-0 z-[200] bg-[var(--surface-overlay)]"
        onClick={onClose}
      />
      <div className="pointer-events-none fixed inset-0 z-[201] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:items-center">
        <div
          ref={panelRef}
          tabIndex={-1}
          className="picker-in pointer-events-auto max-h-full overflow-y-auto rounded-2xl shadow-popup outline-none"
        >
          {children}
        </div>
      </div>
    </>,
    document.body,
  );
}
