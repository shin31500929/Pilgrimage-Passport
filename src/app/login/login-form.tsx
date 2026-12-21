"use client";

import { useActionState } from "react";
import { Field, FormError, buttonClass, inputClass } from "@/components/ui";
import { type AuthState, authenticate } from "./actions";

const initial: AuthState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(authenticate, initial);

  return (
    <form action={formAction} className="space-y-4 rounded-lg bg-white p-6 shadow-sm">
      <FormError message={state.error} />
      {state.message && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {state.message}
        </p>
      )}
      <Field label="メールアドレス" htmlFor="email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          className={inputClass}
        />
      </Field>
      <Field label="パスワード" htmlFor="password" hint="新規登録は8文字以上">
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </Field>
      <div className="flex flex-col gap-2 pt-2">
        <button
          type="submit"
          name="intent"
          value="signin"
          disabled={pending}
          className={buttonClass("primary")}
        >
          ログイン
        </button>
        <button
          type="submit"
          name="intent"
          value="signup"
          disabled={pending}
          className={buttonClass("secondary")}
        >
          新規登録
        </button>
      </div>
    </form>
  );
}
