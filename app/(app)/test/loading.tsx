import { WhizMascot } from '@/components/whiz-mascot';

// Whiz only appears when the set takes more than half a second.
export default function Loading() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <div className="late"><WhizMascot pose="thinking" size={120} /></div>
      <p className="sr-only" role="status">Getting your questions</p>
    </main>
  );
}
