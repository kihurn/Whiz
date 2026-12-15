import Image from 'next/image';
import { LoginForm } from './form';

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6">
      <h1 className="mb-4 text-3xl">Whiz</h1>
      {/* The art is cut flat at the bottom, so Whiz peeks over the card. */}
      <Image src="/mascot/peek.svg" alt="" width={180} height={147} unoptimized priority />
      <div className="card flex w-full max-w-sm justify-center p-6">
        <LoginForm />
      </div>
    </main>
  );
}
