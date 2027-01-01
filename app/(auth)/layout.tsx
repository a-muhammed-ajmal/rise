// Rendered per request, so its scripts carry that request's nonce (proxy.ts).
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
