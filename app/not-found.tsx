import { connection } from "next/server";
import Link from "next/link";

export default async function NotFound() {
  // Rendered per request, so its scripts carry that request's nonce (proxy.ts).
  await connection();
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This link is wrong, or the page has moved.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground"
        >
          Go to Home
        </Link>
      </div>
    </main>
  );
}
