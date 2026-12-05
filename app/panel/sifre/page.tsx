import Link from "next/link";
import { connection } from "next/server";
import { requireSession } from "@/lib/dal";
import { businesses } from "@/lib/business";
import { PanelHeader } from "../panel-header";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Şifre · Karşıla" };

export default async function PasswordPage() {
  await connection();
  const session = await requireSession();
  const businessId = session.businessId ?? businesses[0].id;
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <PanelHeader session={session} basePath="/panel" businessId={businessId} />
      <header className="mt-6 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Şifremi değiştir</h1>
          <p className="text-sm text-muted">Kullanıcı adı: {session.name}</p>
        </div>
        <Link href={`/panel?isletme=${businessId}`} className="text-sm underline">
          ← Panele dön
        </Link>
      </header>
      <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
        {session.isAdmin ? (
          <p className="text-sm text-muted">Yönetici şifresi sunucu ayarlarındadır (Vercel → PANEL_PASSWORD); buradan değiştirilemez.</p>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">Şifre değişince diğer cihazlardaki oturumlar kapanır; bu cihazda oturumunuz açık kalır.</p>
            <PasswordForm />
          </>
        )}
      </section>
    </main>
  );
}
