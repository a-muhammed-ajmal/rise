'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { loadTaskCounts, type TaskCounts } from '@/lib/data/tasks'
import { todayISO } from '@/lib/format'
import type { Task } from '@/lib/types/database'

export type HomeTaskCounts = TaskCounts & {
  /** Tasks due today or overdue and not done: the rows Home lists. */
  dueToday: number
}

/**
 * The figures on Home's two task tiles. `tasks` is the live "today" list: each
 * time it changes (a task finished, undone or added, here or on another device)
 * the counts are read again. All three figures change together once the answer
 * is in, so finishing a task goes from 0/4 to 1/4 and never through 0/3.
 *
 * `initial` is the server's count for the server's list. Null until known.
 */
export function useTaskCounts(
  tasks: Task[],
  loading: boolean,
  initial?: TaskCounts | null,
): HomeTaskCounts | null {
  const [counts, setCounts] = useState<HomeTaskCounts | null>(
    initial && !loading ? { ...initial, dueToday: tasks.length } : null,
  )
  // The list the counts on screen belong to.
  const countedList = useRef(counts ? tasks : null)

  useEffect(() => {
    if (loading || countedList.current === tasks) return
    let stale = false
    loadTaskCounts(createClient(), todayISO())
      .then((fresh) => {
        if (stale) return
        countedList.current = tasks
        setCounts({ ...fresh, dueToday: tasks.length })
      })
      // The last known figures stay; the next change tries again.
      .catch((error) => console.error('[use-task-counts] fetch error:', error))
    return () => { stale = true }
  }, [tasks, loading])

  return counts
}
