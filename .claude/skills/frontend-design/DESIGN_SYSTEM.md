# RISE — Frontend Design System

Current specification: 20 September 2026. This is the single visual specification for the app. SPEC.md owns product behavior; CLAUDE.md and AGENTS.md own engineering and safety rules. Historical phase notes and the standalone assets demo do not override this document.

## Identity

RISE is one person's personal operating system. Preserve the exact name RISE, the existing three-leaf mark, all module names, and existing data semantics.

- Deep Navy #0C2443 carries identity and primary actions in light mode.
- Golden Yellow #FDB304 is reserved for small highlights and active indicators. Never use yellow text on white.
- Inter is the only typeface. Maximum weight is 600, including headings and metrics; font-bold and font-extrabold are prohibited.
- Render the mark through components/brand/rise-logo.tsx. Its source geometry is public/rise-logo.svg. Do not redraw or alter its geometry or golden leaf. Use the existing plate variant for prominent dark placements and --brand-mark for small inline uses.
- Keep the faint 40px graph-paper signature on the app shell and login. Do not layer more grids inside content cards.

## Runtime source of truth

app/globals.css owns actual values and theme overrides. components/ui owns shared controls. Update these together with this specification when a visual decision changes.

The files assets/tokens.css and assets/demo.html are historical standalone examples, retained for reference. They are not imported by the app and must not be copied into production. Read the live stylesheet for tokens. The .agents skill directory is a local mirror of .claude, not a separate authority.

## Color roles

| Role | Light | Dark |
| --- | --- | --- |
| Action fill: --brand-action | #0C2443 | #2E5488 |
| Action hover: --brand-hover | #16365C | #3A6AA8 |
| Brand text and focus: --brand-text / --brand | #0C2443 | #FDB304 |
| Small highlight: --brand-accent | #FDB304 | #FDB304 |
| Brand tint: --brand-tint | #EEF2F8 | golden yellow at 15% |
| Background: --surface-base | #FFFFFF | #0B1120 |
| Supporting surface: --surface-paper | #F9FAFB | #151527 |
| Card: --surface-card | #FFFFFF | #1A1A2E |
| Main text: --text-strong | #1A1A2E | #E9EAF2 |
| Body color: --text-body | navy at 70% | off-white at 72% |
| Muted text: --text-muted | navy at 62% | off-white at 68% |

White on the light action fill has approximately 15.6:1 contrast; white on the dark action fill has approximately 7.7:1. Yellow on white is approximately 1.8:1 and is not an accessible text color. These ratios describe those exact pairs, not every component state.

Module identity remains distinct from status and life-area identity. Use --mod-tasks, --mod-finance, --mod-wellness, --mod-goals, --mod-knowledge, --mod-crm and their tints for small icons and labels. Keep --area-* and --color-p1 through --color-p4 mappings intact. A high-priority orange is a priority semantic, not an old brand color. AI uses the core brand and standard cards, without a separate accent.

Success, danger, warning and info use their own semantic tokens. Do not communicate status through color alone. Normal balances and expenditure totals can use neutral text; a deficit remains explicitly labeled and uses danger text.

## Typography

| Role | Utility | Size | Weight |
| --- | --- | --- | --- |
| Dashboard greeting | text-display | 24px | 600 |
| Page title | text-h1 | 20px | 600 |
| Section/card title | text-h2 | 16px | 600 |
| Body/task | text-body or text-sm | 14px | 400–500 |
| Metadata | text-label or text-xs | 12px | 400–500 |
| Compact navigation | text-micro | 11px floor | 400–600 |
| Metric | text-metric | 24px | 600 |
| Finance net worth hero | text-metric → md:text-hero | 24px phone, 32px from md | 600 |

Use the fixed scale, no fluid clamp(). Titles of 20px and above use -0.02em tracking. Financial amounts and metrics use tabular numerals; in half-width tiles use formatAEDWrappable so a long amount wraps between "AED" and the number, never mid-number. tailwind-merge does not know the custom size utilities (text-metric, text-h1, text-h2, text-label, text-display), so do not pass one through cn() together with a text colour class — it is dropped as a clash. Important labels and warnings wrap instead of truncating. Forms may use 16px input text on mobile.

--text-body is exclusively a COLOR. --font-size-body is the 14px SIZE used by the text-body utility. Never reuse a CSS custom property for incompatible value types.

## Layout and spacing

- Use PageShell and PageHeader from components/layout/page-shell.tsx for updated modules.
- PageShell: centered, maximum 1280px; mobile side padding 16px, desktop 24px; 24px between major sections.
- Only md (768px) is a viewport breakpoint. Columns may wrap intrinsically when the available content width is too narrow.
- Desktop can show related sections side by side; text and task rows should remain at a comfortable reading width.
- Card interior: normally 16px, compact summaries 12px. Avoid stacked parent/child vertical padding on repeated rows.
- Shared radius scale: 4px buttons, 8px inputs, 12px cards, 16px dialogs/sheets, fully rounded pills only where appropriate.
- Navigation retains the desktop sidebar and five mobile slots: Home, Tasks, AI, Finance, More. Keep safe-area bottom padding and room for floating actions. In the sidebar each icon takes its module colour (`tone` in components/layout/nav-items.ts) and the active page is `.nav-active`: a navy `--brand-action` → `--brand-hover` gradient pill, white label and icon, a soft navy shadow and a 3px golden marker on the left.

