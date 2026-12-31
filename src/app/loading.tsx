export default function GlobalLoading() {
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 flex flex-col gap-5 animate-pulse"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="h-9 w-48 rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 rounded-[var(--radius-lg)] bg-[var(--color-surface)] border border-[var(--color-border)]" />
        <div className="h-28 rounded-[var(--radius-lg)] bg-[var(--color-surface)] border border-[var(--color-border)]" />
        <div className="h-28 rounded-[var(--radius-lg)] bg-[var(--color-surface)] border border-[var(--color-border)]" />
        <div className="h-28 rounded-[var(--radius-lg)] bg-[var(--color-surface)] border border-[var(--color-border)]" />
      </div>
      <div className="h-64 rounded-[var(--radius-lg)] bg-[var(--color-surface)] border border-[var(--color-border)]" />
    </div>
  );
}
