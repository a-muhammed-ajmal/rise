import type { ComponentProps, CSSProperties, ElementType } from "react";

import { IconTile, TONE_CLASS, type Tone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

type LaunchTileLook = { tone: Tone; index: number; active?: boolean };

/** Class and style of a launcher tile, for a tile that has to be a link. */
export function launchTileProps({
  tone,
  index,
  active = false,
}: LaunchTileLook): {
  className: string;
  style: CSSProperties & Record<"--i", number>;
} {
  return {
    className: cn(
      "launch-tile flex min-h-[84px] min-w-0 flex-col items-center justify-center gap-2 px-1 py-2.5 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
      TONE_CLASS[tone],
      active && "launch-tile--active",
    ),
    style: { "--i": index },
  };
}

/** Icon over label, shared by Quick add and the phone's All Modules menu. */
export function LaunchTileFace({
  icon,
  tone,
  label,
}: {
  icon: ElementType;
  tone: Tone;
  label: string;
}) {
  return (
    <>
      <IconTile icon={icon} tone={tone} size="lg" />
      <span className="w-full text-xs leading-tight font-medium">{label}</span>
    </>
  );
}

export function LaunchTile({
  icon,
  tone,
  label,
  index,
  ...props
}: Omit<ComponentProps<"button">, "className" | "style" | "children"> & {
  icon: ElementType;
  tone: Tone;
  label: string;
  index: number;
}) {
  return (
    <button type="button" {...launchTileProps({ tone, index })} {...props}>
      <LaunchTileFace icon={icon} tone={tone} label={label} />
    </button>
  );
}
