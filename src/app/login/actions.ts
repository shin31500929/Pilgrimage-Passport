"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";

function readCredentials(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export type AuthState = FormState & { message?: string };

/** ログインと新規登録を1つのフォームで扱う（押したボタンの intent で切り替え） */
export async function authenticate(prev: AuthState, formData: FormData): Promise<AuthState> {
  return formData.get("intent") === "signup" ? signUp(prev, formData) : signIn(prev, formData);
}

async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  if (!email || !password) return { error: "メールアドレスとパスワードを入力してください。" };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "メールアドレスかパスワードが違います。", values: { email } };

  redirect("/shrines");
}

async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  if (!email || password.length < 8) {
    return {
      error: "メールアドレスと8文字以上のパスワードを入力してください。",
      values: { email },
    };
  }

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/confirm` },
  });
  if (error) return { error: `登録できませんでした：${error.message}`, values: { email } };

  if (data.session) redirect("/shrines");
  return { message: "確認メールを送りました。メール内のリンクを開くと登録が完了します。" };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
