import Link from "next/link";
import { connection } from "next/server";
import { businesses, loadBusiness, photoQuotePolicy } from "@/lib/business";
import { MIN_EXAMPLES } from "@/lib/photo-quote";
import { resolvePanelBusiness } from "@/lib/dal";
import { getStore, type PriceExample } from "@/lib/store";
import { PanelHeader } from "../panel-header";
import { cleanImportedExamples, deleteExample, deleteStyle, setExampleIncluded, setExamplePrice, setStyleIncluded } from "./actions";
import { pickStyleExamples } from "@/lib/style-examples";
import { buildQualityReport } from "@/lib/import-quality";
import { ImportChats } from "./import-chats";
import { ImportScreenshots } from "./import-screenshots";

export const metadata = { title: "Geçmiş yazışmalar · Karşıla" };
// Ekran görüntüsü okuma (görsel model) birkaç ekran için onlarca saniye sürebilir.
export const maxDuration = 120;

const dateFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", year: "numeric" });

// Salonun geçmiş yazışmalarından çıkan "fotoğraf → verilen fiyat" örnekleri. Asistan bunları
// fotoğrafla fiyat sorulduğunda o salonun fiyat mantığını öğrenmek için kullanacak.
export default async function ExamplesPage(props: PageProps<"/panel/ornekler">) {
  await connection();
  const { isletme, hata, temizlendi } = await props.searchParams;
  const [cleanedCount, removedCount, pricedCount] = typeof temizlendi === "string" ? temizlendi.split("-").map(Number) : [];
  const store = await getStore();
  const { session, businessId } = await resolvePanelBusiness(isletme);
  const business = (await loadBusiness(store, businessId)) ?? businesses[0];
  const [examples, styles] = await Promise.all([store.listPriceExamples(business.id), store.listStyleExamples(business.id)]);
  const usedStyles = new Set(pickStyleExamples(styles).map((e) => e.staffReply));

  const missing = examples.filter((e) => e.included && e.priceMin === undefined);
  const ready = examples.filter((e) => e.included && e.priceMin !== undefined);
  const excluded = examples.filter((e) => !e.included);
  const q = buildQualityReport(examples, styles);
  const tlf = new Intl.NumberFormat("tr-TR");

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <PanelHeader session={session} basePath="/panel/ornekler" businessId={business.id} />
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Geçmiş yazışmalar</h1>
          <p className="text-sm text-muted">{business.name}</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href={`/panel/ornekler/sinav?isletme=${business.id}`} className="underline">
            Fiyat sınavı
          </Link>
          <Link href={`/panel?isletme=${business.id}`} className="underline">
            ← Panele dön
          </Link>
        </div>
      </header>

      <p className="mt-4 max-w-3xl text-sm text-muted">
        Eski WhatsApp ve Instagram yazışmalarınızı yükleyin; asistan iki şey öğrenir: <b>nasıl konuştuğunuzu</b> (hitap,
        ton, hizmetlere verdiğiniz adlar) ve <b>fotoğrafa göre nasıl fiyat verdiğinizi</b>. Ad, numara, fiyat ve saatler
        gizlenir; örnekler sadece bu işletmenin asistanında kullanılır.
      </p>
      <p className="mt-2 max-w-3xl text-sm">
        {photoQuotePolicy(business) === "examples" ? (
          <>Asistan şu an fotoğrafla fiyat sorulduğunda bu örneklere göre ön fiyat veriyor.</>
        ) : ready.length >= MIN_EXAMPLES ? (
          <>
            Asistan henüz bu örnekleri kullanmıyor. Önce{" "}
            <Link href={`/panel/ornekler/sinav?isletme=${business.id}`} className="underline">
              sınav
            </Link>{" "}
            yapıp ne kadar tutarlı olduğunu görün, sonra Ayarlar’dan açın.
          </>
        ) : (
          <>Asistanın örneklerden fiyat verebilmesi için en az {MIN_EXAMPLES} fiyatlı örnek gerekir.</>
        )}
      </p>

      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <ImportChats businessId={business.id} />
        <ImportScreenshots businessId={business.id} />
      </section>

      {hata === "fiyat" && (
        <p role="alert" className="mt-4 text-sm text-danger">
          Fiyat anlaşılamadı. Rakamla yazın, ör. “4.000 TL” veya “3.000–4.000 TL”.
        </p>
      )}
      {(examples.length > 0 || styles.length > 0) && (
        <section className="mt-8 rounded-xl border border-border bg-card p-4 text-sm" aria-label="Kalite özeti">
          <h2 className="font-semibold">Kalite özeti</h2>
          {cleanedCount !== undefined && (
            <p role="status" className="mt-2 text-ok">
              Temizlendi: {cleanedCount} örnekten otomatik mesaj satırları silindi, {removedCount} boş örnek kaldırıldı,
              {" "}{pricedCount} örnekte fiyat yeniden bulundu.
            </p>
          )}
          {q.boilerplate > 0 && (
            <form action={cleanImportedExamples} className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-bubble-out px-3 py-2">
              <input type="hidden" name="businessId" value={business.id} />
              <span>
                <b>{q.boilerplate}</b> örnekte otomatik karşılama / KVKK mesajı var (&ldquo;…iletişime geçtiğiniz için teşekkür
                ederiz…&rdquo;). Asistan bunu taklit etmesin diye silin.
              </span>
              <button className="btn btn-sm">Otomatik mesajları temizle</button>
            </form>
          )}
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted">Fotoğrafla fiyat örnekleri</p>
              <p>
                {q.price.total} örnek · {q.price.priced} fiyatlı · {q.price.missing} fiyatı eksik · {q.price.excluded} hariç
              </p>
              {q.price.median !== undefined && (
                <p className="text-muted">
                  Fiyatlar: en düşük {tlf.format(q.price.min!)} · ortanca {tlf.format(q.price.median)} · en yüksek{" "}
                  {tlf.format(q.price.max!)} TL
                </p>
              )}
              <p className="text-muted">{q.price.multiPhoto} örnekte birden fazla fotoğraf</p>
            </div>
            <div>
              <p className="text-xs text-muted">Üslup örnekleri</p>
              <p>
                {q.style.total} örnek · {q.style.included} dahil · ortalama cevap {q.style.avgReply} karakter
              </p>
              <p className="text-muted">
                Emoji: {q.style.included ? Math.round((100 * q.style.withEmoji) / q.style.included) : 0}% cevapta
              </p>
              {q.style.topAddress.length > 0 && (
                <p className="text-muted">Hitap: {q.style.topAddress.map((a) => `${a.word} (${a.count})`).join(", ")}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted">Kontrol edilmesi gerekenler ({q.issues.length})</p>
              {q.issues.length === 0 ? (
                <p className="text-ok">Belirgin sorun yok.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {q.issues.map((i, k) => (
                    <li key={k}>
                      <span className="text-danger">{i.kind}:</span> <span className="text-muted">{i.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      <dl className="mt-8 flex flex-wrap gap-8 text-sm">
        <Stat label="Kullanıma hazır" value={ready.length} />
        <Stat label="Fiyatı eksik" value={missing.length} highlight={missing.length > 0} />
        <Stat label="Hariç tutulan" value={excluded.length} />
      </dl>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">
          Üslup örnekleri <span className="text-muted">({styles.length})</span>
        </h2>
        <p className="text-sm text-muted">
          Asistan cevap yazarken bunlardan en fazla 25 tanesine bakar (yeşil işaretliler). Tarzınıza uymayanları hariç
          tutun ya da silin.
        </p>
        {styles.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Henüz yok. Yukarıdan yazışma yükleyince otomatik çıkar.</p>
        ) : (
          <details className="mt-3 rounded-xl border border-border bg-card">
            <summary className="cursor-pointer px-4 py-2.5 text-sm">Listeyi göster</summary>
            <ul className="divide-y divide-border">
              {styles.slice(0, 200).map((s) => (
                <li key={s.id} className={`grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[1fr_1fr_auto] sm:gap-4 ${s.included ? "" : "opacity-50"}`}>
                  <p className="whitespace-pre-wrap text-muted">{s.customerText}</p>
                  <p className="whitespace-pre-wrap">
                    {usedStyles.has(s.staffReply) && s.included && <span className="mr-1 text-ok" title="Asistan bu örneğe bakıyor">●</span>}
                    {s.staffReply}
                  </p>
                  <div className="flex gap-3 text-xs">
                    <form action={setStyleIncluded}>
                      <input type="hidden" name="businessId" value={business.id} />
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="included" value={s.included ? "false" : "true"} />
                      <button className="underline">{s.included ? "Hariç tut" : "Dahil et"}</button>
                    </form>
                    <form action={deleteStyle}>
                      <input type="hidden" name="businessId" value={business.id} />
                      <input type="hidden" name="id" value={s.id} />
                      <button className="text-danger hover:underline">Sil</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
            {styles.length > 200 && <p className="px-4 py-2 text-xs text-muted">İlk 200 gösteriliyor.</p>}
          </details>
        )}
      </section>

      <h2 className="mt-10 text-lg font-semibold">Fotoğrafla fiyat örnekleri</h2>
      {examples.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Henüz örnek yok.</p>
      ) : (
        <>
          {missing.length > 0 && (
            <ExampleGroup
              title="Fiyatı bulunamayanlar"
              hint="Salonun cevabında fiyat okunamadı. Fiyatı yazın ya da örneği hariç tutun."
              examples={missing}
              businessId={business.id}
            />
          )}
          <ExampleGroup title="Örnekler" examples={ready} businessId={business.id} />
          {excluded.length > 0 && <ExampleGroup title="Hariç tutulanlar" examples={excluded} businessId={business.id} />}
        </>
      )}
    </main>
  );
}

function Stat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-display text-3xl font-semibold leading-none ${highlight ? "text-accent" : ""}`}>{value}</dd>
    </div>
  );
}

function ExampleGroup({
  title,
  hint,
  examples,
  businessId,
}: {
  title: string;
  hint?: string;
  examples: PriceExample[];
  businessId: string;
}) {
  if (examples.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">
        {title} <span className="text-muted">({examples.length})</span>
      </h2>
      {hint && <p className="text-sm text-muted">{hint}</p>}
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {examples.map((e) => (
          <ExampleCard key={e.id} example={e} businessId={businessId} />
        ))}
      </div>
    </section>
  );
}

function ExampleCard({ example: e, businessId }: { example: PriceExample; businessId: string }) {
  return (
    <article id={e.id} className={`flex flex-col rounded-xl border border-border bg-card ${e.included ? "" : "opacity-60"}`}>
      <div className="flex gap-1 p-2">
        {e.mediaIds.map((id) => (
          <a key={id} href={`/api/media/${id}`} target="_blank" rel="noopener noreferrer" className="flex-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- yetki kontrollü kullanıcı görseli */}
            <img src={`/api/media/${id}`} alt="Müşterinin gönderdiği saç fotoğrafı" loading="lazy" className="h-40 w-full rounded-lg object-cover" />
          </a>
        ))}
      </div>
      <div className="flex-1 space-y-2 px-3 pb-3 text-sm">
        {e.customerText && (
          <p className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-bubble-in px-2.5 py-1.5">{e.customerText}</p>
        )}
        <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-bubble-out px-2.5 py-1.5">{e.staffReply}</p>
        <p className="text-xs text-muted">{dateFmt.format(new Date(e.saidAt))}</p>
      </div>
      <footer className="space-y-2 border-t border-border px-3 py-2.5">
        <form action={setExamplePrice} className="flex items-center gap-2">
          <input type="hidden" name="businessId" value={businessId} />
          <input type="hidden" name="id" value={e.id} />
          <input
            name="price"
            defaultValue={e.priceText && e.priceMin !== undefined ? formatPrice(e) : ""}
            placeholder="Fiyat, ör. 4.000 TL"
            aria-label="Verilen fiyat"
            className="field flex-1 py-1.5 text-sm"
          />
          <button className="btn btn-line btn-sm">Kaydet</button>
        </form>
        <div className="flex justify-between text-xs">
          <form action={setExampleIncluded}>
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="id" value={e.id} />
            <input type="hidden" name="included" value={e.included ? "false" : "true"} />
            <button className="underline">{e.included ? "Hariç tut" : "Tekrar dahil et"}</button>
          </form>
          <form action={deleteExample}>
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="id" value={e.id} />
            <button className="text-danger hover:underline">Sil</button>
          </form>
        </div>
      </footer>
    </article>
  );
}

const tl = new Intl.NumberFormat("tr-TR");
function formatPrice(e: PriceExample) {
  return e.priceMin === e.priceMax ? `${tl.format(e.priceMin!)} TL` : `${tl.format(e.priceMin!)}–${tl.format(e.priceMax!)} TL`;
}
