import { BackLink } from '@/components/back-link';

export default function Install() {
  return (
    <main className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-center gap-2.5"><BackLink href="/" label="Back to subjects" /><h1 className="text-[1.15rem] leading-none">Add Whiz to your Home Screen</h1></div>
      <p className="sub">It opens full screen, like any other app.</p>
      <section className="card flex flex-col gap-2 px-4 py-4">
        <b>iPhone (Safari)</b>
        <ol className="list-decimal pl-5">
          <li>Tap the Share button at the bottom of Safari.</li>
          <li>Scroll down and tap Add to Home Screen.</li>
          <li>Tap Add, then open Whiz from its icon.</li>
        </ol>
      </section>
      <section className="card flex flex-col gap-2 px-4 py-4">
        <b>Android (Chrome)</b>
        <ol className="list-decimal pl-5">
          <li>Tap the menu (three dots) at the top right.</li>
          <li>Tap Install app or Add to Home screen.</li>
          <li>Confirm, then open Whiz from its icon.</li>
        </ol>
      </section>
    </main>
  );
}