## Surfaces and controls

- Neutral resting borders on cards and inputs. Repeated rows inside a card may use separators instead of nested bordered cards.
- Use small module icons/tints rather than bright borders around every panel. Preserve meaningful task area and priority indicators.
- Light cards have a subtle shadow; dark cards use surface elevation. Interactive cards may lift 1px, without decorative top-edge wipes — except on Home, which uses the module-toned accents below.
- Static information should not animate as if clickable. Glass blur belongs only to structural chrome and overlays.
- All shared button sizes have at least 44px height; icon controls have at least a 44×44px hit area. Avoid shrinking these in page overrides.
- One clearly labeled primary header action; secondary actions use outline/ghost. Use shared Button, Card, Tabs, DropdownMenu and Dialog primitives.
- Use consistent 16px inline icons and 20px navigation icons. Add accessible names to icon-only actions.

## Home and Finance reference patterns

Home (approved redesign, 25 November 2026): greeting, then the day's motivation line (one quote per Dubai day, no emoji — a small quote icon on a `bg-brand-accent-tint` chip), then three summaries: Tasks (today plus overdue, the same live list as the sections below, with "N overdue" in danger text), Habits (done/due with a bar) and Net worth (the exact figure to the fils after a small muted `AED` prefix, e.g. AED 1,977.41, with no context line and no debt counts; the value steps down to 16px on phones so it fits the tile). Then today's work: Today's Focus and Today's Tasks on the left, Habits and Needs attention beside them on wide screens and below them on mobile. Today's Tasks groups Overdue (danger label with an icon and count) before Due today; the five-row cap spans both groups. Habits shows "X/Y done" in its header instead of a second bar, three pending habits initially with an accessible expand control, and each row's streak in words ("12-day streak", "30+ day streak"). Needs attention is the Finance list (`.finance-dot`, words not colour alone, up to four rows) and is hidden when empty. Then Touch Base (with "Last contact N days ago" / "Never contacted") and Goals (nearest target date first, "Target DD/MM/YYYY · N days left") side by side; either fills the row alone. The AI Assistant is a slim strip at the end. There is no transactions card and no separate Overdue tile. Choosing focus tasks opens the existing task workflow. On an Android phone where reminders are off or blocked, one `tone-brand` card sits under the quote with a single "Turn on reminders" button (or how to unblock them) and "No thanks"; it never shows on other devices or once reminders are on.

Home accents (approved 25 November 2026, `app/globals.css` "Home accents"): every Home tile and card carries a tone class (`.tone-tasks`, `-wellness`, `-finance`, `-goals`, `-crm`, `-brand`, `-danger`). `.home-card` / `.home-stat` add a 3px accent rule along the top (tone → transparent), a soft tone-tint wash behind the header, a border mixed 20% from the tone and a tone-tinted drop shadow. Stat tiles also tint their icon chip (`.home-chip`), colour the value in the tone (each module colour is AA on its tint in both themes) and lift 2px with a stronger tone shadow on hover. Progress bars on Home use a tone gradient and grow in from the left once. The quote is `.home-quote`: a golden-tint → card → navy-tint wash, a solid golden icon chip with a navy glyph, and one slow sheen as it arrives. "Choose focus tasks" is `.home-cta` (navy gradient, lifts on hover). Habit marks are `.habit-mark--done` / `--skip`: tinted success / danger discs that turn solid with a glow on hover and press to 90%. Needs attention rows wash with the tone on hover (`.home-row`); contact initials sit on a solid tone disc (`.home-avatar`); assistant prompts are outlined chips (`.home-prompt`); quick-add is `.home-fab`, a navy gradient with a golden halo whose plus turns 90° on hover. Rows that are not clickable never take a hover effect. Keep the brand palette: no rainbow or multi-hue gradients, and golden yellow only as a small chip, marker or halo. All of it respects `prefers-reduced-motion`.

Module page accents (approved 25 November 2026, `app/globals.css` "Module page accents"): each module page root carries `module-tone` plus its tone — Tasks and Projects `tone-tasks`, Finance `tone-finance`, Wellness `tone-wellness`, Goals `tone-goals`, CRM `tone-crm`, Knowledge `tone-knowledge`, Settings `tone-brand`; on Analytics each module section carries its own tone. Top-level cards on those pages get the Home accent rule, tint wash and tone shadow, with neutral borders; cards inside cards and dialogs are untouched. List rows that already show a coloured left edge (habit rows show done / missed there) keep it and skip the rule and wash. Interactive cards (`.card-hover`) glow in the tone on hover, and progress bars use the tone gradient and grow in once. The old one-off edges (Goals and Wellness top borders, Knowledge note left borders) are replaced by this shared accent. The Assistant keeps its plain chat surfaces.

