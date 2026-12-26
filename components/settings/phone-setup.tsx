import type { ReactNode } from "react";
import { ChevronDown, Smartphone } from "lucide-react";

function Guide({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-t border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ol className="list-decimal space-y-1.5 pb-3 pl-5 text-sm text-muted-foreground">
        {children}
      </ol>
    </details>
  );
}

function Path({ children }: { children: ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>;
}

/** What to check when a reminder was sent but the phone showed nothing. */
export function NothingAppearsGuide() {
  return (
    <Guide title="If nothing appears">
      <li>
        Open phone Settings, then{" "}
        <Path>Notifications → App notifications</Path>. Check that{" "}
        <Path>RISE</Path> and <Path>Chrome</Path> are both on.
      </li>
      <li>
        Turn off <Path>Do Not Disturb</Path>, or allow RISE through it.
      </li>
      <li>Check that the phone is online and Battery Saver is off.</li>
      <li>
        In RISE, open <Path>Settings → Notifications</Path>. Tap{" "}
        <Path>Turn off</Path>, then <Path>Turn on</Path>, then{" "}
        <Path>Send a test</Path>.
      </li>
    </Guide>
  );
}

/**
 * Android keeps the tone and the pop-up setting per app and gives web apps no
 * way to change or open them, so the app can only say where they are.
 */
export function PhoneSetup() {
  return (
    <section aria-labelledby="phone-setup" className="space-y-2">
      <h3
        id="phone-setup"
        className="flex items-center gap-2 text-sm font-semibold"
      >
        <Smartphone className="h-4 w-4" aria-hidden="true" />
        Tone and pop-up on Android
      </h3>
      <p className="text-xs text-muted-foreground">
        Your phone keeps these settings, so you choose them once there. Send a
        test first: RISE appears in the list after its first notification.
      </p>
      <div className="border-b border-border">
        <Guide title="Samsung">
          <li>
            Open phone Settings, then{" "}
            <Path>Notifications → Advanced settings</Path>. Turn on{" "}
            <Path>Manage notification categories for each app</Path>.
          </li>
          <li>
            Go back to <Path>Notifications → App notifications → RISE</Path>,
            then <Path>Notification categories → General</Path>.
          </li>
          <li>
            Choose <Path>Alert</Path> and turn on <Path>Show as pop-up</Path>.
          </li>
          <li>
            Tap <Path>Sound</Path> and pick any tone on your phone.
          </li>
        </Guide>
        <Guide title="Pixel and other phones">
          <li>
            Touch and hold a RISE notification, tap the settings icon, then{" "}
            <Path>General</Path>. Or open phone Settings, then{" "}
            <Path>Notifications → App notifications → RISE → General</Path>.
          </li>
          <li>
            Choose <Path>Default</Path> and turn on <Path>Pop on screen</Path>.
          </li>
          <li>
            Tap <Path>Sound</Path> and pick any tone on your phone.
          </li>
          <li>
            On Xiaomi, also allow <Path>Floating notifications</Path> for RISE.
          </li>
        </Guide>
        <NothingAppearsGuide />
        <Guide title="If reminders arrive late">
          <li>
            RISE is delivered through Chrome. Open phone Settings, then{" "}
            <Path>Apps → Chrome → Battery</Path>, and choose{" "}
            <Path>Unrestricted</Path>.
          </li>
          <li>
            On Samsung, also add Chrome under{" "}
            <Path>
              Battery → Background usage limits → Never sleeping apps
            </Path>
            .
          </li>
        </Guide>
      </div>
    </section>
  );
}
