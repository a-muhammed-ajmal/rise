import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

type ColorSwatchesProps = {
  colors: readonly string[];
  value: string;
  onChange: (color: string) => void;
};

/** One row of colours to choose from. The chosen one carries a tick and a ring. */
export function ColorSwatches({ colors, value, onChange }: ColorSwatchesProps) {
  return (
    <div className="flex max-w-80 justify-between">
      {colors.map((color) => {
        const chosen = color === value;
        return (
          <button
            key={color}
            type="button"
            aria-label={`Color ${color}`}
            aria-pressed={chosen}
            onClick={() => onChange(color)}
            className={cn(
              "hit-area inline-flex size-7 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-popover transition-transform active:scale-95",
              chosen ? "ring-2 ring-foreground/60" : "hover:scale-110",
            )}
            style={{ backgroundColor: color }}
          >
            {chosen && <Check className="mark-pop size-4" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
