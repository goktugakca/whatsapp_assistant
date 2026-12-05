import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { businesses, loadBusiness, priceFor, type Business } from "@/lib/business";
import { appUrl, toCard } from "@/lib/calendar";
import { feedToken } from "@/lib/calendar-feed";
import { getStore, type Appointment, type Conversation, type CustomerHistoryEntry, type Store } from "@/lib/store";
import { verticals } from "@/lib/verticals";
import { formatPattern, serviceProfiles } from "@/lib/schedule";
import { isDate, localDate, localMinutes, mondayOf, weekDays, addDays } from "@/lib/week";
import { resolvePanelBusiness } from "@/lib/dal";
import { PanelHeader } from "../panel-header";
import { cancelAppointmentAction, changeProfileAction, setPaidAction } from "../actions";
import { ManualAppointmentForm } from "./manual-appointment-form";
import { ConfirmButton, ScrollToColumn } from "../ui";

export const metadata = { title: "Takvim · Karşıla" };

const DAY_NAMES = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const HOUR_HEIGHT = 64; // px
// Kapalı saatler: çizgili sayfada kurşun kalemle taranmış gibi hafif gri.
const CLOSED_BG = "repeating-linear-gradient(135deg, color-mix(in srgb, var(--border) 45%, transparent) 0 2px, transparent 2px 8px)";
// Çalışan renkleri (açık ve koyu temada okunur).
const STAFF_COLORS = [
  "bg-[#2346b8]/12 border-[#2346b8] text-[#1a3388] dark:text-[#c9d7ff]", // tükenmez mavisi
  "bg-[#e8738a]/18 border-[#e8738a] text-[#8f2a40] dark:text-[#ffd0da]", // kenar pembesi
  "bg-[#2f7a4b]/15 border-[#2f7a4b] text-[#1d4d2f] dark:text-[#c5ebd2]", // yeşil kalem
  "bg-[#7a4bc2]/15 border-[#7a4bc2] text-[#46287a] dark:text-[#e0d0ff]", // mor kalem
  "bg-[#d98a1c]/18 border-[#d98a1c] text-[#6b4108] dark:text-[#f7ddb0]", // turuncu fosforlu
  "bg-[#1c2333]/10 border-[#1c2333] text-[#1c2333] dark:border-[#e6ebf7] dark:bg-[#e6ebf7]/10 dark:text-[#e6ebf7]", // kurşun kalem
];

const toHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const dayLabel = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const tl = new Intl.NumberFormat("tr-TR");
const fullDate = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" });
// Ücreti alınmış randevu: yeşil çerçeve.
const PAID_RING = "ring-2 ring-ok";
// Uzmanın boşta olduğu bekleme aralığı (ör. boya etki süresi): blok içinde açık taralı.
const WAIT_BG = "repeating-linear-gradient(45deg, color-mix(in srgb, var(--card) 70%, transparent) 0 3px, transparent 3px 7px)";

// Randevunun bekleme aralıkları: dolu dilimler arasındaki boşluklar (başlangıçtan dakika olarak).
function waitGaps(a: Appointment): { offset: number; minutes: number }[] {
  if (!a.busy || a.busy.length < 2) return [];
  const start = Date.parse(a.start);
  const gaps: { offset: number; minutes: number }[] = [];
  for (let i = 1; i < a.busy.length; i++) {
    const from = Date.parse(a.busy[i - 1].end);
    const to = Date.parse(a.busy[i].start);
    if (to > from) gaps.push({ offset: (from - start) / 60_000, minutes: (to - from) / 60_000 });
  }
  return gaps;
}
const CHANNEL_NAME = { whatsapp: "WhatsApp", instagram: "Instagram", demo: "Demo" } as const;

type CustomerDetail = {
  visits: number; // iptal edilmemiş geçmiş randevular (bu hariç)
  lastVisit?: string;
  upcoming: number;
  paidTotal: number;
  consent?: "pending" | "yes" | "no";
  lead?: Conversation["lead"];
  history: CustomerHistoryEntry[]; // Salonun eski kayıtları (arşivden)
};

