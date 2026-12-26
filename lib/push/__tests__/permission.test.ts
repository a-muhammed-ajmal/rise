import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchPermission } from "../permission";

let status: EventTarget;
const query = vi.fn();
const onChange = vi.fn();

const setPermission = (permission: string) =>
  vi.stubGlobal("Notification", { permission });
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  status = new EventTarget();
  query.mockReset().mockResolvedValue(status);
  onChange.mockReset();
  Object.defineProperty(navigator, "permissions", {
    value: { query },
    configurable: true,
  });
  setPermission("denied");
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "permissions");
});

describe("watchPermission", () => {
  it("hears of a change once, from the browser or on coming back", async () => {
    const stop = watchPermission(onChange);
    await settle();
    expect(query).toHaveBeenCalledWith({ name: "notifications" });
    comeBack();
    expect(onChange).not.toHaveBeenCalled(); // nothing changed

    setPermission("granted");
    status.dispatchEvent(new Event("change"));
    comeBack();
    expect(onChange).toHaveBeenCalledTimes(1);

    setPermission("denied");
    comeBack();
    expect(onChange).toHaveBeenCalledTimes(2);

    stop();
    setPermission("granted");
    status.dispatchEvent(new Event("change"));
    comeBack();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("notices a change made while it was starting", async () => {
    const stop = watchPermission(onChange);
    setPermission("granted");
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("listens to nothing when stopped before the browser answered", async () => {
    const listen = vi.spyOn(status, "addEventListener");
    watchPermission(onChange)();
    await settle();
    expect(listen).not.toHaveBeenCalled();
  });

  it("still works without the browser's permission service", async () => {
    query.mockRejectedValue(new TypeError("unknown name"));
    const stopFirst = watchPermission(onChange);
    await settle();
    stopFirst();
    Reflect.deleteProperty(navigator, "permissions");
    const stop = watchPermission(onChange);
    setPermission("granted");
    comeBack();
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });
});
