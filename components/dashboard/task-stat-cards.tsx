"use client";

import { CheckSquare, ListTodo } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";
import { useTodayData } from "@/components/dashboard/today-data-provider";

/** Today's tasks as done / total, counted like habits: 1/5 is one of five finished. */
export function TasksStatCard() {
  const { counts } = useTodayData();
  return (
    <StatCard
      href="/productivity"
      label="Tasks"
      icon={CheckSquare}
      accent="tasks"
      value={counts ? `${counts.doneToday}/${counts.doneToday + counts.dueToday}` : "—"}
    />
  );
}

/** Every open task, whatever its date. */
export function AllTasksStatCard() {
  const { counts } = useTodayData();
  return (
    <StatCard
      href="/productivity"
      label="All tasks"
      icon={ListTodo}
      accent="goals"
      value={counts ? String(counts.open) : "—"}
    />
  );
}
