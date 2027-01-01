import { Type, type FunctionDeclaration } from '@google/genai'
import { DELETABLE_ENTITIES } from '@/lib/ai/deletable'

// Low-risk tools — auto-execute without approval
export const AUTO_TOOLS: FunctionDeclaration[] = [

  // ─── TASKS ───────────────────────────────────────────────────────────────────
  {
    name: 'create_task',
    description: 'Create a new task for the user',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Task title' },
        priority: { type: Type.STRING, enum: ['P1', 'P2', 'P3', 'P4'], description: 'Task priority — P1 (highest) to P4 (lowest); defaults to P3' },
        due_date: { type: Type.STRING, description: 'Due date in YYYY-MM-DD format' },
        due_time: { type: Type.STRING, description: '24-hour time of day for the due date, format HH:MM e.g. "09:30" or "15:00"' },
        status: { type: Type.STRING, enum: ['todo', 'in_progress', 'blocked', 'on_hold', 'done'], description: 'Task status; defaults to todo' },
        description: { type: Type.STRING, description: 'Optional task description' },
        estimated_time: { type: Type.NUMBER, description: 'Estimated duration in minutes' },
        recurrence: { type: Type.STRING, description: 'Recurrence rule (RRULE-lite). FREQ is required: FREQ=DAILY|WEEKLY|MONTHLY|YEARLY. Optional parts: INTERVAL=<n> (default 1), BYDAY=MO,TU,... (WEEKLY only), UNTIL=YYYYMMDD, COUNT=<n>. e.g. "FREQ=WEEKLY;BYDAY=MO,WE,FR" or "FREQ=DAILY;INTERVAL=2". Weekdays are WEEKLY with BYDAY; MONTHLY and YEARLY repeat on the day of due_date. No other parts are supported: for "first Monday" and the like, tell the user it cannot repeat that way. Set due_date to the first occurrence; completing the task adds the next one.' },
        reminder: { type: Type.STRING, description: 'When to send a phone notification for this task: ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:00:00+04:00". A task with a due_time already notifies at that time, so set this only for an earlier or different moment.' },
        area: { type: Type.STRING, enum: ['personal', 'professional', 'financial', 'wellness', 'relationship', 'vision', 'legal', 'default'], description: 'Life area this task belongs to; defaults to default' },
        project_id: { type: Type.STRING, description: 'Project UUID to assign this task to. Call list_projects first to resolve the id.' },
        subtasks: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, done: { type: Type.BOOLEAN } }, required: ['title'] }, description: 'Checklist items for this task' },
      },
      required: ['title'],
    },
  },
  {
    name: 'list_tasks',
    description: "Get the user's current tasks",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filter: { type: Type.STRING, enum: ['all', 'today'], description: "Filter tasks by view — 'today' or 'all' (default)" },
      },
      required: [],
    },
  },
  {
    name: 'update_task',
    description: 'Update fields on an existing task. Requires the task id — call list_tasks or search_data first if you only have a name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'UUID of the task to update' },
        title: { type: Type.STRING, description: 'New task title' },
        priority: { type: Type.STRING, enum: ['P1', 'P2', 'P3', 'P4'], description: 'P1 (highest) to P4 (lowest)' },
        status: { type: Type.STRING, enum: ['todo', 'in_progress', 'blocked', 'on_hold', 'done'], description: 'done completes the task, and adds the next occurrence if it repeats. Any other status reopens a completed task and takes that next occurrence back.' },
        due_date: { type: Type.STRING, description: 'Due date in YYYY-MM-DD format, or null to clear' },
        due_time: { type: Type.STRING, description: '24-hour time of day for the due date, format HH:MM e.g. "09:30", or null to clear' },
        description: { type: Type.STRING, description: 'Task description' },
        estimated_time: { type: Type.NUMBER, description: 'Estimated duration in minutes, or null to clear' },
        recurrence: { type: Type.STRING, description: 'Recurrence rule (RRULE-lite), e.g. "FREQ=WEEKLY;BYDAY=MO,WE,FR", or null to clear. FREQ is required: DAILY|WEEKLY|MONTHLY|YEARLY. Same parts as in create_task.' },
        reminder: { type: Type.STRING, description: 'When to send a phone notification for this task: ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:00:00+04:00", or null to clear. A task with a due_time already notifies at that time.' },
        area: { type: Type.STRING, enum: ['personal', 'professional', 'financial', 'wellness', 'relationship', 'vision', 'legal', 'default'], description: 'Life area this task belongs to' },
        project_id: { type: Type.STRING, description: 'Project UUID to assign, or null to unassign' },
        is_focus: { type: Type.BOOLEAN, description: "Mark/unmark as today's focus. Only tasks due today or with no due date are eligible; capped at 3 focused tasks per day." },
        labels: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Label list (replaces existing labels)' },
        subtasks: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { id: { type: Type.STRING }, title: { type: Type.STRING }, done: { type: Type.BOOLEAN } }, required: ['title'] }, description: 'Checklist items (replaces existing subtasks)' },
      },
      required: ['id'],
    },
  },
  {
    name: 'complete_task',
    description: 'Mark a task as completed. If it repeats, its next occurrence is added automatically — never create it yourself.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'The task ID to complete' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'duplicate_task',
    description: "Duplicate a task, copying its title, description, priority, due date/time, project, area, labels and estimated time. Resets recurrence, reminder, focus, and subtasks on the copy — mirrors the app's 'Duplicate Task' action.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'UUID of the task to duplicate' },
      },
      required: ['task_id'],
    },
  },

  // ─── PROJECTS ─────────────────────────────────────────────────────────────────
  {
    name: 'list_projects',
    description: "Get the user's projects",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: 'create_project',
    description: 'Create a new project',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Project name' },
        description: { type: Type.STRING, description: 'Project description' },
        color: { type: Type.STRING, description: 'Hex color e.g. #6366f1' },
        category: { type: Type.STRING, enum: ['personal', 'professional', 'financial', 'wellness', 'relationship', 'vision', 'legal', 'default'], description: 'Life area category; defaults to default' },
        goal_id: { type: Type.STRING, description: 'Parent goal UUID to link this project to' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_project',
    description: 'Update an existing project. Requires the project id — call list_projects first if you only have a name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Project UUID' },
        name: { type: Type.STRING },
        description: { type: Type.STRING },
        color: { type: Type.STRING, description: 'Hex color' },
        status: { type: Type.STRING, enum: ['active', 'completed', 'archived'] },
        category: { type: Type.STRING, enum: ['personal', 'professional', 'financial', 'wellness', 'relationship', 'vision', 'legal', 'default'], description: 'Life area category' },
        goal_id: { type: Type.STRING, description: 'Parent goal UUID, or null to unlink' },
      },
      required: ['id'],
    },
  },

  // ─── GOALS ────────────────────────────────────────────────────────────────────
  {
    name: 'list_goals',
    description: "Get the user's goals",
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, enum: ['active', 'completed', 'abandoned', 'all'], description: 'Filter by status, defaults to active' },
      },
      required: [],
    },
  },
  {
    name: 'create_goal',
    description: 'Create a new personal goal',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Goal title' },
        description: { type: Type.STRING, description: 'Goal description and motivation' },
        category: { type: Type.STRING, enum: ['personal', 'professional', 'health', 'financial', 'other'] },
        target_date: { type: Type.STRING, description: 'Target date in YYYY-MM-DD format' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_goal',
    description: 'Update an existing goal. Requires the goal id — call list_goals first if you only have a name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Goal UUID' },
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        category: { type: Type.STRING, enum: ['personal', 'professional', 'health', 'financial', 'other'] },
        target_date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        progress: { type: Type.NUMBER, description: 'Progress percentage 0–100' },
        status: { type: Type.STRING, enum: ['active', 'completed', 'abandoned'] },
      },
      required: ['id'],
    },
  },
  {
    name: 'complete_goal',
    description: 'Mark a goal as completed (sets status=completed and progress=100). Requires the goal id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Goal UUID' },
      },
      required: ['id'],
    },
  },

  // ─── MILESTONES ───────────────────────────────────────────────────────────────
  {
    name: 'create_milestone',
    description: 'Create a milestone for a goal',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goal_id: { type: Type.STRING, description: 'Parent goal UUID' },
        title: { type: Type.STRING, description: 'Milestone title' },
        due_date: { type: Type.STRING, description: 'Due date in YYYY-MM-DD format' },
      },
      required: ['goal_id', 'title'],
    },
  },
  {
    name: 'list_milestones',
    description: 'List milestones for a specific goal',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goal_id: { type: Type.STRING, description: 'Parent goal UUID' },
      },
      required: ['goal_id'],
    },
  },
  {
    name: 'update_milestone',
    description: 'Update a milestone. Requires the milestone id — call list_milestones first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Milestone UUID' },
        title: { type: Type.STRING },
        due_date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        goal_id: { type: Type.STRING, description: 'Reassign to a different goal UUID' },
      },
      required: ['id'],
    },
  },
  {
    name: 'complete_milestone',
    description: 'Mark a milestone as completed. Requires the milestone id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Milestone UUID' },
      },
      required: ['id'],
    },
  },
  {
    name: 'reopen_milestone',
    description: 'Un-complete a milestone, clearing its completion date. Requires the milestone id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Milestone UUID' },
      },
      required: ['id'],
    },
  },

  // ─── HABITS ───────────────────────────────────────────────────────────────────
  {
    name: 'log_habit',
    description: 'Log a habit as done (or explicitly missed) for a given date',
    parameters: {
      type: Type.OBJECT,
      properties: {
        habit_name: { type: Type.STRING, description: 'Name of the habit to log (partial match OK)' },
        logged_date: { type: Type.STRING, description: 'Date to log in YYYY-MM-DD format; defaults to today. Supports backdating.' },
        completed: { type: Type.BOOLEAN, description: 'true to mark done, false to log an explicit miss; defaults to true' },
        note: { type: Type.STRING, description: 'Optional note for this log entry' },
      },
      required: ['habit_name'],
    },
  },
  {
    name: 'list_habits',
    description: "Get the user's habits with today's completion status",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: 'create_habit',
    description: 'Create a new habit to track',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Habit name' },
        description: { type: Type.STRING },
        frequency: { type: Type.STRING, enum: ['daily', 'weekly', 'custom'], description: 'How often the habit repeats' },
        target_days: { type: Type.ARRAY, items: { type: Type.NUMBER }, description: 'Days of week 0=Sun…6=Sat (default: all 7)' },
        color: { type: Type.STRING, description: 'Hex color e.g. #6366f1' },
        icon: { type: Type.STRING, description: 'Emoji icon for the habit; defaults to ⭐' },
        reminder_time: { type: Type.STRING, description: 'Daily reminder time in HH:MM 24-hour format e.g. 07:30 (optional)' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_habit',
    description: 'Update an existing habit. Requires the habit id — call list_habits first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Habit UUID' },
        name: { type: Type.STRING },
        description: { type: Type.STRING },
        frequency: { type: Type.STRING, enum: ['daily', 'weekly', 'custom'] },
        target_days: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        color: { type: Type.STRING },
        icon: { type: Type.STRING, description: 'Emoji icon for the habit' },
        reminder_time: { type: Type.STRING, description: 'Daily reminder time in HH:MM 24-hour format, or empty string to clear' },
        active: { type: Type.BOOLEAN, description: 'Set false to archive the habit' },
      },
      required: ['id'],
    },
  },
  {
    name: 'update_habit_log',
    description: 'Edit the note, date, or completed status of an existing habit log entry. Requires the log id — call list_habit_logs first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Habit log UUID' },
        logged_date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        note: { type: Type.STRING },
        completed: { type: Type.BOOLEAN },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_habit_logs',
    description: "Get full habit log history (not just today's status), optionally filtered by habit and date range",
    parameters: {
      type: Type.OBJECT,
      properties: {
        habit_id: { type: Type.STRING, description: 'Filter to one habit' },
        start_date: { type: Type.STRING, description: 'YYYY-MM-DD, inclusive' },
        end_date: { type: Type.STRING, description: 'YYYY-MM-DD, inclusive' },
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },

  // ─── TRANSACTIONS ─────────────────────────────────────────────────────────────
  {
    name: 'list_payment_methods',
    description: "Get the user's wallet / payment methods with current balances. Call this first to resolve a payment_method_id before logging a transaction.",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: 'create_payment_method',
    description: 'Create a wallet (bank account, card or cash). It starts at zero; set an opening balance with create_adjustment.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Wallet name, e.g. "ADCB"' },
        color: { type: Type.STRING, description: 'Hex colour, e.g. "#0C2443"' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_payment_method',
    description: 'Rename or recolour a wallet, or turn it on or off. Cannot change the balance; use create_adjustment for that.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        payment_method_id: { type: Type.STRING, description: 'Wallet UUID from list_payment_methods' },
        name: { type: Type.STRING, description: 'New name' },
        color: { type: Type.STRING, description: 'Hex colour, e.g. "#0C2443"' },
        is_active: { type: Type.BOOLEAN, description: 'false hides the wallet and leaves it out of net worth' },
      },
      required: ['payment_method_id'],
    },
  },
  {
    name: 'list_categories',
    description: 'List the income and expense categories.',
    parameters: {
      type: Type.OBJECT,
      properties: { type: { type: Type.STRING, enum: ['income', 'expense'], description: 'Only this kind' } },
      required: [],
    },
  },
  {
    name: 'create_category',
    description: 'Create an income or expense category.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Category name' },
        type: { type: Type.STRING, enum: ['income', 'expense'], description: 'Which side it belongs to' },
      },
      required: ['name', 'type'],
    },
  },
  {
    name: 'update_category',
    description: 'Rename a category. Past transactions keep the old name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category_id: { type: Type.STRING, description: 'Category UUID from list_categories' },
        name: { type: Type.STRING, description: 'New name' },
      },
      required: ['category_id', 'name'],
    },
  },
  {
    name: 'log_expense',
    description: 'Record an expense transaction in AED',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Amount in AED' },
        category: { type: Type.STRING, description: 'Expense category e.g. Food & Drinks, Transport, Shopping' },
        description: { type: Type.STRING, description: 'What the expense was for' },
        date: { type: Type.STRING, description: 'Date in YYYY-MM-DD format, defaults to today' },
        payment_method_id: { type: Type.STRING, description: 'UUID of the wallet to debit. Call list_payment_methods first to resolve the id.' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Tags for this transaction' },
      },
      required: ['amount', 'category'],
    },
  },
  {
    name: 'log_income',
    description: 'Record an income transaction in AED',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER, description: 'Amount in AED' },
        category: { type: Type.STRING, description: 'Income category e.g. Salary, Freelance, Business' },
        description: { type: Type.STRING, description: 'Income source description' },
        date: { type: Type.STRING, description: 'Date in YYYY-MM-DD format' },
        payment_method_id: { type: Type.STRING, description: 'UUID of the wallet to credit. Call list_payment_methods first to resolve the id.' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Tags for this transaction' },
      },
      required: ['amount', 'category'],
    },
  },
  {
    name: 'list_transactions',
    description: 'List recent transactions (income and/or expenses)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ['income', 'expense', 'transfer', 'adjustment', 'all'], description: 'Filter by transaction type' },
        start_date: { type: Type.STRING, description: 'Only return transactions on or after this date (YYYY-MM-DD)' },
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },

  // ─── BUDGETS ──────────────────────────────────────────────────────────────────
  {
    name: 'list_budgets',
    description: "Get the user's budgets",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: 'create_budget',
    description: 'Create a spending budget for a category',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Budget category e.g. Food, Transport' },
        amount: { type: Type.NUMBER, description: 'Budget limit in AED' },
        period: { type: Type.STRING, enum: ['monthly', 'quarterly', 'yearly'], description: 'Budget period' },
        period_start: { type: Type.STRING, description: 'Period start date YYYY-MM-DD' },
        period_end: { type: Type.STRING, description: 'Period end date YYYY-MM-DD' },
      },
      required: ['category', 'amount', 'period_start', 'period_end'],
    },
  },
  {
    name: 'update_budget',
    description: 'Update a budget. Requires the budget id — call list_budgets first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Budget UUID' },
        category: { type: Type.STRING },
        amount: { type: Type.NUMBER, description: 'New budget limit in AED' },
        period: { type: Type.STRING, enum: ['monthly', 'quarterly', 'yearly'] },
        period_start: { type: Type.STRING, description: 'YYYY-MM-DD' },
        period_end: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['id'],
    },
  },

  // ─── DEBTS ────────────────────────────────────────────────────────────────────
  {
    name: 'list_debts',
    description: "Get the user's debt records",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filter: { type: Type.STRING, enum: ['i_owe', 'they_owe', 'unpaid', 'all'], description: 'Filter by type or paid status' },
      },
      required: [],
    },
  },
  {
    name: 'create_debt',
    description: 'Record a debt — either money you owe or money owed to you',
    parameters: {
      type: Type.OBJECT,
      properties: {
        creditor: { type: Type.STRING, description: 'Name of the person or entity' },
        type: { type: Type.STRING, enum: ['i_owe', 'they_owe'], description: 'Direction of debt' },
        amount: { type: Type.NUMBER, description: 'Amount in AED' },
        description: { type: Type.STRING },
        due_date: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['creditor', 'type', 'amount'],
    },
  },

  // ─── CONTACTS ─────────────────────────────────────────────────────────────────
  {
    name: 'list_contacts',
    description: "Get the user's contacts",
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ['lead', 'prospect', 'client', 'network', 'personal', 'all'] },
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },
  {
    name: 'add_contact',
    description: 'Save a new contact',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Contact full name' },
        email: { type: Type.STRING, description: 'Email address' },
        phone: { type: Type.STRING, description: 'Phone number' },
        company: { type: Type.STRING, description: 'Company name' },
        role: { type: Type.STRING, description: "Contact's role or title" },
        type: { type: Type.STRING, enum: ['lead', 'prospect', 'client', 'network', 'personal'] },
        stage: { type: Type.STRING, enum: ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'], description: 'Pipeline stage; defaults to new' },
        deal_value: { type: Type.NUMBER, description: 'Deal value in AED' },
        notes: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_contact',
    description: 'Update a contact. Requires the contact id — call list_contacts or search_data first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Contact UUID' },
        name: { type: Type.STRING },
        email: { type: Type.STRING },
        phone: { type: Type.STRING },
        company: { type: Type.STRING },
        role: { type: Type.STRING },
        type: { type: Type.STRING, enum: ['lead', 'prospect', 'client', 'network', 'personal'] },
        stage: { type: Type.STRING, enum: ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] },
        deal_value: { type: Type.NUMBER, description: 'Deal value in AED' },
        notes: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['id'],
    },
  },

  // ─── INTERACTIONS ─────────────────────────────────────────────────────────────
  {
    name: 'create_interaction',
    description: 'Log an interaction (call, email, meeting, etc.) with a contact',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact_id: { type: Type.STRING, description: 'Contact UUID' },
        type: { type: Type.STRING, enum: ['call', 'email', 'meeting', 'message', 'other'] },
        notes: { type: Type.STRING, description: 'Notes about the interaction' },
        date: { type: Type.STRING, description: 'Date of interaction YYYY-MM-DD, defaults to today' },
        follow_up_date: { type: Type.STRING, description: 'Follow-up reminder date YYYY-MM-DD' },
      },
      required: ['contact_id', 'type', 'notes'],
    },
  },
  {
    name: 'list_interactions',
    description: 'List interaction history — for one contact, or across all contacts if contact_id is omitted',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact_id: { type: Type.STRING, description: 'Contact UUID — omit to list interactions across all contacts' },
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },
  {
    name: 'update_interaction',
    description: 'Update an interaction record. Requires the interaction id — call list_interactions first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Interaction UUID' },
        type: { type: Type.STRING, enum: ['call', 'email', 'meeting', 'message', 'other'] },
        notes: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        follow_up_date: { type: Type.STRING, description: 'YYYY-MM-DD or null to clear' },
        contact_id: { type: Type.STRING, description: 'Reassign to a different contact UUID' },
      },
      required: ['id'],
    },
  },

  // ─── NOTES ────────────────────────────────────────────────────────────────────
  {
    name: 'add_note',
    description: 'Save a note to the knowledge base',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Note title' },
        content: { type: Type.STRING, description: 'Note content' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Tags for the note' },
        linked_to_type: { type: Type.STRING, enum: ['task', 'goal', 'contact'], description: 'Link this note to another record' },
        linked_to_id: { type: Type.STRING, description: 'UUID of the linked record; must be provided together with linked_to_type' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'list_notes',
    description: "List the user's notes",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tag: { type: Type.STRING, description: 'Filter by tag' },
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },
  {
    name: 'update_note',
    description: 'Update an existing note. Requires the note id — call list_notes or search_data first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Note UUID' },
        title: { type: Type.STRING },
        content: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
        linked_to_type: { type: Type.STRING, enum: ['task', 'goal', 'contact'], description: 'Link this note to another record, or null to unlink' },
        linked_to_id: { type: Type.STRING, description: 'UUID of the linked record; must be provided together with linked_to_type' },
      },
      required: ['id'],
    },
  },

  // ─── DOCUMENTS ────────────────────────────────────────────────────────────────
  {
    name: 'list_documents',
    description: "List the user's document metadata entries",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
      },
      required: [],
    },
  },
  {
    name: 'create_document',
    description: 'Save document metadata to the knowledge base (does not upload the file itself)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Document name' },
        file_path: { type: Type.STRING, description: 'File path or URL' },
        file_type: { type: Type.STRING, description: 'MIME type or extension e.g. application/pdf' },
        file_size: { type: Type.NUMBER, description: 'File size in bytes' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
        notes: { type: Type.STRING, description: 'Notes about this document' },
      },
      required: ['name', 'file_path'],
    },
  },
  {
    name: 'update_document',
    description: 'Update document metadata. Requires the document id — call list_documents first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Document UUID' },
        name: { type: Type.STRING },
        file_path: { type: Type.STRING, description: 'File path or URL' },
        file_type: { type: Type.STRING },
        file_size: { type: Type.NUMBER, description: 'File size in bytes' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
        notes: { type: Type.STRING },
      },
      required: ['id'],
    },
  },

  // ─── LINKS ────────────────────────────────────────────────────────────────────
  {
    name: 'list_links',
    description: "List the user's saved links",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Max results, default 20' },
      },
      required: [],
    },
  },
  {
    name: 'create_link',
    description: 'Save a link to the knowledge base',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'Full URL' },
        title: { type: Type.STRING, description: 'Link title' },
        description: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['url'],
    },
  },
  {
    name: 'update_link',
    description: 'Update a saved link. Requires the link id — call list_links first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Link UUID' },
        url: { type: Type.STRING },
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['id'],
    },
  },

  // ─── JOURNAL ENTRIES ──────────────────────────────────────────────────────────
  {
    name: 'list_journal_entries',
    description: 'List recent journal entries',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Max results, default 10' },
      },
      required: [],
    },
  },
  {
    name: 'create_journal_entry',
    description: 'Create or update the journal entry for a given date (one entry per day)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Entry date in YYYY-MM-DD format' },
        content: { type: Type.STRING, description: 'Journal content' },
        mood: { type: Type.NUMBER, description: 'Mood rating 1–5' },
        energy: { type: Type.NUMBER, description: 'Energy rating 1–5' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['date', 'content'],
    },
  },
  {
    name: 'update_journal_entry',
    description: 'Update an existing journal entry. Requires the entry id — call list_journal_entries first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Journal entry UUID' },
        content: { type: Type.STRING },
        mood: { type: Type.NUMBER, description: '1–5' },
        energy: { type: Type.NUMBER, description: '1–5' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['id'],
    },
  },

  // ─── REVIEWS ──────────────────────────────────────────────────────────────────
  {
    name: 'list_reviews',
    description: "List the user's periodic reviews",
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'all'] },
        limit: { type: Type.NUMBER, description: 'Max results, default 10' },
      },
      required: [],
    },
  },
  {
    name: 'create_review',
    description: 'Create a periodic review entry',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] },
        period_start: { type: Type.STRING, description: 'Start date YYYY-MM-DD' },
        period_end: { type: Type.STRING, description: 'End date YYYY-MM-DD' },
        content: { type: Type.STRING, description: 'Review content / notes' },
        mood: { type: Type.NUMBER, description: '1–5' },
        energy: { type: Type.NUMBER, description: '1–5' },
      },
      required: ['type', 'period_start', 'period_end'],
    },
  },
  {
    name: 'update_review',
    description: 'Update a review entry. Requires the review id — call list_reviews first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Review UUID' },
        content: { type: Type.STRING },
        mood: { type: Type.NUMBER, description: '1–5' },
        energy: { type: Type.NUMBER, description: '1–5' },
        type: { type: Type.STRING, enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] },
        period_start: { type: Type.STRING, description: 'YYYY-MM-DD' },
        period_end: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['id'],
    },
  },

  // ─── FOCUS SESSIONS ───────────────────────────────────────────────────────────
  {
    name: 'list_focus_sessions',
    description: "List the user's focus sessions",
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Filter by task UUID' },
        limit: { type: Type.NUMBER, description: 'Max results, default 10' },
      },
      required: [],
    },
  },
  {
    name: 'create_focus_session',
    description: 'Record a focus / deep work session',
    parameters: {
      type: Type.OBJECT,
      properties: {
        duration_minutes: { type: Type.NUMBER, description: 'Session duration in minutes' },
        started_at: { type: Type.STRING, description: 'ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:00:00+04:00"; defaults to now' },
        ended_at: { type: Type.STRING, description: 'When the session ended: ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:50:00+04:00"' },
        task_id: { type: Type.STRING, description: 'Associated task UUID' },
        notes: { type: Type.STRING, description: 'Session notes' },
      },
      required: ['duration_minutes'],
    },
  },
  {
    name: 'update_focus_session',
    description: 'Update a focus session. Requires the session id — call list_focus_sessions first if needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Session UUID' },
        duration_minutes: { type: Type.NUMBER },
        started_at: { type: Type.STRING, description: 'ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:00:00+04:00"' },
        ended_at: { type: Type.STRING, description: 'ISO 8601 datetime in Dubai time, e.g. "2026-12-26T15:50:00+04:00"' },
        notes: { type: Type.STRING },
        task_id: { type: Type.STRING, description: 'Associated task UUID or null to unlink' },
      },
      required: ['id'],
    },
  },

  // ─── PERSONAL MEMORY ──────────────────────────────────────────────────────────
  {
    name: 'remember_user_fact',
    description: 'Save something personal the user told you about themselves — their name, job, location, family, preferences, working style, or any detail worth remembering for future conversations. Call this proactively whenever you learn a personal fact.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING, description: 'Short fact key e.g. "name", "occupation", "location", "wake_time", "prefers_morning_tasks"' },
        value: { type: Type.STRING, description: 'The fact value e.g. "Muhammed Ajmal", "freelance designer", "Dubai, UAE"' },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'recall_memories',
    description: 'Search your memory of past conversations. Use when the user references something they told you previously, or asks what you remember about a topic.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'What to search for in past conversations' },
        limit: { type: Type.NUMBER, description: 'Max results to return, default 10' },
      },
      required: ['query'],
    },
  },

  // ─── ANALYTICS & SEARCH ───────────────────────────────────────────────────────
  {
    name: 'get_daily_briefing',
    description: "Get today's full picture: tasks finished, due and overdue, tasks due tomorrow, habits, money in and out today, goals, budget warnings and follow-ups. Use it for a daily briefing, and for a digest or recap of the day when the user asks for one.",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: 'get_analytics',
    description: "Get a summary of the user's productivity, finance, habit, and goal progress for a given period (week or month)",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING, enum: ['week', 'month'], description: 'Time period to summarise — "week" (last 7 days) or "month" (current calendar month). Defaults to "month".' },
      },
      required: [],
    },
  },
  {
    name: 'search_data',
    description: 'Search everything by keyword: tasks, projects, contacts, notes, goals, transactions, debts, habits, links, documents and journal entries. Every word must match, in any order.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Search query' },
        types: { type: Type.ARRAY, items: { type: Type.STRING, enum: ['tasks', 'projects', 'contacts', 'notes', 'goals', 'transactions', 'debts', 'habits', 'links', 'documents', 'journal_entries'] }, description: 'Which data types to search. Leave out to search all of them.' },
      },
      required: ['query'],
    },
  },

  // ─── RECYCLE BIN ──────────────────────────────────────────────────────────────
  {
    name: 'list_deleted',
    description: 'List soft-deleted records (the recycle bin). Use this to find the id of something the user wants restored, or to show them what has been deleted.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entity: { type: Type.STRING, enum: [...DELETABLE_ENTITIES], description: 'Which entity type to list. Omit to search across every entity type.' },
        limit: { type: Type.NUMBER, description: 'Maximum results per entity type (default 20)' },
        offset: { type: Type.NUMBER, description: 'Skip this many results — use the offset reported when more results are available' },
      },
      required: [],
    },
  },
  {
    name: 'restore_record',
    description: 'Restore a soft-deleted record, bringing it back exactly as it was. Call list_deleted first to find the id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entity: { type: Type.STRING, enum: [...DELETABLE_ENTITIES], description: 'Which entity type the id belongs to' },
        id: { type: Type.STRING, description: 'UUID of the deleted record' },
        record_label: { type: Type.STRING, description: 'Name or title of the record, for confirmation display' },
      },
      required: ['entity', 'id'],
    },
  },

  // ─── WHATSAPP REMINDERS ──────────────────────────────────────────────────────
  {
    name: 'set_whatsapp_reminders',
    description: 'Turn WhatsApp reminder delivery on or off for a phone number and choose which reminder types it receives. Use when the user asks to be reminded on WhatsApp.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phone: { type: Type.STRING, description: 'Recipient number in E.164 format, e.g. +971500000000' },
        reminder_types: { type: Type.ARRAY, items: { type: Type.STRING, enum: ['habit_nudge', 'crm_followup', 'task_due'] }, description: 'Which reminders to deliver; defaults to all three' },
        active: { type: Type.BOOLEAN, description: 'Set false to pause delivery without removing the number; defaults to true' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'list_whatsapp_reminders',
    description: 'Show which phone numbers receive WhatsApp reminders, plus any sends that failed in the last 7 days.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
]

// Reversible tools — soft delete.
//
// These sit between AUTO and APPROVAL. They are destructive from the user's
// point of view, so the app chat still gates them behind ConfirmDialog (they
// are folded into APPROVAL_TOOL_NAMES below). But because nothing they do is
// permanent — every row stays in the table and restore_record brings it back —
// they are safe to expose over MCP, where there is no confirmation UI. That is
// what gives Claude a delete capability without giving it an irreversible one.
//
// Anything that destroys data for good belongs in APPROVAL_TOOLS instead.
export const REVERSIBLE_TOOLS: FunctionDeclaration[] = [

  // ─── TASKS ───────────────────────────────────────────────────────────────────
  {
    name: 'delete_task',
    description: 'Move a task to the recycle bin. Reversible with restore_record; any focus sessions on it are unlinked, not deleted. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Task ID to delete' },
        task_title: { type: Type.STRING, description: 'Task title for confirmation display' },
      },
      required: ['task_id', 'task_title'],
    },
  },

  // ─── PROJECTS ─────────────────────────────────────────────────────────────────
  {
    name: 'delete_project',
    description: 'Move a project to the recycle bin. Reversible with restore_record. Its tasks are NOT deleted — they are unassigned from the project and stay live. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        project_id: { type: Type.STRING, description: 'Project UUID' },
        project_name: { type: Type.STRING, description: 'Project name for confirmation display' },
      },
      required: ['project_id', 'project_name'],
    },
  },

  // ─── GOALS ────────────────────────────────────────────────────────────────────
  {
    name: 'delete_goal',
    description: 'Move a goal to the recycle bin. Reversible with restore_record. Its milestones are NOT deleted and its projects are unlinked. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goal_id: { type: Type.STRING, description: 'Goal UUID' },
        goal_title: { type: Type.STRING, description: 'Goal title for confirmation display' },
      },
      required: ['goal_id', 'goal_title'],
    },
  },

  // ─── MILESTONES ───────────────────────────────────────────────────────────────
  {
    name: 'delete_milestone',
    description: 'Move a milestone to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        milestone_id: { type: Type.STRING, description: 'Milestone UUID' },
        milestone_title: { type: Type.STRING, description: 'Milestone title for confirmation display' },
      },
      required: ['milestone_id', 'milestone_title'],
    },
  },

  // ─── HABITS ───────────────────────────────────────────────────────────────────
  {
    name: 'delete_habit',
    description: 'Move a habit to the recycle bin. Reversible with restore_record. Its logs are NOT deleted. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        habit_id: { type: Type.STRING, description: 'Habit UUID' },
        habit_name: { type: Type.STRING, description: 'Habit name for confirmation display' },
      },
      required: ['habit_id', 'habit_name'],
    },
  },

  // ─── TRANSACTIONS ─────────────────────────────────────────────────────────────
  {
    name: 'delete_transaction',
    description: 'Move a transaction to the recycle bin. Reversible with restore_record; the wallet balance is adjusted back on delete and re-applied on restore. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        transaction_id: { type: Type.STRING, description: 'Transaction UUID' },
        transaction_summary: { type: Type.STRING, description: 'Transaction description for confirmation display' },
      },
      required: ['transaction_id', 'transaction_summary'],
    },
  },

  // ─── BUDGETS ──────────────────────────────────────────────────────────────────
  {
    name: 'delete_budget',
    description: 'Move a budget to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        budget_id: { type: Type.STRING, description: 'Budget UUID' },
        budget_summary: { type: Type.STRING, description: 'Budget description for confirmation e.g. "Food AED 2000/month"' },
      },
      required: ['budget_id', 'budget_summary'],
    },
  },

  // ─── DEBTS ────────────────────────────────────────────────────────────────────
  {
    name: 'delete_debt',
    description: 'Move a debt record to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        debt_id: { type: Type.STRING, description: 'Debt UUID' },
        debt_summary: { type: Type.STRING, description: 'Debt description for confirmation' },
      },
      required: ['debt_id', 'debt_summary'],
    },
  },

  // ─── WALLETS AND CATEGORIES ───────────────────────────────────────────────────
  {
    name: 'delete_payment_method',
    description: 'Move a wallet to the recycle bin. Its balance leaves net worth; its transactions stay. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        payment_method_id: { type: Type.STRING, description: 'Wallet UUID from list_payment_methods' },
        payment_method_name: { type: Type.STRING, description: 'Wallet name for confirmation display' },
      },
      required: ['payment_method_id', 'payment_method_name'],
    },
  },
  {
    name: 'delete_category',
    description: 'Move a category to the recycle bin. Past transactions keep its name. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category_id: { type: Type.STRING, description: 'Category UUID from list_categories' },
        category_name: { type: Type.STRING, description: 'Category name for confirmation display' },
      },
      required: ['category_id', 'category_name'],
    },
  },

  // ─── CONTACTS ─────────────────────────────────────────────────────────────────
  {
    name: 'delete_contact',
    description: 'Move a contact to the recycle bin. Reversible with restore_record. Their interactions are NOT deleted. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact_id: { type: Type.STRING, description: 'Contact UUID' },
        contact_name: { type: Type.STRING, description: 'Contact name for confirmation display' },
      },
      required: ['contact_id', 'contact_name'],
    },
  },

  // ─── INTERACTIONS ─────────────────────────────────────────────────────────────
  {
    name: 'delete_interaction',
    description: 'Move an interaction to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        interaction_id: { type: Type.STRING, description: 'Interaction UUID' },
        interaction_summary: { type: Type.STRING, description: 'Brief description for confirmation display' },
      },
      required: ['interaction_id', 'interaction_summary'],
    },
  },

  // ─── NOTES ────────────────────────────────────────────────────────────────────
  {
    name: 'delete_note',
    description: 'Move a note to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        note_id: { type: Type.STRING, description: 'Note ID to delete' },
        note_title: { type: Type.STRING, description: 'Note title for confirmation display' },
      },
      required: ['note_id', 'note_title'],
    },
  },

  // ─── DOCUMENTS ────────────────────────────────────────────────────────────────
  {
    name: 'delete_document',
    description: 'Move a document record to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        document_id: { type: Type.STRING, description: 'Document UUID' },
        document_name: { type: Type.STRING, description: 'Document name for confirmation display' },
      },
      required: ['document_id', 'document_name'],
    },
  },

  // ─── JOURNAL ENTRIES ──────────────────────────────────────────────────────────
  {
    name: 'delete_journal_entry',
    description: 'Move a journal entry to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entry_id: { type: Type.STRING, description: 'Journal entry UUID' },
        entry_date: { type: Type.STRING, description: 'Entry date YYYY-MM-DD for confirmation display' },
      },
      required: ['entry_id', 'entry_date'],
    },
  },

  // ─── REVIEWS ──────────────────────────────────────────────────────────────────
  {
    name: 'delete_review',
    description: 'Move a review to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        review_id: { type: Type.STRING, description: 'Review UUID' },
        review_summary: { type: Type.STRING, description: 'Brief description for confirmation display e.g. "Weekly review 2026-06-23"' },
      },
      required: ['review_id', 'review_summary'],
    },
  },

  // ─── KNOWLEDGE ────────────────────────────────────────────────────────────────
  {
    name: 'delete_link',
    description: 'Move a saved link to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Link UUID' },
        link_title: { type: Type.STRING, description: 'Link title or URL for confirmation display' },
      },
      required: ['id', 'link_title'],
    },
  },

  // ─── WELLNESS ─────────────────────────────────────────────────────────────────
  {
    name: 'delete_habit_log',
    description: 'Undo a habit log for one date by moving it to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        habit_id: { type: Type.STRING, description: 'Habit UUID' },
        logged_date: { type: Type.STRING, description: 'Date to undo in YYYY-MM-DD format' },
        habit_name: { type: Type.STRING, description: 'Habit name for confirmation display' },
      },
      required: ['habit_id', 'logged_date', 'habit_name'],
    },
  },

  // ─── FOCUS SESSIONS ───────────────────────────────────────────────────────────
  {
    name: 'delete_focus_session',
    description: 'Move a focus session record to the recycle bin. Reversible with restore_record. (REQUIRES USER APPROVAL in the app chat)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Session UUID' },
        session_summary: { type: Type.STRING, description: 'Brief description for confirmation display e.g. "25-minute session on 23/06/2026"' },
      },
      required: ['id', 'session_summary'],
    },
  },
]

