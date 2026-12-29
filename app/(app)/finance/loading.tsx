// Mirrors the Finance layout (net worth hero → tabs → this month → activity)
// so nothing jumps when the data arrives.
export default function FinanceLoading() {
  return (
    <div className="page-shell" aria-busy="true" aria-label="Loading finance">
      {/* Net worth hero: phones stack the three parts, desktop puts them side by side */}
      <div className="h-96 rounded-lg skeleton md:h-64" />

      {/* Activity | Wallet | Budget | Debt */}
      <div className="h-14 rounded-lg skeleton md:h-12" />

      {/* This month */}
      <div className="h-52 rounded-lg skeleton md:h-44" />

      {/* Latest entries */}
      <div className="space-y-2">
        <div className="h-16 rounded-lg skeleton" />
        <div className="h-16 rounded-lg skeleton" />
        <div className="h-16 rounded-lg skeleton" />
      </div>
    </div>
  );
}
