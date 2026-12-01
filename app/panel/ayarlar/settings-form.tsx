"use client";

import { useActionState, useState } from "react";
import type { Business, Service, Staff, Weekday, WorkingHours } from "@/lib/business";
import { slugify } from "@/lib/business-schema";
import { applyDiscount, describePrice, normalizePriceText } from "@/lib/price-text";
import { parsePattern, totalMinutes } from "@/lib/schedule";
import { mergeServices, type ExtractedService } from "@/lib/service-merge";
import { saveBusinessSettings, type SettingsState } from "../actions";
import { PriceListImport } from "./price-list-import";

// Haftanın Pazartesi'den başlayan sırası (0 = Pazar).
const DAYS: { day: Weekday; label: string }[] = [
  { day: 1, label: "Pazartesi" },
  { day: 2, label: "Salı" },
  { day: 3, label: "Çarşamba" },
  { day: 4, label: "Perşembe" },
  { day: 5, label: "Cuma" },
  { day: 6, label: "Cumartesi" },
  { day: 0, label: "Pazar" },
];

const input =
  "field";
const smallButton = "btn btn-line btn-sm";
const removeButton = "btn btn-line btn-sm w-fit shrink-0 justify-self-start border-danger text-danger";

export function SettingsForm({ initial }: { initial: Business }) {
  const [b, setB] = useState<Business>(initial);
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveBusinessSettings, null);
  const update = (patch: Partial<Business>) => setB((prev) => ({ ...prev, ...patch }));
  // Fotoğraftan gelen ve süresi tahmin edilen hizmetler; sahibi kontrol etsin diye işaretlenir.
  const [estimated, setEstimated] = useState<Set<string>>(new Set());

  // Fotoğraftan çıkarılan hizmetleri ekler. Yeni hizmetler bütün çalışanlara atanır (sahibi
  // istemediğini kaldırır); aynı adlı hizmetin sadece fiyatı güncellenir.
  const importServices = (extracted: ExtractedService[], replace: boolean): string => {
    const { services, addedIds, estimatedIds, updated, removed } = mergeServices(b.services, extracted, { replace });
    const remaining = new Set(services.map((s) => s.id));
    update({
      services,
      staff: b.staff.map((p) => ({
        ...p,
        serviceIds: [...p.serviceIds.filter((id) => remaining.has(id)), ...addedIds],
        ...(p.prices && { prices: Object.fromEntries(Object.entries(p.prices).filter(([id]) => remaining.has(id))) }),
      })),
    });
    setEstimated(new Set(estimatedIds));
    const added = addedIds.length;
    const parts = [
      added > 0 && `${added} hizmet eklendi`,
      updated > 0 && `${updated} fiyat güncellendi`,
      removed > 0 && `${removed} eski hizmet çıkarıldı`,
    ].filter(Boolean);
    if (parts.length === 0) return "Listedeki hizmetler zaten kayıtlı, değişiklik yok.";
    return `${parts.join(", ")}. Sarı işaretli süreler tahmini; kontrol edip sayfanın altından kaydedin.`;
  };

  const setService = (i: number, patch: Partial<Service>) =>
    update({ services: b.services.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const addService = () => {
    const taken = new Set(b.services.map((s) => s.id));
    const id = slugify("yeni-hizmet", taken);
    update({ services: [...b.services, { id, name: "", description: "", durationMinutes: 30, priceInfo: "" }] });
  };
  const removeService = (i: number) => {
    const removed = b.services[i].id;
    update({
      services: b.services.filter((_, j) => j !== i),
      staff: b.staff.map((p) => ({ ...p, serviceIds: p.serviceIds.filter((id) => id !== removed) })),
    });
  };

  const setStaff = (i: number, patch: Partial<Staff>) =>
    update({ staff: b.staff.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const addStaff = () => {
    const id = slugify("calisan", new Set(b.staff.map((p) => p.id)));
    update({ staff: [...b.staff, { id, name: "", serviceIds: b.services.map((s) => s.id) }] });
  };

  // Yeni eklenen hizmet ve çalışanlara, adları yazıldıktan sonra okunur bir kimlik verilir.
  // Var olan kimlikler değişmez; geçmiş randevular onlara bağlı.
  const withReadableIds = (): Business => {
    const originalServiceIds = new Set(initial.services.map((s) => s.id));
    const serviceIdMap = new Map<string, string>();
    const takenServices = new Set(b.services.filter((s) => originalServiceIds.has(s.id)).map((s) => s.id));
    const services = b.services.map((raw) => {
      // Şablon kutusundaki boş parçalar ("D30 / ") atılır; hiç kalmazsa şablon yok.
      const profiles = (raw.profiles ?? []).map((p) => p.trim()).filter(Boolean);
      const s = { ...raw, profiles: profiles.length > 0 ? profiles : undefined };
      if (originalServiceIds.has(s.id) || !s.name.trim()) return s;
      const id = slugify(s.name, takenServices);
      takenServices.add(id);
      serviceIdMap.set(s.id, id);
      return { ...s, id, priceInfo: normalizePriceText(s.priceInfo) };
    });
    const originalStaffIds = new Set(initial.staff.map((p) => p.id));
    const takenStaff = new Set(b.staff.filter((p) => originalStaffIds.has(p.id)).map((p) => p.id));
    const staff = b.staff.map((p) => {
      const serviceIds = p.serviceIds.map((id) => serviceIdMap.get(id) ?? id);
      // Sadece yaptığı hizmetlerin dolu fiyatları kalır; boş alan genel fiyat demek.
      const priceEntries = Object.entries(p.prices ?? {})
        .map(([sid, price]) => [serviceIdMap.get(sid) ?? sid, normalizePriceText(price)] as const)
        .filter(([sid, price]) => price && serviceIds.includes(sid));
      const person: Staff = { ...p, serviceIds, prices: Object.fromEntries(priceEntries) };
      if (priceEntries.length === 0) delete person.prices;
      if (originalStaffIds.has(p.id) || !p.name.trim()) return person;
      const id = slugify(p.name, takenStaff);
      takenStaff.add(id);
      return { ...person, id };
    });
    const policies = b.policies.map((p) => p.trim()).filter(Boolean);
    return { ...b, services, staff, policies };
  };

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="payload" value={JSON.stringify(withReadableIds())} />

      <Section title="Genel bilgiler">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="İşletme adı">
            <input className={input} value={b.name} onChange={(e) => update({ name: e.target.value })} />
          </Field>
          <Field label="Şehir">
            <input className={input} value={b.city} onChange={(e) => update({ city: e.target.value })} />
          </Field>
          <Field label="Adres" wide>
            <input className={input} value={b.address} onChange={(e) => update({ address: e.target.value })} />
          </Field>
          <Field label="Harita bağlantısı (isteğe bağlı)" wide>
            <input
              className={input}
              value={b.mapsUrl ?? ""}
              placeholder="https://maps.google.com/..."
              onChange={(e) => update({ mapsUrl: e.target.value })}
            />
          </Field>
          <Field label="Sizi bekleyen konuşma olunca haber verilecek WhatsApp numarası (isteğe bağlı)" wide>
            <input
              className={input}
              inputMode="tel"
              value={b.notifyPhone ?? ""}
              placeholder="05xx xxx xx xx"
              onChange={(e) => update({ notifyPhone: e.target.value })}
            />
            <span className="mt-1 block text-[13px] text-muted">
              Asistan bir müşteriyi size bıraktığında bu numaraya kısa bir WhatsApp mesajı gelir.
            </span>
          </Field>
          <Field label="Salonda aynı anda en fazla müşteri (boş: sınır yok)">
            <input
              className={input}
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={b.maxConcurrentCustomers ?? ""}
              onChange={(e) => update({ maxConcurrentCustomers: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : undefined })}
            />
            <span className="mt-1 block text-[13px] text-muted">Boya bekleyen müşteriler de sayılır; dolu saatlere asistan randevu vermez.</span>
          </Field>
          <Field label="Yanıt verilen diller (virgülle)">
            <input
              className={input}
              value={b.languages.join(", ")}
              onChange={(e) =>
                update({
                  languages: e.target.value
                    .split(",")
                    .map((l) => l.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
          <Field label="Randevu aralığı">
            <select
              className={input}
              value={b.slotMinutes}
              onChange={(e) => update({ slotMinutes: Number(e.target.value) })}
            >
              {[10, 15, 20, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} dakikada bir
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Kampanya">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tüm hizmetlerde indirim (%)">
            <input
              className={input}
              type="number"
              inputMode="numeric"
              min={0}
              max={90}
              value={b.campaign?.percent ?? ""}
              placeholder="Kampanya yok"
              onChange={(e) => {
                const percent = Number(e.target.value);
                update({ campaign: e.target.value && percent > 0 ? { ...b.campaign, percent: Math.min(90, Math.round(percent)) } : undefined });
              }}
            />
          </Field>
          <Field label="Kampanya bitişi (isteğe bağlı, o gün dahil)">
            <input
              className={input}
              type="date"
              lang="tr"
              disabled={!b.campaign}
              value={b.campaign?.until ?? ""}
              onChange={(e) => b.campaign && update({ campaign: { ...b.campaign, until: e.target.value || undefined } })}
            />
          </Field>
        </div>
        <p className="mt-2 text-[13px] text-muted">
          {b.campaign && b.services.some((x) => /\d/.test(x.priceInfo))
            ? (() => {
                const sample = b.services.find((x) => /\d/.test(x.priceInfo))!;
                return `Asistan böyle söyler: ${sample.name} ${sample.priceInfo} yerine kampanyayla %${b.campaign.percent} indirimli: ${applyDiscount(sample.priceInfo, b.campaign.percent)}. Kampanyayı bitirmek için oranı silin.`;
              })()
            : "Oran yazdığınızda asistan tüm fiyatları eski ve indirimli fiyatla birlikte söyler. Boş bırakırsanız kampanya yok."}
        </p>
      </Section>

      <Section title="İlk mesaj: KVKK bilgilendirmesi">
        <Field label="Müşteri ilk kez yazdığında gönderilecek metin (isteğe bağlı)" wide>
          <textarea
            className={`${input} min-h-28`}
            maxLength={1000}
            value={b.welcomeNotice ?? ""}
            placeholder="Kişisel verileriniz 6698 sayılı KVKK kapsamında randevu işlemleri için işlenmektedir. Ayrıntılı bilgi: ..."
            onChange={(e) => update({ welcomeNotice: e.target.value })}
          />
          <span className="mt-1 block text-[13px] text-muted">
            Metnin altına &ldquo;Randevu sonrası bilgilendirme, yorum ve kampanya mesajları almak ister misiniz?&rdquo; sorusu
            &ldquo;Evet, isterim / Hayır, istemem&rdquo; düğmeleriyle eklenir. Google yorum isteği yalnızca &ldquo;Evet&rdquo; diyenlere gider.
          </span>
        </Field>
      </Section>

      <Section title="Google yorumu">
        <Field label="Google yorum bağlantısı (isteğe bağlı)" wide>
          <input
            className={input}
            value={b.googleReviewUrl ?? ""}
            placeholder="https://g.page/r/.../review"
            onChange={(e) => update({ googleReviewUrl: e.target.value })}
          />
          <span className="mt-1 block text-[13px] text-muted">
            Girilirse randevunun ertesi günü müşteriye WhatsApp&apos;tan yorum bırakması rica edilir. Bağlantıyı Google İşletme Profili &rarr; &ldquo;Yorum iste&rdquo; bölümünden alabilirsiniz.
          </span>
        </Field>
      </Section>

      <Section title="Çalışma saatleri">
        <HoursEditor hours={b.workingHours} onChange={(workingHours) => update({ workingHours })} />
      </Section>

      <Section
        title="Hizmetler ve fiyatlar"
        hint="Asistan fiyat sorulduğunda sadece buraya yazdığınız fiyat bilgisini söyler."
      >
        <div className="space-y-3">
          <PriceListImport businessId={b.id} existingNames={b.services.map((s) => s.name)} onImported={importServices} />
          {b.services.map((s, i) => (
            <div key={s.id} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[2fr_1fr_2fr_auto]">
              <input
                className={input}
                placeholder="Hizmet adı"
                aria-label="Hizmet adı"
                value={s.name}
                onChange={(e) => setService(i, { name: e.target.value })}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="number"
                  min={5}
                  max={600}
                  step={5}
                  className={`${input} ${estimated.has(s.id) ? "bg-highlight" : ""}`}
                  aria-label="Süre (dakika)"
                  title={estimated.has(s.id) ? "Tahmini süre, kontrol edin" : undefined}
                  value={s.durationMinutes}
                  disabled={(s.profiles ?? []).some((p) => !!parsePattern(p))}
                  onChange={(e) => {
                    setService(i, { durationMinutes: Number(e.target.value) });
                    setEstimated((prev) => {
                      const next = new Set(prev);
                      next.delete(s.id);
                      return next;
                    });
                  }}
                />
                <span className="text-muted">dk</span>
              </label>
              <PriceInput
                value={s.priceInfo}
                placeholder="Fiyat: 1.500 TL · 900–1.200 TL · Kısa 1.500, Uzun 2.500"
                ariaLabel="Fiyat"
                onChange={(v) => setService(i, { priceInfo: v })}
              />
              <button type="button" className={removeButton} onClick={() => removeService(i)}>
                Sil
              </button>
              <input
                className={`${input} sm:col-span-4`}
                placeholder="Kısa açıklama (asistan müşteriye anlatırken kullanır)"
                aria-label="Açıklama"
                value={s.description}
                onChange={(e) => setService(i, { description: e.target.value })}
              />
              <div className="sm:col-span-4">
                <input
                  className={`${input} w-full font-mono text-[13px]`}
                  placeholder="Süre şablonu (isteğe bağlı): D30 A30 D30 · kısa ve uzun için: D35 A20 D35 / D50 A20 D50"
                  aria-label="Süre şablonu"
                  value={(s.profiles ?? []).join(" / ")}
                  onChange={(e) => {
                    const profiles = e.target.value.split("/").map((p) => p.trimStart());
                    const valid = profiles.map((p) => parsePattern(p)).filter((p): p is NonNullable<typeof p> => !!p);
                    setService(i, {
                      profiles: e.target.value.trim() ? profiles : undefined,
                      ...(valid.length > 0 ? { durationMinutes: Math.max(...valid.map(totalMinutes)) } : {}),
                    });
                  }}
                />
                <ProfilePreview profiles={s.profiles} />
              </div>
            </div>
          ))}
          <button type="button" className={smallButton} onClick={addService}>
            + Hizmet ekle
          </button>
        </div>
      </Section>

      {b.type !== "dental_clinic" && (
        <Section
          title="Müşteri fotoğraf gönderip fiyat sorarsa"
          hint="Ör. saçının fotoğrafını atıp “bu boya kaç para olur?” diye sorduğunda."
        >
          <div className="space-y-2 text-sm">
            {(
              [
                ["staff", "Fotoğraf bize gelsin, fiyatı biz yazalım", "Asistan fotoğrafın iletildiğini söyler; konuşma panelde sizi bekler."],
                ["assistant", "Asistan ön fiyat versin", "Fotoğrafa bakıp listenizdeki kademelerden (kısa, orta, uzun gibi) ön fiyat söyler; kesin fiyatın salonda belirleneceğini belirtir."],
                ["examples", "Asistan geçmiş örneklerinize göre ön fiyat versin", "Fotoğrafla fiyat örnekleri sayfasına yüklediğiniz eski yazışmalardaki fotoğraf–fiyat örneklerine bakar. En az 10 fiyatlı örnek gerekir; benzer örnek bulamazsa fotoğrafı size iletir."],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className="flex gap-3 rounded-lg border border-border p-3">
                <input
                  type="radio"
                  name="photoQuotes"
                  className="mt-1"
                  checked={(b.photoQuotes ?? "staff") === value}
                  onChange={() => update({ photoQuotes: value })}
                />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-[13px] text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Çalışanlar"
        hint="Müşteri belirli bir kişiyi isteyebilir. Hiç çalışan eklemezseniz aynı saate tek randevu verilir."
      >
        <div className="space-y-3">
          {b.staff.map((p, i) => (
            <div key={p.id} className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex gap-2">
                <input
                  className={input}
                  placeholder="Ad"
                  aria-label="Çalışan adı"
                  value={p.name}
                  onChange={(e) => setStaff(i, { name: e.target.value })}
                />
                <button
                  type="button"
                  className={removeButton}
                  onClick={() => update({ staff: b.staff.filter((_, j) => j !== i) })}
                >
                  Sil
                </button>
              </div>
              <fieldset>
                <legend className="mb-1 text-xs text-muted">Yaptığı hizmetler</legend>
                <div className="flex flex-wrap gap-2">
                  {b.services.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 rounded-sm border border-border px-2.5 py-1 text-xs">
                      <input
                        type="checkbox"
                        checked={p.serviceIds.includes(s.id)}
                        onChange={(e) =>
                          setStaff(i, {
                            serviceIds: e.target.checked
                              ? [...p.serviceIds, s.id]
                              : p.serviceIds.filter((id) => id !== s.id),
                          })
                        }
                      />
                      {s.name || "(adsız hizmet)"}
                    </label>
                  ))}
                </div>
              </fieldset>
              {p.serviceIds.length > 0 && (
                <fieldset>
                  <legend className="mb-1 text-xs text-muted">
                    Bu çalışanın fiyatları (boş bırakırsanız hizmetin genel fiyatı geçerli)
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {b.services
                      .filter((s) => p.serviceIds.includes(s.id))
                      .map((s) => (
                        <label key={s.id} className="flex items-center gap-2 text-xs">
                          <span className="w-28 shrink-0 truncate">{s.name || "(adsız hizmet)"}</span>
                          <PriceInput
                            value={p.prices?.[s.id] ?? ""}
                            placeholder={s.priceInfo ? `Genel: ${s.priceInfo}` : "Fiyat"}
                            ariaLabel={`${p.name || "Çalışan"} için ${s.name} fiyatı`}
                            compact
                            onChange={(v) => setStaff(i, { prices: { ...p.prices, [s.id]: v } })}
                          />
                        </label>
                      ))}
                  </div>
                </fieldset>
              )}
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={Boolean(p.workingHours)}
                  onChange={(e) =>
                    setStaff(i, { workingHours: e.target.checked ? structuredClone(b.workingHours) : undefined })
                  }
                />
                İşletmeden farklı saatlerde çalışıyor
              </label>
              {p.workingHours && (
                <HoursEditor hours={p.workingHours} onChange={(workingHours) => setStaff(i, { workingHours })} />
              )}
            </div>
          ))}
          <button type="button" className={smallButton} onClick={addStaff}>
            + Çalışan ekle
          </button>
        </div>
      </Section>

      <Section title="Sık sorulan sorular" hint="Otopark, ödeme seçenekleri, iptal gibi sorulara verilecek yanıtlar.">
        <div className="space-y-3">
          {b.faq.map((f, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-border p-3">
              <div className="flex gap-2">
                <input
                  className={input}
                  placeholder="Soru"
                  aria-label="Soru"
                  value={f.q}
                  onChange={(e) => update({ faq: b.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })}
                />
                <button
                  type="button"
                  className={removeButton}
                  onClick={() => update({ faq: b.faq.filter((_, j) => j !== i) })}
                >
                  Sil
                </button>
              </div>
              <textarea
                className={input}
                rows={2}
                placeholder="Yanıt"
                aria-label="Yanıt"
                value={f.a}
                onChange={(e) => update({ faq: b.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })}
              />
            </div>
          ))}
          <button type="button" className={smallButton} onClick={() => update({ faq: [...b.faq, { q: "", a: "" }] })}>
            + Soru ekle
          </button>
        </div>
      </Section>

      <Section title="Asistanın uyması gereken kurallar" hint="Her satır bir kural. Örn: İptaller en az 3 saat önce bildirilmeli.">
        <textarea
          className={input}
          rows={4}
          value={b.policies.join("\n")}
          onChange={(e) => update({ policies: e.target.value.split("\n") })}
          onBlur={() => update({ policies: b.policies.map((p) => p.trim()).filter(Boolean) })}
        />
      </Section>

      <Section
        title="Konuşma, satış ve süre kuralları"
        hint="Asistanın sizin gibi yazması için: yaklaşımınız, hazır mesajlarınız, süreyi belirleyen sorular. Fiyat ve saatler yine yukarıdaki listeden gelir."
      >
        <textarea
          className={`${input} w-full font-mono text-[13px]`}
          rows={14}
          maxLength={12000}
          value={b.playbook ?? ""}
          onChange={(e) => update({ playbook: e.target.value })}
        />
        <p className="mt-1 text-right text-[12px] text-muted">{(b.playbook ?? "").length} / 12.000</p>
      </Section>

      <Section
        title="Yanıtsız kalana takip mesajı"
        hint="Müşteri asistanın son mesajına yanıt vermezse yaklaşık 23 saat sonra bir kez gider ({isim} müşterinin adıyla değişir). Boş bırakırsanız takip gönderilmez."
      >
        <textarea
          className={`${input} w-full`}
          rows={3}
          maxLength={500}
          value={b.followUpMessage ?? ""}
          placeholder="{isim} merhaba, dün konuşmuştuk. Size uygun bir gün ayarlayalım mı?"
          onChange={(e) => update({ followUpMessage: e.target.value })}
        />
      </Section>

      <div className="sticky bottom-0 -mx-4 border-t border-border bg-background px-4 py-3 sm:mx-0 sm:rounded-xl sm:border">
        {state && (
          <div className={`mb-2 text-sm ${state.ok ? "text-ok" : "text-danger"}`} role="status">
            {state.message}
            {state.errors && (
              <ul className="mt-1 list-disc pl-5">
                {state.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button
          type="submit"
          disabled={pending}
          className="btn"
        >
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </button>
      </div>
    </form>
  );
}

// Süre şablonunun önizlemesi: her profilin toplam süresi ve uzmanın boşta kaldığı süre.
function ProfilePreview({ profiles }: { profiles?: string[] }) {
  const list = (profiles ?? []).map((p) => p.trim()).filter(Boolean);
  if (list.length === 0) {
    return <p className="mt-1 text-[12px] text-muted">Şablon yoksa uzman süre boyunca dolu sayılır. D: uzman meşgul, A: müşteri bekliyor (araya randevu alınabilir).</p>;
  }
  return (
    <ul className="mt-1 text-[12px]">
      {list.map((p, i) => {
        const seg = parsePattern(p);
        if (!seg) return <li key={i} className="text-danger">&ldquo;{p}&rdquo; geçersiz: D ve A ile dakika yazın, D ile başlayıp D ile bitsin (ör. D30 A30 D30).</li>;
        const free = seg.filter((x) => !x.busy).reduce((t, x) => t + x.minutes, 0);
        const label = list.length > 1 ? (i === 0 ? "Kısa" : i === list.length - 1 ? "Uzun" : "Ara") : "Süre";
        return (
          <li key={i} className="text-muted">
            {label}: {totalMinutes(seg)} dk{free > 0 ? ` · ${free} dk bekleme (araya randevu alınabilir)` : " · baştan sona dolu"}
          </li>
        );
      })}
    </ul>
  );
}

// Fiyat kutusu: yazarken "asistan ne diyecek" önizlemesi, odaktan çıkınca yazım düzeltme.
function PriceInput({
  value,
  placeholder,
  ariaLabel,
  compact,
  onChange,
}: {
  value: string;
  placeholder: string;
  ariaLabel: string;
  compact?: boolean;
  onChange: (value: string) => void;
}) {
  const preview = describePrice(value);
  const show = compact ? value.trim() && preview.kind === "price" && normalizePriceText(value) !== value.trim() : true;
  return (
    <div className="grid min-w-0 gap-1">
      <input
        className={input}
        placeholder={placeholder}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const fixed = normalizePriceText(value);
          if (fixed !== value) onChange(fixed);
        }}
      />
      {show && <span className={`text-[11px] ${preview.kind === "none" ? "text-muted" : "text-muted"}`}>{preview.text}</span>}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`grid gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}

function HoursEditor({ hours, onChange }: { hours: WorkingHours[]; onChange: (hours: WorkingHours[]) => void }) {
  const set = (day: Weekday, patch: Partial<WorkingHours> | null) => {
    const existing = hours.find((h) => h.day === day);
    if (patch === null) return onChange(hours.filter((h) => h.day !== day));
    if (!existing) return onChange([...hours, { day, open: "09:00", close: "18:00", ...patch }]);
    onChange(hours.map((h) => (h.day === day ? { ...h, ...patch } : h)));
  };
  return (
    <div className="divide-y divide-border">
      {DAYS.map(({ day, label }) => {
        const h = hours.find((x) => x.day === day);
        return (
          <div key={day} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <label className="flex w-32 items-center gap-2">
              <input type="checkbox" checked={Boolean(h)} onChange={(e) => set(day, e.target.checked ? {} : null)} />
              {label}
            </label>
            {h ? (
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  lang="tr"
                  className={`${input} w-32`}
                  aria-label={`${label} açılış`}
                  value={h.open}
                  onChange={(e) => set(day, { open: e.target.value })}
                />
                <span className="text-muted">–</span>
                <input
                  type="time"
                  lang="tr"
                  className={`${input} w-32`}
                  aria-label={`${label} kapanış`}
                  value={h.close}
                  onChange={(e) => set(day, { close: e.target.value })}
                />
              </div>
            ) : (
              <span className="text-muted">Kapalı</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
