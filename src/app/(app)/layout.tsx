import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { requireUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireUser();

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/map" className="flex items-center gap-2 font-bold text-stone-900">
            <span aria-hidden className="text-xl text-vermilion">
              ⛩
            </span>
            Pilgrimage Passport
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/map" className="text-stone-700 hover:text-vermilion">
              地図
            </Link>
            <Link href="/shrines" className="text-stone-700 hover:text-vermilion">
              寺社
            </Link>
            <Link href="/visits" className="text-stone-700 hover:text-vermilion">
              参拝記録
            </Link>
            <Link href="/goshuin" className="text-stone-700 hover:text-vermilion">
              御朱印
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="text-stone-500 hover:text-stone-800"
                title={user.email ?? undefined}
              >
                ログアウト
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">{children}</main>
    </>
  );
}
