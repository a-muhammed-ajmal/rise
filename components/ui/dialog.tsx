"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { IconTile, TONE_CLASS, type Tone } from "@/components/ui/icon-tile"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "overlay-motion fixed inset-0 isolate z-50 bg-[var(--surface-overlay)] supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          // --popup-pad is shared with the header and footer, which run edge to edge.
          "dialog-motion fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-x-hidden rounded-2xl border border-border bg-popover p-(--popup-pad) text-sm text-popover-foreground shadow-popup outline-none [--popup-pad:--spacing(4)] md:max-w-sm md:[--popup-pad:--spacing(5)]",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-3 right-3 z-10 rounded-full"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

/**
 * Pass `icon` and `tone` to open the dialog with its module's icon on a soft
 * wash of the module's colour, or `media` for a picture in the icon's place.
 * Without them it is a plain title block.
 */
function DialogHeader({
  className,
  icon,
  media,
  tone = "brand",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ElementType
  media?: React.ReactNode
  tone?: Tone
}) {
  if (!icon && !media) {
    return (
      <div
        data-slot="dialog-header"
        className={cn("flex flex-col gap-2 pr-10", className)}
        {...props}
      >
        {children}
      </div>
    )
  }

  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "dialog-header--toned -mx-(--popup-pad) -mt-(--popup-pad) flex min-h-17 items-center gap-3 px-(--popup-pad) pt-4 pr-15 pb-2",
        TONE_CLASS[tone],
        className
      )}
      {...props}
    >
      {icon ? <IconTile icon={icon} tone={tone} size="md" /> : media}
      <div className="flex min-w-0 flex-col gap-1">{children}</div>
    </div>
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-(--popup-pad) -mb-(--popup-pad) flex flex-col-reverse gap-2 rounded-b-2xl border-t bg-muted/40 p-(--popup-pad) md:flex-row md:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-tight font-semibold",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