async function customerDetail(store: Store, businessId: string, appointment: Appointment): Promise<CustomerDetail> {
  const now = Date.now();
  const all =
    appointment.contact && appointment.contact !== "—"
      ? (await store.listAppointments(businessId, {
          from: new Date(now - 2 * 365 * 86_400_000).toISOString(),
          to: new Date(now + 365 * 86_400_000).toISOString(),
        })).filter((a) => a.contact === appointment.contact && !a.cancelledAt && a.id !== appointment.id)
      : [];
  const past = all.filter((a) => Date.parse(a.start) < now).sort((a, b) => b.start.localeCompare(a.start));
  const conversation = appointment.channel
    ? await store.findConversation({ businessId, channel: appointment.channel, contact: appointment.contact })
    : await store.findConversation({ businessId, channel: "whatsapp", contact: appointment.contact });
  return {
    visits: past.length,
    lastVisit: past[0]?.start,
    upcoming: all.length - past.length,
    paidTotal: all.reduce((sum, a) => sum + (a.paidAmount ?? 0), 0) + (appointment.paidAmount ?? 0),
    consent: conversation?.marketingConsent,
    lead: conversation?.lead,
    history: /^\d{10,15}$/.test(appointment.contact) ? await store.listCustomerHistory(businessId, appointment.contact) : [],
  };
}

