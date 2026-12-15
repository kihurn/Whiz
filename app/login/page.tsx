import { WhizPeek } from '@/components/whiz-peek';
import { WhizWordmark } from '@/components/whiz-wordmark';
import { LoginForm } from './form';

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6">
      <h1 className="mb-4"><WhizWordmark width={190} /></h1>
      <WhizPeek size={180} />
      <div className="card flex w-full max-w-sm justify-center p-6">
        <LoginForm />
      </div>
    </main>
  );
}