// Approval-required tools — AI proposes, user must confirm. Never exposed over
// MCP: everything here either destroys data for good or acts on many rows at
// once, so there is nothing to fall back on if the model gets it wrong.
export const APPROVAL_TOOLS: FunctionDeclaration[] = [

  // ─── RECYCLE BIN ──────────────────────────────────────────────────────────────
  {
    name: 'purge_record',
    description: 'PERMANENTLY destroy a soft-deleted record. This cannot be undone and child rows may be destroyed with it. Prefer delete_<entity>, which is reversible. (REQUIRES USER APPROVAL)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entity: { type: Type.STRING, enum: [...DELETABLE_ENTITIES], description: 'Which entity type the id belongs to' },
        id: { type: Type.STRING, description: 'UUID of the record to destroy' },
        record_label: { type: Type.STRING, description: 'Name or title of the record, for confirmation display' },
        confirm: { type: Type.BOOLEAN, description: 'Must be exactly true. The tool refuses to run otherwise.' },
      },
      required: ['entity', 'id', 'record_label', 'confirm'],
    },
  },
  {
    name: 'bulk_delete_records',
    description: 'Move many records of one type to the recycle bin at once. Reversible with restore_record. (REQUIRES USER APPROVAL)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entity: { type: Type.STRING, enum: [...DELETABLE_ENTITIES], description: 'Which entity type the ids belong to' },
        ids: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'UUIDs to delete' },
        summary: { type: Type.STRING, description: 'Human-readable summary of what will be deleted, for confirmation display' },
        confirm: { type: Type.BOOLEAN, description: 'Must be exactly true. The tool refuses to run otherwise.' },
      },
      required: ['entity', 'ids', 'summary', 'confirm'],
    },
  },

  // ─── PERSONAL MEMORY ──────────────────────────────────────────────────────────
  {
    name: 'forget_user_fact',
    description: 'Permanently forget a stored fact about the user. Not reversible — facts have no recycle bin. (REQUIRES USER APPROVAL)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING, description: 'The fact key to forget, as shown by recall_memories' },
        fact_summary: { type: Type.STRING, description: 'The fact being forgotten, for confirmation display' },
      },
      required: ['key', 'fact_summary'],
    },
  },

  // ─── TASKS ───────────────────────────────────────────────────────────────────
  {
    name: 'bulk_complete_tasks',
    description: 'Mark multiple tasks as complete at once (REQUIRES USER APPROVAL). The next occurrence of those that repeat is added automatically.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_ids: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Array of task IDs' },
        summary: { type: Type.STRING, description: 'Human-readable summary of what will be completed' },
      },
      required: ['task_ids', 'summary'],
    },
  },
  {
    name: 'bulk_update_task_priority',
    description: 'Change the priority of multiple tasks at once (REQUIRES USER APPROVAL)',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_ids: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Array of task UUIDs' },
        priority: { type: Type.STRING, enum: ['P1', 'P2', 'P3', 'P4'] },
        summary: { type: Type.STRING, description: 'Human-readable summary of what will change, for confirmation display' },
      },
      required: ['task_ids', 'priority', 'summary'],
    },
  },

  // ─── TRANSACTIONS ─────────────────────────────────────────────────────────────
  {
    name: 'update_transaction',
    description: 'Update a transaction record — amount changes are high-risk (REQUIRES USER APPROVAL). Call list_transactions first to resolve the id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        transaction_id: { type: Type.STRING, description: 'Transaction UUID' },
        summary: { type: Type.STRING, description: 'Human-readable description of the change for confirmation display' },
        amount: { type: Type.NUMBER, description: 'New amount in AED' },
        category: { type: Type.STRING },
        description: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['transaction_id', 'summary'],
    },
  },
  {
    name: 'create_transfer',
    description: "Move money between two of the user's own wallets (REQUIRES USER APPROVAL). Call list_payment_methods first to resolve ids.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        from_payment_method_id: { type: Type.STRING, description: 'Source wallet UUID' },
        to_payment_method_id: { type: Type.STRING, description: 'Destination wallet UUID' },
        amount: { type: Type.NUMBER, description: 'Amount in AED, must be positive' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD, defaults to today' },
        description: { type: Type.STRING, description: 'Optional note' },
        summary: { type: Type.STRING, description: 'Human-readable summary for confirmation display e.g. "Transfer AED 500 from Cash to ADCB"' },
      },
      required: ['from_payment_method_id', 'to_payment_method_id', 'amount', 'summary'],
    },
  },
  {
    name: 'create_adjustment',
    description: 'Manually correct a wallet balance up or down, with a required reason (REQUIRES USER APPROVAL). Call list_payment_methods first to resolve the id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        payment_method_id: { type: Type.STRING, description: 'Wallet UUID' },
        amount: { type: Type.NUMBER, description: 'Signed delta in AED — positive increases the balance, negative decreases it' },
        reason: { type: Type.STRING, description: 'Required reason for the adjustment e.g. "Bank fee"' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD, defaults to today' },
        summary: { type: Type.STRING, description: 'Human-readable summary for confirmation display' },
      },
      required: ['payment_method_id', 'amount', 'reason', 'summary'],
    },
  },

  // ─── DEBTS ────────────────────────────────────────────────────────────────────
  {
    name: 'update_debt',
    description: 'Update a debt record — amount changes require approval (REQUIRES USER APPROVAL). Includes marking a debt as paid. Call list_debts first to resolve the id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        debt_id: { type: Type.STRING, description: 'Debt UUID' },
        summary: { type: Type.STRING, description: 'Human-readable description of the change for confirmation display' },
        creditor: { type: Type.STRING },
        type: { type: Type.STRING, enum: ['i_owe', 'they_owe'], description: 'Direction of debt' },
        amount: { type: Type.NUMBER, description: 'New amount in AED' },
        description: { type: Type.STRING },
        due_date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        mark_paid: { type: Type.BOOLEAN, description: 'Set to true to mark the debt as paid now' },
      },
      required: ['debt_id', 'summary'],
    },
  },
]

export const ALL_TOOLS: FunctionDeclaration[] = [...AUTO_TOOLS, ...REVERSIBLE_TOOLS, ...APPROVAL_TOOLS]

/**
 * Tools the app chat must gate behind ConfirmDialog.
 *
 * Wider than APPROVAL_TOOLS: reversible deletes are confirmed in the app too,
 * because a stray delete is still disruptive when there is a UI to ask in.
 * What separates the two tiers is MCP reach, not the in-app gate — see
 * MCP_TOOL_SOURCE below and isMcpAllowedTool in mcp.ts.
 */
export const APPROVAL_TOOL_NAMES = new Set(
  [...REVERSIBLE_TOOLS, ...APPROVAL_TOOLS].map((t) => t.name)
)

/**
 * Tools offered over MCP. Reversible deletes qualify: there is no confirmation
 * UI on that transport, so the safety property has to be "nothing here is
 * permanent" rather than "the user was asked".
 */
export const MCP_TOOL_SOURCE: FunctionDeclaration[] = [...AUTO_TOOLS, ...REVERSIBLE_TOOLS]
