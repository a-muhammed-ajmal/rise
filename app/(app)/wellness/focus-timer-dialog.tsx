"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Timer } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import { cn } from "@/lib/utils";

const LENGTHS = [15, 25, 45, 60];
const MINUTE_MS = 60_000;
const CIRCLE = 2 * Math.PI * 45;

// A running timer is kept as the moment it ends, not as a count of ticks: a
// phone slows the ticks of a screen that is off, and the timer with them.
type Session =
  | { state: "idle" }
  | { state: "running"; startedAt: Date; endsAt: number }
  | { state: "paused"; startedAt: Date; leftMs: number };

async function saveSession(startedAt: Date, minutes: number) {
  const userId = await currentUserId();
  const { error } = userId
    ? await createClient().from("focus_sessions").insert({
        user_id: userId,
        duration_minutes: minutes,
        started_at: startedAt.toISOString(),
        ended_at: new Date().toISOString(),
        notes: null,
      })
    : { error: { message: "No session" } };
  if (error) {
    console.error("[wellness] focus session save failed:", error.message);
    toast.error("Could not save the focus session. Please try again.");
    return;
  }
  toast.success(`${minutes} min focus session saved`);
}

/** Counts down a stretch of focused work and logs the minutes that were done. */
export function FocusTimerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [minutes, setMinutes] = useState(25);
  const [session, setSession] = useState<Session>({ state: "idle" });
  const [now, setNow] = useState(0);

  const totalMs = minutes * MINUTE_MS;
  const leftMs =
    session.state === "running"
      ? Math.min(totalMs, Math.max(0, session.endsAt - now))
      : session.state === "paused"
        ? session.leftMs
        : totalMs;

  function start() {
    const startedAt = session.state === "paused" ? session.startedAt : new Date();
    setNow(Date.now());
    setSession({ state: "running", startedAt, endsAt: Date.now() + leftMs });
  }

  function pause() {
    if (session.state !== "running") return;
    setSession({
      state: "paused",
      startedAt: session.startedAt,
      leftMs: Math.max(0, session.endsAt - Date.now()),
    });
  }

  /** Ends the session and logs it, unless not even a minute was done. */
  function finish() {
    if (session.state === "idle") return;
    const left =
      session.state === "running" ? Math.max(0, session.endsAt - Date.now()) : session.leftMs;
    const done = Math.floor((totalMs - left) / MINUTE_MS);
    if (done >= 1) void saveSession(session.startedAt, done);
    setSession({ state: "idle" });
  }

  const tick = useEffectEvent(() => {
    setNow(Date.now());
    if (session.state === "running" && Date.now() >= session.endsAt) finish();
  });
  const running = session.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick(), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const seconds = Math.ceil(leftMs / 1000);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) finish();
        onOpenChange(next);
      }}
    >
      <DialogContent className="md:max-w-xs">
        <DialogHeader icon={Timer} tone="wellness">
          <DialogTitle>Focus Timer</DialogTitle>
        </DialogHeader>
        <div className="space-y-6 py-4">
          <div className="relative mx-auto size-40">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                className="text-mod-wellness-tint"
              />
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                className="text-mod-wellness"
                strokeDasharray={CIRCLE}
                strokeDashoffset={CIRCLE * (leftMs / totalMs)}
                strokeLinecap="round"
                style={{ transition: "stroke-dashoffset 1s linear" }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span role="timer" className="font-mono text-metric font-medium">
                {String(Math.floor(seconds / 60)).padStart(2, "0")}:
                {String(seconds % 60).padStart(2, "0")}
              </span>
            </div>
          </div>
          {session.state === "idle" && (
            <div className="flex justify-center gap-2">
              {LENGTHS.map((length) => (
                <button
                  key={length}
                  type="button"
                  onClick={() => setMinutes(length)}
                  aria-pressed={minutes === length}
                  className={cn(
                    "min-h-10 rounded-full px-3.5 text-sm font-medium transition-colors",
                    minutes === length
                      ? "bg-brand-action text-white"
                      : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {length}m
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-center gap-3">
            {running ? (
              <Button onClick={pause} variant="outline" className="w-24">
                Pause
              </Button>
            ) : (
              <Button onClick={start} className="w-24">
                {session.state === "paused" ? "Resume" : "Start"}
              </Button>
            )}
            {session.state !== "idle" && (
              <Button onClick={finish} variant="ghost" className="w-24">
                Finish
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
