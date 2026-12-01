import { loadBusiness, phoneNumberIdFor, type Business } from "./business";
import { toCard } from "./calendar";
import { openToken, sendInstagramReply } from "./instagram";
import { normalizePhone } from "./phone";
import type { Appointment, Conversation, Store } from "./store";
import { addDays, localDate } from "./week";
import { sendTemplate, sendText } from "./whatsapp";

// Randevudan sonra müşteriye giden iki mesaj:
// - Gecikme: personel panelde "Gecikiyor" düğmesine basınca ("yolda mısınız?").
// - Google yorumu: randevunun ertesi günü, günlük görevle (işletme bağlantıyı girdiyse).
//
// WhatsApp serbest metne yalnızca müşterinin son 24 saatte yazdığı konuşmada izin verir;
// pencere kapalıysa Meta'da onaylı şablon gerekir (WHATSAPP_LATE_TEMPLATE,
// WHATSAPP_REVIEW_TEMPLATE). Instagram'da şablon yok; pencere kapalıysa gönderilemez.

const WINDOW_MS = 24 * 60 * 60_000;

const timeFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

export type SendDeps = {
  sendText?: typeof sendText;
  sendTemplate?: typeof sendTemplate;
  sendInstagram?: typeof sendInstagramReply;
};

function lastCustomerMessageAt(conversation: Conversation): number | undefined {
  for (let i = conversation.transcript.length - 1; i >= 0; i--) {
    const entry = conversation.transcript[i];
    if (entry.from === "customer") return Date.parse(entry.at);
  }
  return undefined;
}

export function windowOpen(conversation: Conversation, now: Date): boolean {
  const at = lastCustomerMessageAt(conversation);
  return at !== undefined && now.getTime() - at < WINDOW_MS;
}

function templateFromEnv(variable: string) {
  const name = process.env[variable];
  return name ? { name, language: process.env.WHATSAPP_REMINDER_LANGUAGE ?? "tr" } : undefined;
}

// Randevunun müşterisine mesaj gönderir ve konuşmaya yazar. Gönderilemezse anlaşılır bir
// Türkçe hatayla fırlatır (panelde gösterilir).
export async function messageAppointmentCustomer(params: {
  store: Store;
  business: Business;
  appointment: Appointment;
  text: string;
  template?: { name: string; language: string; bodyParams: string[] };
  label: string; // Asistan geçmişinde: "[Gecikme mesajı]"
  now?: Date;
  deps?: SendDeps;
}): Promise<void> {
  const { store, business, appointment, text, label } = params;
  const now = params.now ?? new Date();
  const deps = params.deps ?? {};
  const channel = appointment.channel ?? "whatsapp";
  if (channel === "demo") throw new Error("Demo randevusuna mesaj gönderilmez.");

  const contact = channel === "whatsapp" ? normalizePhone(appointment.contact) : appointment.contact;
  if (!contact) throw new Error("Randevuda telefon numarası yok.");
  const key = { businessId: business.id, channel, contact };

  await store.withConversationLock(key, async () => {
    const conversation = await store.findOrCreateConversation({ ...key, contactName: appointment.customerName });
    if (conversation.status === "blocked") throw new Error("Bu müşteri engellenmiş.");
    const open = windowOpen(conversation, now);

    if (channel === "instagram") {
      if (!open) throw new Error("Müşteri son 24 saatte Instagram'dan yazmadığı için mesaj gönderilemiyor.");
      const account = await store.getInstagramAccount(business.id);
      if (!account) throw new Error("İşletmenin Instagram hesabı bağlı değil.");
      await (deps.sendInstagram ?? sendInstagramReply)({ token: openToken(account.sealedToken), to: contact, text });
    } else {
      const phoneNumberId = phoneNumberIdFor(business);
      if (!phoneNumberId) throw new Error("İşletmenin WhatsApp numarası bağlı değil.");
      if (open) {
        await (deps.sendText ?? sendText)({ phoneNumberId, to: contact, text });
      } else if (params.template) {
        const { name, language, bodyParams } = params.template;
        await (deps.sendTemplate ?? sendTemplate)({ phoneNumberId, to: contact, name, language, bodyParams });
      } else {
        throw new Error(
          "Müşteri son 24 saatte yazmadığı için WhatsApp serbest mesaja izin vermiyor; Meta'da onaylı bir mesaj şablonu gerekiyor.",
        );
      }
    }

    conversation.transcript.push({ from: "assistant", text, at: now.toISOString() });
    conversation.history.push({ role: "assistant", content: `${label} ${text}` });
    await store.saveConversation(conversation);
  });
}

export function lateNoticeText(business: Business, appointment: Appointment): string {
  const card = toCard(business, appointment);
  const time = timeFmt.format(new Date(appointment.start));
  return `Merhaba ${card.customerName}, bugün saat ${time} ${card.serviceName} randevunuz için sizi bekliyoruz. Yolda mısınız? 15 dakikadan fazla gecikecekseniz lütfen bize yazın, gerekirse randevunuzu kaydıralım. ${business.name}`;
}

