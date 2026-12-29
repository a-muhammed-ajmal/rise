"use client"

import { Toaster as Sonner } from "sonner"

import { useTheme } from "@/lib/hooks/use-theme"

/** Toasts, in the app's theme, radius and type. */
export function Toaster() {
  const { theme } = useTheme()

  return (
    <Sonner
      richColors
      theme={theme}
      position="top-right"
      toastOptions={{
        style: {
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-menu)",
          fontFamily: "var(--font-sans)",
        },
      }}
    />
  )
}
