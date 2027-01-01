import { format, parseISO } from "date-fns";

import { createClient } from "@/lib/supabase/server";
import { currentHourDubai, todayISO } from "@/lib/format";
import { takeSnapshot } from "@/lib/data/snapshot";
import { loadProjects, loadTaskCounts, loadTasks } from "@/lib/data/tasks";
import {
  loadHomeFollowUps,
  loadHomeGoals,
  loadHomeHabits,
  loadHomeMoney,
} from "@/lib/data/home";
import { currentQuoteSlot } from "@/lib/quotes";
import { HomeView } from "./home-view";

// Loads the first screen of Home and hands it to HomeView. Seven reads run in
// parallel: habits (then their logs), goals, contacts to follow up, today's
// tasks and the active projects (shared by Focus, Today's Tasks and the task
// tiles), the task counts, and the money figures (net worth, wallets, debts and
// needs attention).
export default async function HomePage() {
  const supabase = await createClient();
  const today = todayISO();

  const [habits, goals, followUps, tasks, projects, taskCounts, money] = await Promise.all([
    takeSnapshot("home/habits", () => loadHomeHabits(supabase, today)),
    takeSnapshot("home/goals", () => loadHomeGoals(supabase)),
    takeSnapshot("home/contacts", () => loadHomeFollowUps(supabase, today)),
    takeSnapshot("home/tasks", async () => ({
      filter: "today" as const,
      projectId: null,
      tasks: await loadTasks(supabase, "today", today),
    })),
    takeSnapshot("home/projects", () => loadProjects(supabase)),
    takeSnapshot("home/task-counts", () => loadTaskCounts(supabase, today)),
    takeSnapshot("home/money", () => loadHomeMoney(supabase, today)),
  ]);

  const hour = currentHourDubai();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <HomeView
      today={today}
      quoteSlot={currentQuoteSlot()}
      greeting={greeting}
      dayName={format(parseISO(today), "EEEE, dd MMMM yyyy")}
      habits={habits}
      goals={goals}
      followUps={followUps}
      tasks={tasks}
      projects={projects}
      taskCounts={taskCounts}
      money={money}
    />
  );
}