Finance: one page, no Home | Money switch. First the Net worth hero (`.finance-hero` — deep finance green #064E3B → #047857 in both themes, white text at 5.4:1 or better; headline in `text-metric` on phones and `text-hero` from md, with no explanatory sentence under it; a negative total says "Below zero" in words). Inside it, on recessed `bg-black/15` panels: an Accounts list (each active wallet, colour dot, exact balance) ending in a Total available row, then Owed to you / You owe tiles that open the Debts tab. Below the hero, the shared Tabs primitive with Activity, Wallet, Budget and Debt (icon over label on phones, side by side from md; a red or amber `.finance-dot` in the corner of Budget / Debt when something needs attention, with an sr-only label). Each tab has its own hue via `.finance-tab--*` — Activity `--color-info`, Wallet `--mod-finance`, Budget `--mod-goals`, Debt `--mod-knowledge`: the icon always, a light tint on hover, tint + coloured label + a short bar when selected (each label colour is AA on its own tint). Content boxes use `.finance-card` (neutral border plus a soft two-step shadow, also in dark mode); small tinted in/out boxes use `.finance-tile--in` / `--out` (tint plus a border in their own hue). Amounts inside cards and tiles are `text-sm` semibold tabular, so long figures fit a 360px phone. Activity starts with the month card on a light blue wash (`.finance-month`; month arrows, money in on a success tile, money out on a danger tile, net labelled Saved or Deficit, saving-rate pill: green from 20%, amber 0–19%, red below 0) and, when it has items, Needs attention (red dot = overdue or over budget, amber dot = due within 7 days or 75–100% used; each row opens the matching tab); then labelled Expense / Income / Transfer buttons tinted danger / success / info (`.finance-action--*`), and day-grouped rows in one card with separators, each row washed and edged in its kind's colour (`.finance-row--in/out/move/debt`: success, danger, info, warning fill). Budgets are settings — one standing limit per category that repeats every month until changed (`lib/finance/budgets.ts`). The Budget tab has month arrows, Categories and a primary Edit budgets; a summary card on a violet wash (`.finance-budget`: monthly total, Spent and Left/Over by tiles, on-track / close / over legend dots, and a per-day allowance for the current month); then one row per budget using `.finance-bar` (green under 75%, `--fill-warning` amber 75–100%, red above) with a % or Over pill and "X of Y" plus "Z left" / "Z over" in words; then Spent without a budget. Budget settings is one dialog with a box per expense category (this month's spend and the monthly average as hints, empty = no budget); removing a budget asks first. Expense categories are ten majors in a fixed order (`lib/finance/categories.ts`), matched to spending in any case. Debts show Owed to me / I owe tiles, Overdue / Today / Tomorrow / In N days pills and a Show settled list. Row actions sit in one 44px ⋮ menu. The green round Add button opens one dialog with Expense | Income | Transfer | Debt tabs (icon over label; the active tab takes its kind's colour: danger, success, brand text, warning). Transfer has an optional Fee and a pays / receives summary; Debt switches between Lend / Borrow and Repayment, with an optional wallet. Preserve date filtering, amounts, all existing forms and every ConfirmDialog.

## Accessibility and motion

- Target WCAG AA: at least 4.5:1 for normal text, 3:1 for large text and essential graphical controls. Measure actual adjacent colors in each theme.
- Visible keyboard focus: 2px ring with 2px offset, or an equally visible primitive focus treatment.
- Programmatic form labels; decorative icons are aria-hidden. Announce meaningful loading/error/result states.
- Keyboard order follows document order; secondary menus support Escape. Never rely on hover to expose essential controls on touch.
- Use --dur-fast (150ms), --dur-normal (250ms), --dur-enter (350ms), and --dur-slow (400ms maximum). Animate transform/opacity; respect prefers-reduced-motion.

## Performance

- Keep the existing targets: LCP below 2.5 seconds and CLS below 0.1. Avoid synchronous work that blocks the main thread for more than 50ms.
- Load Inter once through next/font. Do not add a production Google Fonts stylesheet request.
- Reserve image dimensions and loading space. Prefer next/image for content images and lazy-load off-screen assets; use RiseLogo for the inline brand mark.
- Keep lucide-react as the icon set. Prefer native JavaScript and the existing date-fns helpers over additional utility libraries.
- Batch DOM measurements before style writes. Reuse existing hooks and dependencies instead of introducing another state-management layer.

## Implementation and verification

Use TypeScript strict without any or type assertions, cn() from lib/utils.ts for conditional classes, and lib/format.ts for user-facing dates/currency. Pass dynamic data colors through styles; do not construct arbitrary Tailwind class names. Preserve server-only secrets, auth checks, approval tiers and append-only migrations.

Read the installed Next.js docs before framework edits. Keep server rendering for data/layout and client boundaries around interactions. Reuse existing hooks; no provider, database or state-management migration is part of a visual refresh.

For visual changes, inspect mobile and desktop, light and dark, long labels/amounts, empty/loading states, and keyboard controls. Add behavioral regression tests where interactions change. Run the required gate in order: npm run test:coverage, npm run lint, npm run build. Report exact results and distinguish local verification from deployed state.
