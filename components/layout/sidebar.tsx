"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TONE_CLASS } from "@/components/ui/icon-tile";
import { isNavActive, navItems } from "./nav-items";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RiseLogo } from "@/components/brand/rise-logo";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden md:flex flex-col md:w-56 h-dvh border-r border-sidebar-border bg-sidebar sticky top-0 shrink-0">
      {/* Logo */}
      <div className="h-16 flex items-center justify-center md:justify-start md:px-4 border-b border-border">
        <Link href="/" className="flex items-center gap-2 group">
          <RiseLogo
            plate
            className="w-8 h-8 transition-transform duration-200 group-hover:scale-105"
          />
          <span className="hidden md:block font-heading font-semibold text-lg tracking-tight">
            RISE
          </span>
        </Link>
      </div>

      {/* Nav */}
      <nav aria-label="Primary navigation" className="flex-1 min-h-0 overflow-y-auto py-4 space-y-1 px-2.5">
        {navItems.map(({ href, label, icon: Icon, tone }) => {
          const active = isNavActive(pathname, href);
          return (
            <Tooltip key={href}>
              <TooltipTrigger
                render={
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "nav-link flex items-center gap-3 rounded-lg px-2 py-[7px] text-sm font-medium transition-colors duration-200 w-full",
                      TONE_CLASS[tone],
                      active
                        ? "nav-active"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  />
                }
              >
                <span className="nav-icon" aria-hidden="true">
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                <span className="hidden md:block">{label}</span>
              </TooltipTrigger>
              <TooltipContent side="right" className="md:hidden">
                {label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </aside>
  );
}
