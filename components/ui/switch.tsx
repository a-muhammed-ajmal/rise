"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

// An on/off setting that takes effect at once. The track is 24px tall; the
// pseudo-element stretches the tap area to 44px.
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-[color-mix(in_srgb,var(--foreground)_22%,transparent)] p-0.5 transition-colors duration-200 outline-none",
        "before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']",
        "focus-visible:ring-3 focus-visible:ring-ring/30",
        "data-checked:bg-primary data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(12,36,67,0.35)] transition-transform duration-250 ease-[var(--ease-pop)] data-checked:translate-x-5" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
