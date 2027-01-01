import type { SupabaseClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { allRows } from "@/lib/data/all-rows"
import { takeSnapshot } from "@/lib/data/snapshot"
import { format, subDays, subMonths, startOfMonth, endOfMonth, parseISO } from "date-fns"
import { BarChart2, DollarSign, Heart, Target, CheckSquare, Users, BookOpen } from "lucide-react"
import Link from "next/link"
import { FinanceCharts } from "@/components/analytics/finance-charts"
import { WellnessCharts } from "@/components/analytics/wellness-charts"
import { GoalsCharts } from "@/components/analytics/goals-charts"
import { TasksCharts } from "@/components/analytics/tasks-charts"
import type { TaskPriority, TaskStatus } from "@/components/analytics/tasks-charts"
import { CrmCharts } from "@/components/analytics/crm-charts"
import { KnowledgeCharts } from "@/components/analytics/knowledge-charts"
import type { Database, Transaction, Budget, Habit, HabitLog, JournalEntry, FocusSession, Goal, Task, Contact, Interaction, Note } from "@/lib/types/database"
import { spentInRange, standingBudgets } from "@/lib/finance/budgets"
import { dubaiDayStart, toDubaiISODate, todayISO } from "@/lib/format"
import { IconTile } from "@/components/ui/icon-tile"
import { PageSync } from "@/components/layout/page-sync"

type AnalyticsTransaction = Pick<Transaction, "type" | "amount" | "category" | "date">
type AnalyticsBudget = Pick<Budget, "category" | "amount" | "period_start" | "created_at">
type AnalyticsHabit = Pick<Habit, "id" | "name" | "icon" | "target_days">
type AnalyticsHabitLog = Pick<HabitLog, "habit_id" | "logged_date" | "completed">
type AnalyticsJournalEntry = Pick<JournalEntry, "date" | "mood">
type AnalyticsFocusSession = Pick<FocusSession, "duration_minutes" | "started_at">
type AnalyticsGoal = Pick<Goal, "title" | "status" | "category" | "progress">
type AnalyticsTask = Pick<Task, "status" | "priority" | "completed_at">
type AnalyticsContact = Pick<Contact, "type" | "stage" | "deal_value">
type AnalyticsInteraction = Pick<Interaction, "date">
type AnalyticsNote = Pick<Note, "created_at" | "linked_to_type" | "tags">

const TASK_PRIORITIES: TaskPriority[] = ["P1", "P2", "P3", "P4"]

// ── Aggregation helpers ───────────────────────────────────────────────────────

function buildMonthlyFlow(txns: AnalyticsTransaction[], today: Date) {
  const map = new Map<string, { income: number; expense: number }>()
  for (let i = 5; i >= 0; i--) {
    map.set(format(subMonths(today, i), "yyyy-MM"), { income: 0, expense: 0 })
  }
  for (const t of txns) {
    const key = t.date.slice(0, 7)
    const entry = map.get(key)
    if (entry) {
      if (t.type === "income") entry.income += t.amount
      // Transfers and adjustments (incl. debt movements) are not spending.
      else if (t.type === "expense") entry.expense += t.amount
    }
  }
  return Array.from(map.entries()).map(([month, v]) => ({
    month: format(parseISO(month + "-01"), "MMM yy"),
    income: Math.round(v.income),
    expense: Math.round(v.expense),
  }))
}

function buildDailyFlow(txns: AnalyticsTransaction[], today: Date) {
  const map = new Map<string, { income: number; expense: number }>()
  for (let i = 29; i >= 0; i--) {
    map.set(format(subDays(today, i), "yyyy-MM-dd"), { income: 0, expense: 0 })
  }
  for (const t of txns) {
    const entry = map.get(t.date)
    if (entry) {
      if (t.type === "income") entry.income += t.amount
      // Transfers and adjustments (incl. debt movements) are not spending.
      else if (t.type === "expense") entry.expense += t.amount
    }
  }
  return Array.from(map.entries()).map(([date, v]) => ({
    date: format(parseISO(date), "dd/MM"),
    income: Math.round(v.income),
    expense: Math.round(v.expense),
  }))
}

function buildCategorySpend(txns: AnalyticsTransaction[]) {
  const map = new Map<string, number>()
  for (const t of txns.filter((t) => t.type === "expense")) {
    map.set(t.category, (map.get(t.category) ?? 0) + t.amount)
  }
  const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  const top5 = sorted.slice(0, 5)
  const otherAmount = sorted.slice(5).reduce((sum, [, v]) => sum + v, 0)
  return [
    ...top5.map(([category, amount]) => ({ category, amount: Math.round(amount) })),
    ...(otherAmount > 0 ? [{ category: "Other", amount: Math.round(otherAmount) }] : []),
  ]
}

// Budgets are standing monthly settings: one per category (the latest set
// wins), compared with this month's spending in that category, any case.
function buildBudgetActual(budgets: AnalyticsBudget[], txns: AnalyticsTransaction[], monthStart: string, monthEnd: string) {
  return standingBudgets(budgets)
    .filter((b) => b.amount > 0)
    .map((b) => ({ category: b.category, budget: b.amount, actual: Math.round(spentInRange(txns, b.category, monthStart, monthEnd)) }))
}

function buildHabitRates(habits: AnalyticsHabit[], logs: AnalyticsHabitLog[], today: Date) {
  const last30 = Array.from({ length: 30 }, (_, i) => format(subDays(today, i), "yyyy-MM-dd"))
  return habits.map((habit) => {
    const expectedDays = last30.filter((d) => habit.target_days.includes(parseISO(d).getDay()))
    const completedCount = logs.filter(
      (l) => l.habit_id === habit.id && l.completed && last30.includes(l.logged_date)
    ).length
    const rate = expectedDays.length > 0 ? Math.round((completedCount / expectedDays.length) * 100) : 0
    return { name: habit.name, icon: habit.icon, rate }
  })
}

function buildFocusMinutes(sessions: AnalyticsFocusSession[], today: Date) {
  const map = new Map<string, number>()
  for (let i = 13; i >= 0; i--) {
    map.set(format(subDays(today, i), "yyyy-MM-dd"), 0)
  }
  for (const s of sessions) {
    const day = toDubaiISODate(new Date(s.started_at))
    if (map.has(day)) map.set(day, (map.get(day) ?? 0) + s.duration_minutes)
  }
  return Array.from(map.entries()).map(([d, minutes]) => ({
    date: format(parseISO(d), "dd/MM"),
    minutes,
  }))
}

function buildGoalByStatus(goals: AnalyticsGoal[]) {
  const map = new Map<string, number>()
  for (const g of goals) map.set(g.status, (map.get(g.status) ?? 0) + 1)
  return Array.from(map.entries()).map(([status, count]) => ({ status, count }))
}

function buildGoalByCategory(goals: AnalyticsGoal[]) {
  const map = new Map<string, number>()
  for (const g of goals) map.set(g.category, (map.get(g.category) ?? 0) + 1)
  return Array.from(map.entries()).map(([category, count]) => ({ category, count }))
}

function buildTaskByStatus(tasks: AnalyticsTask[]) {
  const map = new Map<TaskStatus, number>()
  for (const t of tasks) {
    const s: TaskStatus = t.status
    map.set(s, (map.get(s) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([status, count]) => ({ status, count }))
}

function buildCompletedPerDay(tasks: AnalyticsTask[], today: Date) {
  const map = new Map<string, number>()
  for (let i = 13; i >= 0; i--) {
    map.set(format(subDays(today, i), "yyyy-MM-dd"), 0)
  }
  for (const t of tasks) {
    if (t.completed_at) {
      const day = toDubaiISODate(new Date(t.completed_at))
      if (map.has(day)) map.set(day, (map.get(day) ?? 0) + 1)
    }
  }
  return Array.from(map.entries()).map(([d, count]) => ({
    date: format(parseISO(d), "dd/MM"),
    count,
  }))
}

function buildCrmByStage(contacts: AnalyticsContact[]) {
  const stageOrder = ["new", "qualified", "proposal", "negotiation", "won", "lost"]
  const map = new Map<string, { count: number; value: number }>()
  for (const stage of stageOrder) map.set(stage, { count: 0, value: 0 })
  for (const c of contacts) {
    const entry = map.get(c.stage) ?? { count: 0, value: 0 }
    entry.count += 1
    entry.value += c.deal_value ?? 0
    map.set(c.stage, entry)
  }
  return stageOrder
    .filter((s) => (map.get(s)?.count ?? 0) > 0)
    .map((stage) => ({ stage, ...(map.get(stage) ?? { count: 0, value: 0 }) }))
}

function buildCrmByType(contacts: AnalyticsContact[]) {
  const map = new Map<string, number>()
  for (const c of contacts) map.set(c.type, (map.get(c.type) ?? 0) + 1)
  return Array.from(map.entries()).map(([type, count]) => ({ type, count }))
}

function buildInteractionActivity(interactions: AnalyticsInteraction[], today: Date) {
  const map = new Map<string, number>()
  for (let i = 5; i >= 0; i--) {
    map.set(format(subMonths(today, i), "yyyy-MM"), 0)
  }
  for (const i of interactions) {
    const key = i.date.slice(0, 7)
    if (map.has(key)) map.set(key, (map.get(key) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([month, interactions]) => ({
    month: format(parseISO(month + "-01"), "MMM yy"),
    interactions,
  }))
}

function buildNotesPerDay(notes: Pick<AnalyticsNote, "created_at">[], today: Date) {
  const map = new Map<string, number>()
  for (let i = 13; i >= 0; i--) {
    map.set(format(subDays(today, i), "yyyy-MM-dd"), 0)
  }
  for (const n of notes) {
    const day = toDubaiISODate(new Date(n.created_at))
    if (map.has(day)) map.set(day, (map.get(day) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([d, count]) => ({
    date: format(parseISO(d), "dd/MM"),
    count,
  }))
}

function buildNotesByLinkedType(notes: Pick<AnalyticsNote, "linked_to_type">[]) {
  const map = new Map<string, number>()
  for (const n of notes) {
    const key = n.linked_to_type ?? "standalone"
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([type, count]) => ({ type, count }))
}

function buildTopTags(notes: Pick<AnalyticsNote, "tags">[]) {
  const map = new Map<string, number>()
  for (const n of notes) {
    for (const tag of n.tags ?? []) {
      map.set(tag, (map.get(tag) ?? 0) + 1)
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([tag, count]) => ({ tag, count }))
}

// ─────────────────────────────────────────────────────────────────────────────

async function countLive(supabase: SupabaseClient<Database>, table: "links" | "documents") {
  const { count, error } = await supabase
    .from(table).select("id", { count: "exact", head: true }).is("deleted_at", null)
  if (error) throw new Error(error.message)
  return count ?? 0
}

const LIVE_TABLES = [
  "transactions", "budgets", "habits", "habit_logs", "journal_entries", "focus_sessions",
  "goals", "tasks", "contacts", "interactions", "notes", "links", "documents",
] as const

export default async function AnalyticsPage() {
  const supabase = await createClient()
  // The server's clock runs on UTC, where a Dubai day only starts at 4:00 AM.
  const today = parseISO(todayISO())

  const sixMonthsAgo = format(subMonths(today, 6), "yyyy-MM-dd")
  const thirtyDaysAgo = format(subDays(today, 30), "yyyy-MM-dd")
  const fourteenDaysAgo = format(subDays(today, 14), "yyyy-MM-dd")
  const monthStart = format(startOfMonth(today), "yyyy-MM-dd")
  const monthEnd = format(endOfMonth(today), "yyyy-MM-dd")

  const snapshot = await takeSnapshot("analytics", () => Promise.all([
    allRows((from, to) => supabase.from("transactions").select("type,amount,category,date")
      .is("deleted_at", null).gte("date", sixMonthsAgo).order("date").order("id").range(from, to)),
    allRows((from, to) => supabase.from("budgets").select("category,amount,period_start,created_at")
      .is("deleted_at", null).eq("period", "monthly").order("id").range(from, to)),
    allRows((from, to) => supabase.from("habits").select("id,name,icon,target_days")
      .is("deleted_at", null).eq("active", true).order("id").range(from, to)),
    allRows((from, to) => supabase.from("habit_logs").select("habit_id,logged_date,completed")
      .is("deleted_at", null).gte("logged_date", thirtyDaysAgo).order("id").range(from, to)),
    allRows((from, to) => supabase.from("journal_entries").select("date,mood")
      .is("deleted_at", null).gte("date", thirtyDaysAgo).not("mood", "is", null).order("date").order("id").range(from, to)),
    allRows((from, to) => supabase.from("focus_sessions").select("duration_minutes,started_at")
      .is("deleted_at", null).gte("started_at", dubaiDayStart(fourteenDaysAgo)).order("id").range(from, to)),
    allRows((from, to) => supabase.from("goals").select("title,status,category,progress")
      .is("deleted_at", null).order("id").range(from, to)),
    allRows((from, to) => supabase.from("tasks").select("status,priority,completed_at")
      .is("deleted_at", null).order("id").range(from, to)),
    allRows((from, to) => supabase.from("contacts").select("type,stage,deal_value")
      .is("deleted_at", null).order("id").range(from, to)),
    allRows((from, to) => supabase.from("interactions").select("date")
      .is("deleted_at", null).gte("date", sixMonthsAgo).order("id").range(from, to)),
    allRows((from, to) => supabase.from("notes").select("created_at,linked_to_type,tags")
      .is("deleted_at", null).gte("created_at", dubaiDayStart(fourteenDaysAgo)).order("id").range(from, to)),
    countLive(supabase, "links"),
    countLive(supabase, "documents"),
  ]))
  // The error page, not charts with parts missing.
  if (!snapshot) throw new Error("Could not load analytics")
  const [
    txns,
    budgets,
    habits,
    habitLogs,
    journalEntries,
    focusSessions,
    goalList,
    taskList,
    contactList,
    interactions,
    noteList,
    totalLinksCount,
    totalDocsCount,
  ] = snapshot.data

  // Finance aggregations
  const monthlyFlow = buildMonthlyFlow(txns, today)
  const dailyFlow = buildDailyFlow(txns, today)
  const categorySpend = buildCategorySpend(txns)
  const budgetActual = buildBudgetActual(
    budgets,
    txns,
    monthStart,
    monthEnd,
  )

  // Wellness aggregations
  const habitRates = buildHabitRates(habits, habitLogs, today)
  const moodTrend = journalEntries.flatMap((entry: AnalyticsJournalEntry) =>
    typeof entry.mood === "number" && entry.mood > 0
      ? [{ date: format(parseISO(entry.date), "dd/MM"), mood: entry.mood }]
      : [],
  )
  const focusMinutes = buildFocusMinutes(focusSessions, today)

  // Goals aggregations
  const goalByStatus = buildGoalByStatus(goalList)
  const goalByCategory = buildGoalByCategory(goalList)
  const activeGoals = goalList
    .filter((g) => g.status === "active")
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 8)
    .map((g) => ({
      title: g.title.length > 22 ? g.title.slice(0, 22) + "…" : g.title,
      progress: g.progress,
    }))

  // Tasks aggregations
  const taskByStatus = buildTaskByStatus(taskList)
  const taskByPriority = TASK_PRIORITIES.map((p) => ({
    priority: p,
    count: taskList.filter((t) => t.priority === p).length,
  }))
  const completedPerDay = buildCompletedPerDay(taskList, today)

  // CRM aggregations
  const crmByStage = buildCrmByStage(contactList)
  const crmByType = buildCrmByType(contactList)
  const interactionActivity = buildInteractionActivity(
    interactions,
    today,
  )

  // Knowledge aggregations
  const notesPerDay = buildNotesPerDay(noteList, today)
  const notesByLinkedType = buildNotesByLinkedType(noteList)
  const topTags = buildTopTags(noteList)
  const totalNotesCount = noteList.length

  return (
    <div className="p-3 md:p-5 space-y-8 max-w-6xl">
      <PageSync tables={LIVE_TABLES} loadedAt={snapshot.loadedAt} />
      {/* Page header */}
      <div className="flex items-center gap-2.5 slide-up stagger-1">
        <IconTile icon={BarChart2} tone="info" size="md" />
        <div className="min-w-0">
          <h1 className="text-h1 font-heading tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground">Your RISE data at a glance</p>
        </div>
      </div>

      {/* Finance section */}
      <section className="module-tone tone-finance space-y-4 slide-up stagger-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={DollarSign} tone="finance" />
            <h2 className="text-base font-semibold">Finance</h2>
          </div>
          <Link href="/finance" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <FinanceCharts monthlyFlow={monthlyFlow} dailyFlow={dailyFlow} categorySpend={categorySpend} budgetActual={budgetActual} />
      </section>

      {/* Wellness section */}
      <section className="module-tone tone-wellness space-y-4 slide-up stagger-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={Heart} tone="wellness" />
            <h2 className="text-base font-semibold">Wellness</h2>
          </div>
          <Link href="/wellness" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <WellnessCharts habitRates={habitRates} moodTrend={moodTrend} focusMinutes={focusMinutes} />
      </section>

      {/* Goals section */}
      <section className="module-tone tone-goals space-y-4 slide-up stagger-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={Target} tone="goals" />
            <h2 className="text-base font-semibold">Goals</h2>
          </div>
          <Link href="/goals" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <GoalsCharts byStatus={goalByStatus} byCategory={goalByCategory} activeGoals={activeGoals} />
      </section>

      {/* Productivity section */}
      <section className="module-tone tone-tasks space-y-4 slide-up stagger-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={CheckSquare} tone="tasks" />
            <h2 className="text-base font-semibold">Productivity</h2>
          </div>
          <Link href="/productivity" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <TasksCharts byStatus={taskByStatus} byPriority={taskByPriority} completedPerDay={completedPerDay} />
      </section>

      {/* CRM section */}
      <section className="module-tone tone-crm space-y-4 slide-up stagger-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={Users} tone="crm" />
            <h2 className="text-base font-semibold">CRM</h2>
          </div>
          <Link href="/crm" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <CrmCharts byStage={crmByStage} byType={crmByType} recentActivity={interactionActivity} />
      </section>

      {/* Knowledge section */}
      <section className="module-tone tone-knowledge space-y-4 slide-up stagger-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconTile icon={BookOpen} tone="knowledge" />
            <h2 className="text-base font-semibold">Knowledge</h2>
          </div>
          <Link href="/knowledge" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            View module →
          </Link>
        </div>
        <KnowledgeCharts
          notesPerDay={notesPerDay}
          byLinkedType={notesByLinkedType}
          topTags={topTags}
          totalNotes={totalNotesCount}
          totalLinks={totalLinksCount}
          totalDocs={totalDocsCount}
        />
      </section>
    </div>
  )
}
