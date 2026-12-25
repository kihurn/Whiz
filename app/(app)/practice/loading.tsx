// The decks while they load: same shape, calm pulse, one line for screen readers.
export default function Loading() {
  return (
    <main className="desk-wide flex flex-1 flex-col gap-4 px-4 pt-[calc(16px+env(safe-area-inset-top))] pb-6" aria-busy="true">
      <div aria-hidden="true"><span className="sk h-7 w-48" /><span className="sk mt-2 h-4 w-full" /></div>
      {[0, 1, 2].map(i => (
        <div key={i} className="deck-row pointer-events-none" aria-hidden="true">
          <span className="flex flex-1 flex-col gap-2">
            <span className="sk h-5 w-3/5" /><span className="sk h-3.5 w-1/4" /><span className="sk h-6 w-1/3 !rounded-full" />
          </span>
          <span className="sk h-14 w-28 flex-none !rounded-2xl" />
        </div>
      ))}
      <p className="sr-only" role="status">Loading your decks</p>
    </main>
  );
}
