import type { Contact } from "@/lib/types/database";

/** The pipeline, first step to last. */
export const STAGES: readonly Contact["stage"][] = [
  "new",
  "qualified",
  "proposal",
  "negotiation",
  "won",
  "lost",
];

export const STAGE_COLORS: Record<Contact["stage"], string> = {
  new: "stage-new",
  qualified: "stage-qualified",
  proposal: "stage-proposal",
  negotiation: "stage-negotiation",
  won: "stage-won",
  lost: "stage-lost",
};