// Personel panelden "Gecikiyor" dediğinde. Aynı randevu için bir kez gönderilir.
export async function sendLateNotice(params: {
  store: Store;
  businessId: string;
  appointmentId: string;
  now?: Date;
  deps?: SendDeps;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { store } = params;
  const now = params.now ?? new Date();
  const appointment = await store.getAppointment(params.appointmentId);
  if (!appointment || appointment.businessId !== params.businessId) return { ok: false, message: "Randevu bulunamadı." };
  if (appointment.cancelledAt) return { ok: false, message: "Randevu iptal edilmiş." };
  if (Date.parse(appointment.start) > now.getTime()) return { ok: false, message: "Randevu saati henüz gelmedi." };
  if (appointment.lateNoticeAt) return { ok: false, message: "Bu randevu için gecikme mesajı zaten gönderildi." };
  const business = await loadBusiness(store, appointment.businessId);
  if (!business) return { ok: false, message: "İşletme bulunamadı." };
  if (!(await store.claimAppointmentFlag(appointment.id, "late"))) {
    return { ok: false, message: "Bu randevu için gecikme mesajı zaten gönderildi." };
  }

  const card = toCard(business, appointment);
  const template = templateFromEnv("WHATSAPP_LATE_TEMPLATE");
  try {
    await messageAppointmentCustomer({
      store,
      business,
      appointment,
      text: lateNoticeText(business, appointment),
      template: template && {
        ...template,
        // {{1}} müşteri adı, {{2}} hizmet, {{3}} saat, {{4}} işletme adı
        bodyParams: [card.customerName, card.serviceName, timeFmt.format(new Date(appointment.start)), business.name],
      },
      label: "[Gecikme mesajı]",
      now,
      deps: params.deps,
    });
    return { ok: true };
  } catch (error) {
    await store.releaseAppointmentFlag(appointment.id, "late");
    return { ok: false, message: (error as Error).message.slice(0, 300) };
  }
}

export function reviewRequestText(business: Business, appointment: Appointment, url: string): string {
  const card = toCard(business, appointment);
  return `Merhaba ${card.customerName}, dün ${business.name}'ı tercih ettiğiniz için teşekkür ederiz. Memnun kaldıysanız Google'da birkaç cümleyle yorum bırakmanız bize çok yardımcı olur: ${url}`;
}

export interface ReviewReport {
  sent: number;
  skipped: { id: string; reason: string }[];
  failed: { id: string; error: string }[];
}

// Dün (işletmenin yerel takvimine göre) randevusu olan müşterilere bir kez Google yorumu isteği.
// Günlük görevle çalışır; tekrar çalışırsa aynı kişiye ikinci kez yazmaz.
export async function sendYesterdayReviewRequests(params: {
  store: Store;
  now?: Date;
  deps?: SendDeps;
}): Promise<ReviewReport> {
  const { store } = params;
  const now = params.now ?? new Date();
  const report: ReviewReport = { sent: 0, skipped: [], failed: [] };
  const template = templateFromEnv("WHATSAPP_REVIEW_TEMPLATE");

  const candidates = await store.listAppointmentsForReview(
    new Date(now.getTime() - 72 * 60 * 60_000).toISOString(),
    now.toISOString(),
  );
  const businesses = new Map<string, Business | undefined>();
  for (const appointment of candidates) {
    const skip = (reason: string) => report.skipped.push({ id: appointment.id, reason });
    if (appointment.businessId.includes("#")) continue; // demo takvimi
    if (!businesses.has(appointment.businessId)) businesses.set(appointment.businessId, await loadBusiness(store, appointment.businessId));
    const business = businesses.get(appointment.businessId);
    if (!business?.googleReviewUrl) continue;
    if (localDate(appointment.start, business.utcOffset) !== addDays(localDate(now, business.utcOffset), -1)) continue;
    if (appointment.channel === "instagram" || appointment.channel === "demo") {
      skip(`${appointment.channel} randevusu; yorum isteği yalnızca WhatsApp'tan gönderilir`);
      continue;
    }
    const phone = normalizePhone(appointment.contact);
    if (!phone) {
      skip("telefon numarası yok");
      continue;
    }
    // Yorum isteği ticari ileti sayılır: yalnızca ilk mesajda "Evet" diyenlere.
    const conversation = await store.findConversation({ businessId: business.id, channel: "whatsapp", contact: phone });
    if (conversation?.marketingConsent !== "yes") {
      skip("ticari ileti onayı yok");
      continue;
    }
    if (!(await store.claimAppointmentFlag(appointment.id, "review"))) continue;

    const card = toCard(business, appointment);
    try {
      await messageAppointmentCustomer({
        store,
        business,
        appointment,
        text: reviewRequestText(business, appointment, business.googleReviewUrl),
        template: template && {
          ...template,
          // {{1}} müşteri adı, {{2}} işletme adı, {{3}} yorum bağlantısı
          bodyParams: [card.customerName, business.name, business.googleReviewUrl],
        },
        label: "[Yorum isteği]",
        now,
        deps: params.deps,
      });
      report.sent++;
    } catch (error) {
      await store.releaseAppointmentFlag(appointment.id, "review");
      report.failed.push({ id: appointment.id, error: (error as Error).message.slice(0, 300) });
    }
  }
  return report;
}
