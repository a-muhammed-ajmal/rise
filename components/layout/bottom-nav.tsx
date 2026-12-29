"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { LayoutGrid, X } from "lucide-react";

import { RiseLogo } from "@/components/brand/rise-logo";
import { TONE_CLASS } from "@/components/ui/icon-tile";
import { LaunchTileFace, launchTileProps } from "@/components/ui/launch-tile";
import { cn } from "@/lib/utils";
import {
  bottomNavItems,
  isNavActive,
  moreItems,
  type NavItem,
} from "./nav-items";

const ITEM_CLASS =
  "bottom-nav__item relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] tappable";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const { href, label, icon: Icon, tone } = item;
  const active = isNavActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        ITEM_CLASS,
        TONE_CLASS[tone],
        active ? "bottom-nav__item--active" : "text-[var(--text-muted)]",
      )}
    >
      <span className="bottom-nav__pill">
        <Icon className="w-[21px] h-[21px]" />
      </span>
      <span
        className={cn("text-truncate max-w-[56px]", active && "font-semibold")}
      >
        {label}
      </span>
    </Link>
  );
}

// 5-slot layout: [Home][Tasks][AI button (center)][Finance][More]
export function BottomNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const aiActive = isNavActive(pathname, "/assistant");
  // The page being shown can be one of the modules inside More.
  const moreActive =
    moreOpen || moreItems.some((item) => isNavActive(pathname, item.href));

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className="bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center overflow-visible"
      >
        {bottomNavItems.left.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}

        {/* Center AI Compose FAB — protrudes 20px above nav bar */}
        <div className="flex-none flex items-center justify-center w-[72px]">
          <Link
            href="/assistant"
            aria-label="AI Compose"
            aria-current={aiActive ? "page" : undefined}
            className={cn(
              "bottom-nav__fab flex items-center justify-center w-[52px] h-[52px] rounded-full tappable",
              aiActive && "bottom-nav__fab--active",
            )}
          >
            <RiseLogo className="w-6 h-6 logo-float" />
          </Link>
        </div>

        <NavLink item={bottomNavItems.right} pathname={pathname} />

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={cn(
            ITEM_CLASS,
            "tone-brand",
            moreActive
              ? "bottom-nav__item--active"
              : "text-[var(--text-muted)]",
          )}
        >
          <span className="bottom-nav__pill">
            <LayoutGrid className="w-[21px] h-[21px]" />
          </span>
          <span className={cn(moreActive && "font-semibold")}>More</span>
        </button>
      </nav>

      {/* Floating card More menu */}
      <DialogPrimitive.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="overlay-motion fixed inset-0 z-50 bg-[var(--surface-overlay)] supports-backdrop-filter:backdrop-blur-sm" />
          <DialogPrimitive.Popup
            aria-label="All modules"
            className="more-menu-popup dialog-motion fixed left-3 right-3 z-50 rounded-2xl border border-border bg-popover shadow-popup outline-none"
          >
            {/* Header */}
            <div className="flex items-center justify-between pl-5 pr-3 pt-3 pb-1">
              <DialogPrimitive.Title className="font-semibold text-base text-foreground">
                All Modules
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                render={
                  <button
                    aria-label="Close"
                    className="hit-area w-9 h-9 flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  />
                }
              >
                <X className="w-4 h-4" />
              </DialogPrimitive.Close>
            </div>

            {/* 4-column module grid */}
            <div className="grid grid-cols-4 gap-1 px-3 pb-4">
              {moreItems.map(({ href, label, icon, tone }, index) => {
                const active = isNavActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={active ? "page" : undefined}
                    {...launchTileProps({ tone, index, active })}
                  >
                    <LaunchTileFace icon={icon} tone={tone} label={label} />
                  </Link>
                );
              })}
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
