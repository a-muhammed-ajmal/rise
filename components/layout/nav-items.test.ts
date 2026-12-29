import { describe, expect, it } from "vitest";
import { bottomNavItems, isNavActive, moreItems, navItems } from "./nav-items";

describe("isNavActive", () => {
  it("matches a page and the pages under it", () => {
    expect(isNavActive("/finance", "/finance")).toBe(true);
    expect(isNavActive("/finance/anything", "/finance")).toBe(true);
  });

  it("does not match a page that only starts with the same letters", () => {
    expect(isNavActive("/financeverything", "/finance")).toBe(false);
  });

  it("matches Home on its own address only", () => {
    expect(isNavActive("/", "/")).toBe(true);
    expect(isNavActive("/goals", "/")).toBe(false);
  });
});

describe("navigation lists", () => {
  it("reaches every page from the phone bar, the AI button or More", () => {
    const phone = [
      ...bottomNavItems.left,
      bottomNavItems.right,
      ...moreItems,
    ].map((item) => item.href);
    const sidebar = navItems.map((item) => item.href);

    expect([...phone, "/assistant"].sort()).toEqual([...sidebar].sort());
  });
});
