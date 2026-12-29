export default function SettingsLoading() {
  return (
    <div className="p-4 md:p-6 max-w-2xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <div className="w-9 h-9 rounded-[11px] skeleton" />
        <div className="h-7 w-24 rounded-lg skeleton" />
      </div>

      {/* Cards */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="h-12 skeleton border-b border-border" />
        <div className="p-4 space-y-3">
          <div className="flex justify-between"><div className="h-4 w-32 rounded skeleton" /><div className="h-4 w-20 rounded skeleton" /></div>
          <div className="flex justify-between"><div className="h-4 w-28 rounded skeleton" /><div className="h-4 w-16 rounded skeleton" /></div>
        </div>
      </div>
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="h-12 skeleton border-b border-border" />
        <div className="p-4 space-y-3">
          <div className="flex justify-between"><div className="h-4 w-24 rounded skeleton" /><div className="h-4 w-24 rounded skeleton" /></div>
          <div className="flex justify-between"><div className="h-4 w-28 rounded skeleton" /><div className="h-4 w-20 rounded skeleton" /></div>
          <div className="flex justify-between"><div className="h-4 w-20 rounded skeleton" /><div className="h-8 w-28 rounded-lg skeleton" /></div>
        </div>
      </div>
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="h-12 skeleton border-b border-border" />
        <div className="p-4 space-y-3">
          <div className="h-4 w-3/4 rounded skeleton" />
          <div className="h-8 w-36 rounded-lg skeleton" />
        </div>
      </div>
    </div>
  );
}
