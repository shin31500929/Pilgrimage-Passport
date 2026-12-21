import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "ログイン" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <p aria-hidden className="text-4xl text-vermilion">
            ⛩
          </p>
          <h1 className="mt-2 text-2xl font-bold text-stone-900">Pilgrimage Passport</h1>
          <p className="mt-1 text-sm text-stone-600">御朱印とともに、参拝の軌跡を記録する。</p>
        </div>
        {error === "confirm" && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            メールの確認に失敗しました。もう一度お試しください。
          </p>
        )}
        <LoginForm />
      </div>
    </main>
  );
}
