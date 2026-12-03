"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { getSession } from "@/lib/dal";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSessionToken, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";
import { getStore } from "@/lib/store";

export type ChangePasswordState = { ok: boolean; message: string } | null;

const input = z
  .object({
    current: z.string().min(1, "Mevcut şifrenizi yazın."),
    next: z.string().min(10, "Yeni şifre en az 10 karakter olmalı.").max(200, "Yeni şifre çok uzun."),
    repeat: z.string(),
  })
  .refine((v) => v.next === v.repeat, { message: "Yeni şifreler birbiriyle aynı değil." })
  .refine((v) => v.next !== v.current, { message: "Yeni şifre eskisinden farklı olmalı." });

// İşletme kullanıcısı kendi şifresini değiştirir. Başka cihazlardaki oturumlar kapanır; bu
// tarayıcıdaki oturum yeni şifreyle devam eder. Yönetici şifresi sunucu ayarındadır, buradan değişmez.
export async function changePassword(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Oturumunuz kapanmış; yeniden giriş yapın." };
  if (session.isAdmin) return { ok: false, message: "Yönetici şifresi buradan değiştirilemez." };

  const parsed = input.safeParse(Object.fromEntries([...formData].map(([k, v]) => [k, String(v)])));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const store = await getStore();
  const user = await store.getPanelUser(session.sub);
  if (!user || !(await verifyPassword(parsed.data.current, user.passwordHash))) {
    return { ok: false, message: "Mevcut şifre hatalı." };
  }
  await store.setPanelUserPassword(user.id, await hashPassword(parsed.data.next));

  // Saniye hassasiyeti: yeni oturum, değişiklik anından önce sayılmasın.
  await new Promise((r) => setTimeout(r, 1100));
  (await cookies()).set(SESSION_COOKIE, createSessionToken({ sub: user.id, name: user.username, businessId: user.businessId }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return { ok: true, message: "Şifreniz değişti. Diğer cihazlarda yeniden giriş yapmanız gerekecek." };
}
