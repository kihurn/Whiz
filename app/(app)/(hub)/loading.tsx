// The hub while its subjects load: same shape, calm pulse, one text line for screen readers.
export default function Loading() {
  return (
    <main className="desk-wide flex flex-col gap-4 p-4 pt-[calc(12px+env(safe-area-inset-top))] pb-10" aria-busy="true">
      <div className="flex h-12 items-center justify-between" aria-hidden="true">
        <span className="sk h-9 w-26" />
        <span className="sk size-12 !rounded-full" />
      </div>
      <div className="sk mt-14 h-26 !rounded-2xl" aria-hidden="true" />
      {[0, 1, 2].map(i => (
        <div key={i} className="subject pointer-events-none" aria-hidden="true">
          <span className="flex flex-1 flex-col gap-2.5">
            <span className="sk h-5 w-3/5" />
            <span className="sk h-3.5 w-2/5" />
            <span className="sk h-3 w-full !rounded-full" />
          </span>
          <span className="sk size-13 flex-none !rounded-full" />
        </div>
      ))}
      <p className="sr-only" role="status">Loading your subjects</p>
    </main>
  );
}
