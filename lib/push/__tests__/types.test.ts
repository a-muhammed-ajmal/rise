import { describe, expect, it } from "vitest";
import { isPushReminderType, isPushServiceEndpoint } from "../types";

describe("isPushServiceEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://jmt17.google.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
  ])("accepts %s", (endpoint) => {
    expect(isPushServiceEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://user@fcm.googleapis.com/abc",
    "https://fcm.googleapis.com.evil.test/abc",
    "https://evilfcm.googleapis.com/abc",
    "https://google.com/abc",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost/abc",
    "not a url",
  ])("refuses %s", (endpoint) => {
    expect(isPushServiceEndpoint(endpoint)).toBe(false);
  });
});

it("knows its reminder types", () => {
  expect(isPushReminderType("task_due")).toBe(true);
  expect(isPushReminderType("daily_digest")).toBe(false);
  expect(isPushReminderType(null)).toBe(false);
});
