// Same shape as the screen, calm pulse, one line for screen readers.
export default function Loading() {
  return (
    <main className="desk-wide flex flex-1 flex-col gap-4 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6" aria-busy="true">
      <div className="flex items-center gap-2" aria-hidden="true"><span className="sk size-11 flex-none !rounded-full" /><span className="sk h-6 w-40" /></div>
      <span className="sk h-3 w-full !rounded-full" aria-hidden="true" />
      <span className="sk h-40 w-full !rounded-3xl" aria-hidden="true" />
      <span className="sk h-24 w-full !rounded-3xl" aria-hidden="true" />
      <p className="sr-only" role="status">Loading</p>
    </main>
  );
}
