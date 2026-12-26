// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendNotification, FakeWebPushError } = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  FakeWebPushError: class extends Error {
    constructor(
      readonly statusCode: number,
      readonly body = "",
    ) {
      super("Received unexpected response code");
    }
  },
}));
vi.mock("web-push", () => ({ sendNotification, WebPushError: FakeWebPushError }));

import { getVapidDetails, sendPush } from "../send";

const VAPID = { subject: "mailto:a@example.com", publicKey: "pub", privateKey: "priv" };
const TARGET = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: "p",
  auth: "a",
};
const PAYLOAD = { title: "T", body: "B", url: "/", tag: "t", timestamp: 1 };
const send = () => sendPush(TARGET, PAYLOAD, { vapid: VAPID });

beforeEach(() => {
  sendNotification.mockReset();
});

describe("sendPush", () => {
  it("sends an urgent, encrypted message that expires the same day", async () => {
    sendNotification.mockResolvedValue({ statusCode: 201 });
    await expect(send()).resolves.toEqual({ status: "sent", httpStatus: 201 });
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: TARGET.endpoint, keys: { p256dh: "p", auth: "a" } },
      JSON.stringify(PAYLOAD),
      { vapidDetails: VAPID, TTL: 21600, urgency: "high", timeout: 10000 },
    );
  });

  it.each([404, 410])("treats %d as a device that is gone", async (statusCode) => {
    sendNotification.mockRejectedValue(new FakeWebPushError(statusCode));
    await expect(send()).resolves.toEqual({ status: "gone", httpStatus: statusCode });
  });

  it("treats a device registered with another key as gone", async () => {
    sendNotification.mockRejectedValue(
      new FakeWebPushError(
        403,
        "the VAPID credentials in the authorization header do not correspond to the credentials used to create the subscriptions.\n",
      ),
    );
    await expect(send()).resolves.toEqual({ status: "gone", httpStatus: 403 });
  });

  it("keeps the device when the server itself is refused, and says why", async () => {
    sendNotification.mockRejectedValue(new FakeWebPushError(403, "invalid JWT provided\n"));
    await expect(send()).resolves.toEqual({
      status: "failed",
      httpStatus: 403,
      reason: "HTTP 403 invalid JWT provided",
    });
    sendNotification.mockRejectedValue(new FakeWebPushError(503));
    await expect(send()).resolves.toEqual({
      status: "failed",
      httpStatus: 503,
      reason: "HTTP 503",
    });
  });

  it("reports a network failure", async () => {
    sendNotification.mockRejectedValue(new Error("Socket timeout"));
    await expect(send()).resolves.toMatchObject({ status: "failed", reason: "Socket timeout" });
    sendNotification.mockRejectedValue("odd");
    await expect(send()).resolves.toMatchObject({ status: "failed", reason: "Push failed" });
  });

  it("never requests an address that is not a push service", async () => {
    await expect(
      sendPush({ ...TARGET, endpoint: "https://intranet.test/x" }, PAYLOAD, { vapid: VAPID }),
    ).resolves.toMatchObject({ status: "failed" });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("getVapidDetails", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("needs all three values", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "");
    expect(getVapidDetails()).toBeNull();
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@example.com");
    expect(getVapidDetails()).toEqual(VAPID);
  });
});
