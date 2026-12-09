/** Shown inside the workspace while a page's data loads, so a click always gives feedback. */
export default function ManageLoading() {
  return (
    <div className="min-h-dvh" aria-busy="true" aria-label="Loading">
      <div className="h-14" />
      <div className="space-y-6 px-4 pb-10 pt-4 md:px-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-press" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-press" />
          ))}
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-press" />
          ))}
        </div>
      </div>
    </div>
  );
}
