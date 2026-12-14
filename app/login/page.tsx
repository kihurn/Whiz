import { LoginForm } from './form';

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-3xl font-semibold">Whiz</h1>
      <LoginForm />
    </main>
  );
}