export default async function CalendarPage(props: PageProps<"/panel/takvim">) {
  await connection();
  const { isletme, hafta, calisan, mesaj, randevu } = await props.searchParams;
  const store = await getStore();
  const { session, businessId } = await resolvePanelBusiness(isletme);
  const business = (await loadBusiness(store, businessId)) ?? businesses[0];
  const offset = business.utcOffset;

  const today = localDate(new Date(), offset);
  const monday = mondayOf(isDate(hafta) ? hafta : today);
  const days = weekDays(monday);
  // Çalışan sekmeleri: "Hepsi" veya tek çalışan. Çok çalışanlı işletmede aynı saate birkaç
  // randevu düşünce ızgara karışır; 3'ten fazla çalışan varsa varsayılan ilk çalışandır.
  const selectedStaff = business.staff.find((s) => s.id === calisan);
  const staffView = selectedStaff ?? (calisan === "hepsi" || business.staff.length <= 3 ? undefined : business.staff[0]);
  const weekRange = {
    from: `${addDays(monday, -1)}T00:00:00${offset}`,
    to: `${addDays(monday, 8)}T00:00:00${offset}`,
  };
  const weekAppointments = (await store.listAppointments(business.id, weekRange)).filter((a) =>
    days.includes(localDate(a.start, offset)),
  );
  const appointments = staffView ? weekAppointments.filter((a) => a.staffId === staffView.id) : weekAppointments;

  // Izgara, haftanın en erken açılışından en geç kapanışına kadar (çalışan saatleri dahil).
  const allHours = [...business.workingHours, ...business.staff.flatMap((s) => s.workingHours ?? [])];
  const gridStart = Math.floor(Math.min(...allHours.map((h) => toMin(h.open)), 9 * 60) / 60) * 60;
  const gridEnd = Math.ceil(Math.max(...allHours.map((h) => toMin(h.close)), 18 * 60) / 60) * 60;
  const hours = Array.from({ length: (gridEnd - gridStart) / 60 }, (_, i) => gridStart + i * 60);

  const colorOf = (staffId?: string) =>
    STAFF_COLORS[Math.max(0, business.staff.findIndex((p) => p.id === staffId)) % STAFF_COLORS.length];
  // Seçili çalışanın (yoksa işletmenin) o gün çalıştığı aralık; ızgarada gri alan dışı.
  const hoursFor = staffView?.workingHours ?? business.workingHours;
  const openRange = (date: string) => hoursFor.find((h) => h.day === new Date(`${date}T00:00:00Z`).getUTCDay());
  const isOpen = (date: string) => !!openRange(date);

  const host = (await headers()).get("host");
  const base = appUrl() ?? (host ? `https://${host}` : "");
  const feedUrl = `${base}/api/takvim/${business.id}/${feedToken(business.id)}.ics`;
  const staffParam = staffView ? `&calisan=${staffView.id}` : business.staff.length > 3 ? "&calisan=hepsi" : "";
  const weekLink = (date: string) => `/panel/takvim?isletme=${business.id}&hafta=${date}${staffParam}`;
  const staffLink = (id: string) => `/panel/takvim?isletme=${business.id}&hafta=${monday}&calisan=${id}`;
  const countFor = (id?: string) => weekAppointments.filter((a) => (id ? a.staffId === id : true)).length;
  const detailLink = (id: string) => `${weekLink(monday)}&randevu=${id}#randevu-karti`;

  // Seçili randevunun müşteri kartı: müşteri bilgisi, geçmiş ziyaretler, ön fiyat, alınan ücret.
  const selected = typeof randevu === "string" ? weekAppointments.find((a) => a.id === randevu) : undefined;
  const detail = selected ? await customerDetail(store, business.id, selected) : undefined;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <PanelHeader session={session} basePath="/panel/takvim" businessId={business.id} />
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{business.name}</h1>
          <p className="text-sm text-muted">{verticals[business.type].label} · Takvim</p>
        </div>
        <nav className="flex items-center gap-2 text-sm">
          <Link href={weekLink(addDays(monday, -7))} className="btn btn-line btn-sm">
            ← Önceki
          </Link>
          <Link href={weekLink(mondayOf(today))} className="btn btn-line btn-sm">
            Bu hafta
          </Link>
          <Link href={weekLink(addDays(monday, 7))} className="btn btn-line btn-sm">
            Sonraki →
          </Link>
          <Link href={`/panel?isletme=${business.id}`} className="ml-2 underline">
            Panele dön
          </Link>
        </nav>
      </header>

      {business.staff.length > 0 && (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Çalışan">
          <Link href={staffLink("hepsi")} className={`tab ${staffView ? "" : "tab-active"}`} aria-current={staffView ? undefined : "page"}>
            Hepsi <span className="text-muted">({countFor()})</span>
          </Link>
          {business.staff.map((s) => (
            <Link
              key={s.id}
              href={staffLink(s.id)}
              className={`tab ${staffView?.id === s.id ? "tab-active" : ""}`}
              aria-current={staffView?.id === s.id ? "page" : undefined}
            >
              <span className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-sm border ${colorOf(s.id)}`} aria-hidden />
              {s.name} <span className="text-muted">({countFor(s.id)})</span>
            </Link>
          ))}
        </nav>
      )}

      {mesaj === "sure-dolu" && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-card px-4 py-2 text-sm text-danger">
          Süre değiştirilemedi: yeni süre başka bir randevuyla ya da salon kapasitesiyle çakışıyor.
        </p>
      )}
      {mesaj === "iptal" && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-card px-4 py-2 text-sm text-ok">
          Randevu iptal edildi; saat yeniden boşa çıktı.
        </p>
      )}
      {selected && detail && (
        <AppointmentDetail
          business={business}
          appointment={selected}
          detail={detail}
          closeHref={weekLink(monday)}
          back={`${weekLink(monday)}&randevu=${selected.id}`}
        />
      )}

      <p className="mt-4 text-xs text-muted sm:hidden">Takvimi sağa-sola kaydırarak diğer günleri görebilirsiniz.</p>
      <ScrollToColumn index={days.indexOf(today)} columns={7} className="mt-2 overflow-x-auto rounded-xl border border-border bg-card sm:mt-4">
        <div className="grid min-w-[760px]" style={{ gridTemplateColumns: `56px repeat(7, minmax(0, 1fr))` }}>
          <div />
          {days.map((d, i) => (
            <div
              key={d}
              className={`border-b border-l border-border px-2 py-2 text-center text-xs ${d === today ? "font-bold text-accent" : "text-muted"}`}
            >
              {DAY_NAMES[i]} {dayLabel.format(new Date(`${d}T00:00:00Z`))}
            </div>
          ))}

          <div className="relative" style={{ height: hours.length * HOUR_HEIGHT }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[10px] text-muted" style={{ top: i * HOUR_HEIGHT }}>
                {i > 0 ? toHm(h) : ""}
              </span>
            ))}
          </div>

          {days.map((d) => (
            <div
              key={d}
              className="relative border-l border-border"
              style={{ height: hours.length * HOUR_HEIGHT, background: isOpen(d) ? undefined : CLOSED_BG }}
            >
              {hours.map((h, i) => (
                <div key={h} className="absolute inset-x-0 border-t border-border/60" style={{ top: i * HOUR_HEIGHT }} />
              ))}
              {/* Açılıştan önce ve kapanıştan sonra gri: tek çalışan görünümünde onun kendi saatleri. */}
              {(() => {
                const r = openRange(d);
                if (!r) return null;
                const top = ((toMin(r.open) - gridStart) / 60) * HOUR_HEIGHT;
                const bottom = ((gridEnd - toMin(r.close)) / 60) * HOUR_HEIGHT;
                return (
                  <>
                    {top > 0 && <div className="absolute inset-x-0 top-0" style={{ height: top, background: CLOSED_BG }} />}
                    {bottom > 0 && <div className="absolute inset-x-0 bottom-0" style={{ height: bottom, background: CLOSED_BG }} />}
                  </>
                );
              })()}
              {layoutDay(
                appointments.filter((a) => localDate(a.start, offset) === d),
                offset,
              ).map(({ appointment: a, startMin, endMin, lane, lanes }) => {
                  const card = toCard(business, a);
                  const width = 100 / lanes;
                  return (
                    <Link
                      key={a.id}
                      href={detailLink(a.id)}
                      title={`${toHm(startMin)}–${toHm(endMin)} ${card.customerName} · ${card.serviceName}${card.staffName ? ` · ${card.staffName}` : ""}${a.paidAmount !== undefined ? ` · ${tl.format(a.paidAmount)} TL alındı` : ""}`}
                      className={`absolute overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-[11px] leading-tight hover:brightness-95 ${colorOf(a.staffId)} ${a.paidAmount !== undefined ? PAID_RING : ""} ${a.id === selected?.id ? "outline-2 outline-offset-1 outline-accent" : ""}`}
                      style={{
                        top: ((startMin - gridStart) / 60) * HOUR_HEIGHT + 1,
                        height: Math.max(((endMin - startMin) / 60) * HOUR_HEIGHT - 2, 18),
                        left: `calc(${lane * width}% + 2px)`,
                        width: `calc(${width}% - 4px)`,
                      }}
                    >
                      {waitGaps(a).map((g) => (
                        <span
                          key={g.offset}
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 border-y border-dashed border-current/30"
                          style={{
                            top: (g.offset / 60) * HOUR_HEIGHT,
                            height: (g.minutes / 60) * HOUR_HEIGHT,
                            background: WAIT_BG,
                          }}
                        />
                      ))}
                      <span className="relative block truncate whitespace-nowrap">
                        <span className="font-semibold">{toHm(startMin)}</span> {card.customerName}
                      </span>
                      {endMin - startMin >= 40 && (
                        <span className="relative block truncate whitespace-nowrap opacity-80">{card.serviceName}</span>
                      )}
                      {a.paidAmount !== undefined && endMin - startMin >= 55 && (
                        <span className="relative block truncate whitespace-nowrap font-semibold text-ok">✓ {tl.format(a.paidAmount)} TL</span>
                      )}
                    </Link>
                  );
                })}
            </div>
          ))}
        </div>
      </ScrollToColumn>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold">Bu haftanın randevuları{staffView ? ` · ${staffView.name}` : ""}</h2>
          {appointments.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Bu hafta {staffView ? `${staffView.name} için ` : ""}randevu yok.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card text-sm">
              {appointments.map((a) => {
                const card = toCard(business, a);
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div>
                      <Link href={detailLink(a.id)} className="font-medium underline-offset-2 hover:underline">
                        {DAY_NAMES[days.indexOf(localDate(a.start, offset))]} {toHm(localMinutes(a.start, offset))} ·{" "}
                        {card.customerName}
                      </Link>
                      {a.paidAmount !== undefined && (
                        <span className="ml-2 rounded bg-ok/15 px-1.5 py-0.5 text-xs font-semibold text-ok">✓ {tl.format(a.paidAmount)} TL alındı</span>
                      )}
                      <p className="text-xs text-muted">
                        {card.serviceName}
                        {card.staffName ? ` · ${card.staffName}` : ""} · {a.source === "panel" ? "elle eklendi" : a.channel === "instagram" ? "Instagram'dan alındı" : "WhatsApp'tan alındı"}
                        {a.reminderSentAt ? " · 🔔 hatırlatıldı" : ""}
                      </p>
                      {a.note && <p className="text-xs text-muted">Not: {a.note}</p>}
                      {a.quotedPrice && a.paidAmount === undefined && (
                        <p className="text-xs text-muted">Söylenen fiyat: {a.quotedPrice}</p>
                      )}
                    </div>
                    <form action={cancelAppointmentAction}>
                      <input type="hidden" name="businessId" value={business.id} />
                      <input type="hidden" name="appointmentId" value={a.id} />
                      <input type="hidden" name="back" value={`${weekLink(monday)}&mesaj=iptal`} />
                      <ConfirmButton
                        message={`${card.customerName} · ${card.serviceName} randevusu iptal edilsin mi? Müşteriye otomatik bilgi gitmez; gerekiyorsa siz haber verin.`}
                        className="btn btn-line btn-sm border-danger text-danger"
                      >
                        İptal et
                      </ConfirmButton>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold">Randevu ekle</h2>
          <p className="mt-1 mb-3 text-sm text-muted">Telefonla veya yüz yüze alınan randevular için.</p>
          <div className="rounded-xl border border-border bg-card p-4">
            <ManualAppointmentForm
              businessId={business.id}
              services={business.services.flatMap((svc) => {
                const profiles = serviceProfiles(svc);
                if (profiles.length === 1) return [{ value: svc.id, label: `${svc.name} (${svc.durationMinutes} dk)` }];
                return profiles.map((p) => ({
                  value: `${svc.id}|${p.index}`,
                  label: `${svc.name}: ${p.index === 0 ? "kısa, " : p.index === profiles.length - 1 ? "uzun, " : ""}${p.minutes} dk (${formatPattern(p.segments)})`,
                }));
              })}
              staff={business.staff}
              defaultDate={today}
              key={staffView?.id ?? "hepsi"}
              defaultStaffId={staffView?.id}
            />
          </div>
        </section>
      </div>

      <section className="mt-8 rounded-xl border border-border bg-card p-4 text-sm">
        <h2 className="font-semibold">Google Takvim&apos;de görün</h2>
        <p className="mt-1 text-muted">
          Google Takvim&apos;de sol menüden <b>Diğer takvimler → + → URL ile</b> seçip bu adresi yapıştırın. Apple
          Takvim&apos;de <b>Dosya → Yeni Takvim Aboneliği</b>. Randevular takviminizde görünür; Google yeni randevuları
          birkaç saatte bir alır.
        </p>
        <code className="mt-3 block overflow-x-auto rounded-lg bg-background p-2 text-xs">{feedUrl}</code>
        <p className="mt-2 text-xs text-muted">
          Bu adresi paylaşmayın: müşteri adları ve telefonları içerir. Panel şifresi değişirse adres de değişir.
        </p>
      </section>
    </main>
  );
}

// Bir günün randevularını sütunlara yerleştirir: sadece zamanı çakışanlar yan yana daralır,
// çakışmayan randevu günün tüm genişliğini kullanır.
function layoutDay(list: Appointment[], offset: string) {
  const items = list
    .map((appointment) => ({
      appointment,
      startMin: localMinutes(appointment.start, offset),
      endMin: localMinutes(appointment.end, offset) || 24 * 60,
      lane: 0,
      lanes: 1,
    }))
    .sort((a, b) => a.startMin - b.startMin);

  // Birbirine zincirleme çakışan randevu grupları ayrı ayrı yerleştirilir.
  let group: typeof items = [];
  let groupEnd = -1;
  const flush = () => {
    const laneEnds: number[] = [];
    for (const item of group) {
      let lane = laneEnds.findIndex((end) => end <= item.startMin);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = item.endMin;
      item.lane = lane;
    }
    for (const item of group) item.lanes = laneEnds.length;
    group = [];
  };
  for (const item of items) {
    if (item.startMin >= groupEnd) flush();
    group.push(item);
    groupEnd = Math.max(groupEnd, item.endMin);
  }
  flush();
  return items;
}

function AppointmentDetail({
  business,
  appointment: a,
  detail,
  closeHref,
  back,
}: {
  business: Business;
  appointment: Appointment;
  detail: CustomerDetail;
  closeHref: string;
  back: string;
}) {
  const card = toCard(business, a);
  const offset = business.utcOffset;
  const phone = a.channel !== "instagram" && /^\d{10,15}$/.test(a.contact) ? a.contact : undefined;
  const quoted = a.quotedPrice ?? priceFor(business, a.serviceId, a.staffId);
  const consentText =
    detail.consent === "yes" ? "Verdi" : detail.consent === "no" ? "Vermedi" : detail.consent === "pending" ? "Soruldu, yanıt yok" : "Sorulmadı";
  const paid = a.paidAmount !== undefined;
  return (
    <section
      id="randevu-karti"
      className={`mt-4 rounded-xl border bg-card p-4 text-sm sm:p-5 ${paid ? "border-ok ring-2 ring-ok/40" : "border-border"}`}
      aria-label="Randevu kartı"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{card.customerName}</h2>
          <p className="text-muted">
            {fullDate.format(new Date(a.start))} {toHm(localMinutes(a.start, offset))}–{toHm(localMinutes(a.end, offset))} · {card.serviceName}
            {card.staffName ? ` · ${card.staffName}` : ""}
          </p>
        </div>
        <Link href={closeHref} className="btn btn-line btn-sm">
          Kapat
        </Link>
      </div>

      {paid && (
        <p className="mt-3 rounded-lg bg-ok/15 px-3 py-2 text-base font-semibold text-ok">✓ Ücret alındı: {tl.format(a.paidAmount!)} TL</p>
      )}

      <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Telefon / hesap</dt>
          <dd>{phone ? <a href={`tel:+${phone}`} className="font-mono underline">+{phone}</a> : <span className="font-mono">{a.contact}</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Randevu nereden</dt>
          <dd>{a.source === "panel" ? "Panelden elle eklendi" : `${CHANNEL_NAME[a.channel ?? "whatsapp"]} · asistan aldı`}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Önceki ziyaret</dt>
          <dd>
            {detail.visits === 0 ? (detail.history.length > 0 ? "Sistemde ilk; salon kayıtlarında eski müşteri" : "İlk ziyareti") : `${detail.visits} kez geldi${detail.lastVisit ? ` · son: ${fullDate.format(new Date(detail.lastVisit))}` : ""}`}
            {detail.upcoming > 0 ? ` · ${detail.upcoming} başka randevusu var` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Toplam alınan ücret</dt>
          <dd>{detail.paidTotal > 0 ? `${tl.format(detail.paidTotal)} TL` : "–"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Söylenen fiyat</dt>
          <dd>{quoted || "Fiyat söylenmedi"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Ticari ileti onayı</dt>
          <dd>{consentText}</dd>
        </div>
        {a.note && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">Randevu notu</dt>
            <dd>{a.note}</dd>
          </div>
        )}
        {detail.history.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">Salonun eski kayıtları ({detail.history.length}; geliş doğrulanmadı)</dt>
            <dd>
              <ul className="mt-1 space-y-0.5">
                {detail.history.slice(0, 6).map((h) => (
                  <li key={h.id}>
                    {fullDate.format(new Date(`${h.date}T12:00:00+03:00`))}
                    {h.time ? ` ${h.time}` : ""} · {h.service ?? "işlem belirtilmemiş"}
                    {h.status && /GELMED|DEĞİŞ/.test(h.status) ? <span className="text-muted"> ({h.status.toLocaleLowerCase("tr")})</span> : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {detail.lead?.notes && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">Not</dt>
            <dd>{detail.lead.notes}</dd>
          </div>
        )}
      </dl>

      {(() => {
        const service = business.services.find((x) => x.id === a.serviceId);
        const profiles = service ? serviceProfiles(service) : [];
        const gaps = waitGaps(a);
        return (
          <div className="mt-4 rounded-lg border border-dashed border-border px-3 py-2">
            <p className="text-xs text-muted">Uzmanın planı</p>
            <p className="font-mono text-[13px]">
              {a.busy && a.busy.length > 0
                ? `${a.busy.length} dolu dilim${gaps.length > 0 ? ` · ${gaps.map((g) => `${toHm(localMinutes(new Date(Date.parse(a.start) + g.offset * 60_000).toISOString(), offset))}'den ${g.minutes} dk bekleme`).join(", ")}` : ""}`
                : "Baştan sona dolu"}
              {a.extraServiceIds?.length ? ` · ek: ${a.extraServiceIds.map((id) => business.services.find((x) => x.id === id)?.name ?? id).join(", ")}` : ""}
            </p>
            {profiles.length > 1 && (
              <form action={changeProfileAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="businessId" value={business.id} />
                <input type="hidden" name="appointmentId" value={a.id} />
                <input type="hidden" name="back" value={back} />
                <label className="grid gap-1">
                  <span className="text-xs text-muted">Süre seçeneği</span>
                  <select name="profile" defaultValue={a.profile ?? profiles.length - 1} className="rounded-lg border border-border bg-background px-3 py-2">
                    {profiles.map((p) => (
                      <option key={p.index} value={p.index}>
                        {p.index === 0 ? "Kısa" : p.index === profiles.length - 1 ? "Uzun" : "Ara"}: {p.minutes} dk ({formatPattern(p.segments)})
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn btn-line btn-sm">Süreyi değiştir</button>
              </form>
            )}
          </div>
        );
      })()}

      <form action={setPaidAction} className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="businessId" value={business.id} />
        <input type="hidden" name="appointmentId" value={a.id} />
        <input type="hidden" name="back" value={back} />
        <label className="grid gap-1">
          <span className="text-xs text-muted">Alınan ücret (TL)</span>
          <input
            name="amount"
            inputMode="numeric"
            defaultValue={a.paidAmount ?? ""}
            placeholder="ör. 1500"
            className="w-36 rounded-lg border border-border bg-background px-3 py-2"
          />
        </label>
        <button className="btn btn-sm">{paid ? "Güncelle" : "Kaydet"}</button>
        {paid && <span className="text-xs text-muted">Silmek için kutuyu boşaltıp kaydedin.</span>}
      </form>
    </section>
  );
}
