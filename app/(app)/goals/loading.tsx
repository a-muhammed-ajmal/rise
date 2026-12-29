export default function GoalsLoading() {
  return (
    <div className="p-4 md:p-6 max-w-2xl space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-[11px] skeleton" />
          <div className="h-7 w-20 rounded-lg skeleton" />
        </div>
        <div className="flex gap-2">
          <div className="h-11 w-24 rounded-md skeleton" />
          <div className="h-11 w-20 rounded-md skeleton" />
        </div>
      </div>

      {/* Tabs */}
      <div className="h-9 rounded-lg skeleton" />

      {/* Goal cards */}
      <div className="space-y-3">
        <div className="h-24 rounded-xl skeleton" />
        <div className="h-24 rounded-xl skeleton" />
        <div className="h-24 rounded-xl skeleton" />
      </div>
    </div>
  );
}
