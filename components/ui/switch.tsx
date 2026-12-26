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
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-[1.5px] border-input bg-muted p-0.5 transition-colors outline-none",
        "before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20",
        "data-checked:border-primary data-checked:bg-primary data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-4 rounded-full bg-muted-foreground transition-transform duration-150 data-checked:translate-x-5 data-checked:bg-primary-foreground" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
