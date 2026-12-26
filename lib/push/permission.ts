/**
 * Calls back whenever notifications are allowed or blocked for RISE, and
 * returns the way to stop. Two things are watched because neither is enough:
 * phone settings change the answer while RISE waits in the background, and an
 * installed app can learn its own answer a moment after the page has loaded.
 *
 * Only where notifications are supported: it reads Notification.permission.
 */
export function watchPermission(onChange: () => void): () => void {
  let seen = Notification.permission;
  let stopped = false;
  let status: PermissionStatus | null = null;

  const check = () => {
    if (stopped || Notification.permission === seen) return;
    seen = Notification.permission;
    onChange();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") check();
  };

  document.addEventListener("visibilitychange", onVisible);
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((found) => {
      if (stopped) return;
      status = found;
      status.addEventListener("change", check);
      check(); // it may have changed while this was being asked
    })
    .catch(() => {
      // Not offered by this browser; coming back to RISE still checks.
    });

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    status?.removeEventListener("change", check);
  };
}
