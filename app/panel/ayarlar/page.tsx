import Link from "next/link";
import { connection } from "next/server";
import { businesses, loadBusiness } from "@/lib/business";
import { getStore } from "@/lib/store";
import { verticals } from "@/lib/verticals";
import { resolvePanelBusiness } from "@/lib/dal";
import { PanelHeader } from "../panel-header";
import { instagramAppConfig } from "@/lib/instagram";
import { InstagramSection } from "./instagram-section";
import { SettingsForm } from "./settings-form";
import { applyGaragePresetAction, importArchiveAction } from "../actions";
import { ConfirmButton } from "../ui";

export const metadata = { title: "Ayarlar · Karşıla" };

export default async function SettingsPage(props: PageProps<"/panel/ayarlar">) {
  await connection();
  const { isletme, instagram, hazir, arsiv } = await props.searchParams;
  const { session, businessId } = await resolvePanelBusiness(isletme);
  const store = await getStore();
  const business = (await loadBusiness(store, businessId)) ?? businesses[0];
  const account = await store.getInstagramAccount(business.id);
  const now = new Date().getTime(); // connection() sonrası; sayfa her istekte sunucuda üretilir

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <PanelHeader session={session} basePath="/panel/ayarlar" businessId={business.id} />
      <header className="mt-6 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{business.name}</h1>
          <p className="text-sm text-muted">{verticals[business.type].label} · Ayarlar</p>
        </div>
        <Link href={`/panel?isletme=${business.id}`} className="text-sm underline">
          ← Panele dön
        </Link>
      </header>
      <div className="mb-8">
        <InstagramSection
          businessId={business.id}
          account={account}
          configured={!!instagramAppConfig()}
          result={typeof instagram === "string" ? instagram : undefined}
          now={now}
        />
      </div>
      {business.id === "garage-ankara" && (
        <section className="mb-8 rounded-xl border border-border bg-card p-4 text-sm sm:p-6">
          <h2 className="text-lg font-semibold">Garage hazır ayarı</h2>
          <p className="mt-1 text-muted">
            Süre tablosunu (bekleme aralıklarıyla), uzmanları (Bayram, Okan, Kadir, Aleyna, Dila), adresi, aynı anda 8 müşteri
            sınırını ve DM&apos;den randevuya satış kurallarını uygular. Var olan hizmetlerin fiyatları ve adları korunur.
          </p>
          {typeof hazir === "string" && <p role="status" className="mt-2 rounded-lg bg-bubble-out px-3 py-2">{hazir.slice(0, 600)}</p>}
          {(() => {
            const without = business.services.filter((x) => !x.profiles?.length);
            return without.length > 0 && business.services.some((x) => x.profiles?.length) ? (
              <p className="mt-2 text-muted">
                Süre şablonu olmayan hizmetler (baştan sona dolu sayılır; aşağıdan şablon ekleyebilir ya da silebilirsiniz):{" "}
                {without.map((x) => x.name).join(", ")}
              </p>
            ) : null;
          })()}
          <form action={applyGaragePresetAction} className="mt-3">
            <input type="hidden" name="businessId" value={business.id} />
            <ConfirmButton
              message="Garage hazır ayarı uygulansın mı? Süre şablonları, uzmanlar, adres, çalışma saatleri, kapasite ve konuşma kuralları güncellenir; sitedeki fiyat listesinde olan hizmetlerin fiyatı oradan yazılır, diğer fiyatlar korunur."
              className="btn btn-sm"
            >
              Hazır ayarı uygula
            </ConfirmButton>
          </form>
        </section>
      )}
      {session.isAdmin && (
        <section className="mb-8 rounded-xl border border-border bg-card p-4 text-sm sm:p-6">
          <h2 className="text-lg font-semibold">Eski randevu kayıtlarını içe aktar</h2>
          <p className="mt-1 text-muted">
            Yalnızca yönetici. JSON dosyası: geçmiş ziyaretler müşteri geçmişine (takvim, ciro ve mesajları etkilemez), önümüzdeki
            randevular &ldquo;teyit gerekli&rdquo; notuyla takvime girer. Müşterilere mesaj gitmez; aynı dosya iki kez yüklenirse çift kayıt oluşmaz.
          </p>
          {typeof arsiv === "string" && <p role="status" className="mt-2 rounded-lg bg-bubble-out px-3 py-2">{arsiv.slice(0, 800)}</p>}
          <form action={importArchiveAction} className="mt-3 flex flex-wrap items-center gap-2">
            <input type="hidden" name="businessId" value={business.id} />
            <input type="file" name="file" accept="application/json,.json" required className="text-sm" />
            <button className="btn btn-sm">İçe aktar</button>
          </form>
        </section>
      )}
      {/* key: işletme değişince form durumu sıfırlansın */}
      <SettingsForm key={`${business.id}-${business.services.length}-${business.staff.length}-${typeof hazir === "string" ? hazir.length : 0}`} initial={business} />
    </main>
  );
}
