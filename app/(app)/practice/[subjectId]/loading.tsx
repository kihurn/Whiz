export default function Loading() {
  return (
    <main className="flex flex-1 flex-col gap-4 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6" aria-busy="true">
      <div className="flex items-center gap-2" aria-hidden="true"><span className="sk size-11 flex-none !rounded-full" /><span className="sk h-6 w-40" /></div>
      <div className="flex gap-2" aria-hidden="true"><span className="sk h-11 w-44 !rounded-full" /><span className="sk h-11 w-28 !rounded-full" /></div>
      <span className="sk h-3 w-full !rounded-full" aria-hidden="true" />
      <span className="sk h-72 w-full !rounded-3xl" aria-hidden="true" />
      <p className="sr-only" role="status">Loading the cards</p>
    </main>
  );
}
