"use client"

import { useSyncExternalStore } from "react"
import { Lora } from "next/font/google"

import { currentQuoteSlot, msToNextQuote, quoteForSlot, quoteParts } from "@/lib/quotes"
import { cn } from "@/lib/utils"

// The one place outside Inter: a serif sets the line apart from the app's own
// text. Loaded here, so only Home pays for it.
const lora = Lora({ subsets: ["latin"], weight: "600", display: "swap" })

// Colour pairs for the two main points; the panel's wash takes the same pair
// (app/globals.css, "Motivation line"). Each new line brings the next pair.
const TONES = [
  "home-quote--violet",
  "home-quote--blue",
  "home-quote--rose",
  "home-quote--green",
  "home-quote--teal",
] as const

/** Calls back when the next line is due, and when a sleeping tab wakes up. */
function subscribeToSlot(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  const schedule = () => {
    timer = setTimeout(() => {
      onChange()
      schedule()
    }, msToNextQuote())
  }
  // Phones stop timers in the background, so check again on return.
  const onVisible = () => {
    if (document.visibilityState !== "visible") return
    clearTimeout(timer)
    onChange()
    schedule()
  }
  schedule()
  document.addEventListener("visibilitychange", onVisible)
  return () => {
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", onVisible)
  }
}

/** `slot` is the one the server rendered; the browser moves on from there. */
export function MotivationalQuote({ slot: serverSlot }: { slot: number }) {
  const slot = useSyncExternalStore(
    subscribeToSlot,
    () => currentQuoteSlot(),
    () => serverSlot,
  )

  return (
    <section
      aria-label="Motivation"
      className={cn(
        "home-quote slide-up stagger-1 flex items-center justify-center rounded-xl px-5 py-4 text-center",
        TONES[slot % TONES.length],
      )}
    >
      {/* The key replays the entrance for each new line. */}
      <p key={slot} className={cn(lora.className, "home-quote__line")}>
        {quoteParts(quoteForSlot(slot)).map((part, i) =>
          part.point === null ? (
            part.text
          ) : (
            <span key={i} className={part.point === 0 ? "home-quote__a" : "home-quote__b"}>
              {part.text}
            </span>
          ),
        )}
      </p>
    </section>
  )
}
