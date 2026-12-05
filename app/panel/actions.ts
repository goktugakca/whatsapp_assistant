"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { reopenHistory } from "@/lib/agent/run";
import { freeSlots, planFor, SINGLE_RESOURCE } from "@/lib/availability";
import { busyIntervals, pickProfile, totalMinutes } from "@/lib/schedule";
import { loadBusiness, phoneNumberIdFor, priceFor } from "@/lib/business";
import { validateBusiness } from "@/lib/business-schema";
import { applyGaragePreset } from "@/lib/businesses/garage-ankara-preset";
import { assertBusinessAccess, requireAdmin } from "@/lib/dal";
import { importArchive } from "@/lib/archive-import";
import { normalizePhone } from "@/lib/phone";
import { fetchPageText } from "@/lib/fetch-page";
import { sendLateNotice } from "@/lib/followups";
import { extractServicesFromImages, extractServicesFromText, IMAGE_TYPES, MAX_IMAGES, type ImageType } from "@/lib/price-list-import";
import type { ExtractedService } from "@/lib/service-merge";
import { getStore, type Conversation, type Store } from "@/lib/store";
import { openToken, sendInstagramReply } from "@/lib/instagram";
import { sendText } from "@/lib/whatsapp";

// Konuşmayı kilit altında güncel haliyle okuyup değiştirir; aynı anda çalışan bir asistan
// turunun değişikliklerini ezmez.
async function updateConversation(store: Store, id: string, change: (c: Conversation) => Promise<void>) {
  const current = await store.getConversation(id);
  if (!current) return;
  await assertBusinessAccess(current.businessId);
  await store.withConversationLock(current, async () => {
    const conversation = await store.getConversation(id);
    if (!conversation) return;
    await change(conversation);
    await store.saveConversation(conversation);
  });
}

export async function resumeAssistant(formData: FormData) {
  const id = z.string().parse(formData.get("conversationId"));
  const store = await getStore();
  await updateConversation(store, id, async (conversation) => {
    conversation.history = reopenHistory(conversation);
    conversation.status = "bot";
    conversation.handoffReason = undefined;
  });
  revalidatePath("/panel");
}

// Panelden engelleme: asistan bu müşteriye artık yanıt vermez; mesajları panelde görünmeye devam eder.
export async function blockConversation(formData: FormData) {
  const id = z.string().parse(formData.get("conversationId"));
  const store = await getStore();
  await updateConversation(store, id, async (conversation) => {
    conversation.status = "blocked";
    conversation.handoffReason = "Panelden engellendi";
  });
  revalidatePath("/panel");
}

export async function sendStaffReply(formData: FormData) {
  const id = z.string().parse(formData.get("conversationId"));
  const text = z.string().trim().min(1).max(4000).parse(formData.get("text"));
  const store = await getStore();
  await updateConversation(store, id, async (conversation) => {
    if (conversation.channel === "whatsapp") {
      const business = await loadBusiness(store, conversation.businessId);
      const phoneNumberId = business && phoneNumberIdFor(business);
      if (!phoneNumberId) throw new Error("İşletmenin WhatsApp numarası tanımlı değil");
      await sendText({ phoneNumberId, to: conversation.contact, text });
    } else if (conversation.channel === "instagram") {
      const account = await store.getInstagramAccount(conversation.businessId);
      if (!account) throw new Error("İşletmenin Instagram hesabı bağlı değil");
      await sendInstagramReply({ token: openToken(account.sealedToken), to: conversation.contact, text });
    }
    conversation.transcript.push({ from: "staff", text, at: new Date().toISOString() });
    // Asistan yeniden açıldığında personelin ne dediğini bilsin.
    conversation.history.push({ role: "assistant", content: `[İşletme personeli yazdı] ${text}` });
  });
  revalidatePath("/panel");
}

export type SettingsState = { ok: boolean; message: string; errors?: string[] } | null;

// Ayarlar sayfasının tamamı tek seferde, JSON olarak kaydedilir. Kimlik, tür, saat dilimi ve
// WhatsApp numarası panelden değiştirilemez; mevcut kayıttan alınır.
export async function saveBusinessSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const store = await getStore();
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(String(formData.get("payload")));
  } catch {
    return { ok: false, message: "Form okunamadı." };
  }
  await assertBusinessAccess(String(input.id ?? ""));
  const current = await loadBusiness(store, String(input.id ?? ""));
  if (!current) return { ok: false, message: "İşletme bulunamadı." };

  const result = validateBusiness({
    ...input,
    id: current.id,
    type: current.type,
    utcOffset: current.utcOffset,
    whatsappPhoneNumberId: current.whatsappPhoneNumberId,
  });
  if (!result.ok) return { ok: false, message: "Kaydedilemedi, şunları düzeltin:", errors: result.errors };

  await store.saveBusinessSettings(result.business);
  revalidatePath("/panel", "layout");
  revalidatePath("/demo");
  return { ok: true, message: "Kaydedildi. Asistan bir sonraki mesajdan itibaren yeni bilgileri kullanır." };
}

// Salonun eski randevu kayıtlarını (JSON) içe aktarır; yalnızca yönetici (lib/archive-import.ts).
export async function importArchiveAction(formData: FormData) {
  await requireAdmin();
  const businessId = z.string().parse(formData.get("businessId"));
  const back = `/panel/ayarlar?isletme=${encodeURIComponent(businessId)}`;
  const file = formData.get("file");
  const store = await getStore();
  const business = await loadBusiness(store, businessId);
  if (!business || !(file instanceof File) || file.size === 0 || file.size > 5_000_000) {
    redirect(`${back}&arsiv=${encodeURIComponent("Dosya okunamadı (en fazla 5 MB JSON).")}`);
  }
  let message: string;
  try {
    const r = await importArchive(store, business, JSON.parse(await file.text()));
    message = `Arşiv aktarıldı: ${r.historyAdded} geçmiş kayıt eklendi (${r.historyDuplicates} zaten vardı), ${r.upcomingAdded} randevu takvime girdi.${
      r.upcomingSkipped.length ? ` Atlanan: ${r.upcomingSkipped.map((x) => `${x.ref} (${x.reason})`).join(", ")}.` : ""
    }`;
  } catch (error) {
    message = `Aktarılamadı: ${(error as Error).message.slice(0, 300)}`;
  }
  revalidatePath("/panel", "layout");
  redirect(`${back}&arsiv=${encodeURIComponent(message)}`);
}

// Garage Ankara'nın süre tablosunu, uzmanlarını ve konuşma kurallarını mevcut kayda işler
// (lib/businesses/garage-ankara-preset.ts). Var olan hizmetler korunur; sitedeki listede olan
// hizmetlerin fiyatı oradan yazılır.
export async function applyGaragePresetAction(formData: FormData) {
  const businessId = z.literal("garage-ankara").parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  const store = await getStore();
  const current = await loadBusiness(store, businessId);
  if (!current) return;
  const { business, matched, added } = applyGaragePreset(current);
  const result = validateBusiness(business);
  const back = `/panel/ayarlar?isletme=${businessId}`;
  if (!result.ok) redirect(`${back}&hazir=${encodeURIComponent(`Uygulanamadı: ${result.errors.join("; ")}`)}`);
  await store.saveBusinessSettings(result.business);
  revalidatePath("/panel", "layout");
  redirect(`${back}&hazir=${encodeURIComponent(`Hazır ayar uygulandı: ${matched.length} hizmet eşleşti, ${added.length} hizmet eklendi; fiyatlar, çalışma saatleri, uzmanlar, kapasite ve konuşma kuralları güncellendi.`)}`);
}

// Web sayfasından (işletmenin sitesi, fiyat sayfası) hizmet ve fiyatları çeker. Fotoğraf
// yolunun aynısı: sonuç forma eklenir, sahibi kontrol edip kaydeder.
export async function importPriceListFromUrl(businessId: string, formData: FormData): Promise<PriceListImportResult> {
  await assertBusinessAccess(businessId);
  const business = await loadBusiness(await getStore(), businessId);
  if (!business) return { ok: false, message: "İşletme bulunamadı." };
  const url = String(formData.get("url") ?? "").trim();
  if (!url) return { ok: false, message: "Bir adres yazın." };
  let page;
  try {
    page = await fetchPageText(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch (error) {
    return { ok: false, message: `Sayfa alınamadı: ${(error as Error).message}` };
  }
  try {
    const existing = z.array(z.string().max(80)).max(100).catch([]).parse(safeJson(formData.get("existing")));
    const result = await extractServicesFromText({
      businessType: business.type,
      text: page.text,
      sourceUrl: page.finalUrl,
      existingServiceNames: existing,
    });
    if (result.services.length === 0) return { ok: false, message: result.notes || "Sayfada hizmet ve fiyat bulunamadı." };
    return { ok: true, services: result.services, notes: result.notes };
  } catch (error) {
    console.error("Sayfadan fiyat listesi okunamadı:", error);
    return { ok: false, message: "Sayfa şu an okunamadı, biraz sonra tekrar deneyin." };
  }
}

export type PriceListImportResult =
  | { ok: true; services: ExtractedService[]; notes: string }
  | { ok: false; message: string };

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function safeJson(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value ?? ""));
  } catch {
    return undefined;
  }
}

// Fiyat listesi fotoğraflarından hizmetleri çıkarır. Hiçbir şey kaydetmez: sonuç ayarlar
// formuna eklenir, işletme sahibi kontrol edip kaydeder.
export async function importPriceList(businessId: string, formData: FormData): Promise<PriceListImportResult> {
  await assertBusinessAccess(businessId);
  const business = await loadBusiness(await getStore(), businessId);
  if (!business) return { ok: false, message: "İşletme bulunamadı." };

  const files = formData.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: "Fotoğraf seçilmedi." };
  if (files.length > MAX_IMAGES) return { ok: false, message: `En fazla ${MAX_IMAGES} fotoğraf yükleyebilirsiniz.` };
  const images = [];
  for (const file of files) {
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
      return { ok: false, message: "Sadece JPG, PNG veya WEBP fotoğraf yükleyebilirsiniz." };
    }
    if (file.size > MAX_IMAGE_BYTES) return { ok: false, message: "Fotoğraflardan biri çok büyük." };
    images.push({ mediaType: file.type as ImageType, data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }

  try {
    // Formdaki güncel (henüz kaydedilmemiş olabilir) hizmet adları; aynı hizmeti farklı adla
    // tekrar açmamak için modele verilir.
    const existing = z.array(z.string().max(80)).max(100).catch([]).parse(safeJson(formData.get("existing")));
    const result = await extractServicesFromImages({ businessType: business.type, images, existingServiceNames: existing });
    if (result.services.length === 0) {
      return { ok: false, message: result.notes || "Fotoğrafta hizmet ve fiyat bulunamadı." };
    }
    return { ok: true, services: result.services, notes: result.notes };
  } catch (error) {
    console.error("Fiyat listesi okunamadı:", error);
    return { ok: false, message: "Fotoğraf şu an okunamadı, biraz sonra tekrar deneyin." };
  }
}

export type ManualAppointmentState = {
  ok: boolean;
  message: string;
  suggestions?: string[];
  // Hata durumunda form sıfırlanınca girilen değerler kaybolmasın.
  values?: Record<string, string>;
} | null;

const manualAppointmentInput = z.object({
  businessId: z.string(),
  customerName: z.string().trim().min(2, "Müşteri adı gerekli").max(80),
  contact: z.string().trim().max(30).optional(),
  serviceId: z.string(),
  staffId: z.string(), // "any" = fark etmez
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih seçin"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Saat seçin"),
});

// Telefonla veya yüz yüze alınan randevuyu panelden ekler. Asistanla aynı kurallar geçerli:
// sadece işletmenin ve çalışanın boş olduğu saate yazılır.
export async function addManualAppointment(
  _prev: ManualAppointmentState,
  formData: FormData,
): Promise<ManualAppointmentState> {
  const values = Object.fromEntries([...formData].map(([k, v]) => [k, String(v)]));
  await assertBusinessAccess(values.businessId ?? "");
  const fail = (message: string, suggestions?: string[]) => ({ ok: false, message, suggestions, values });
  const parsed = manualAppointmentInput.safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const input = parsed.data;

  const store = await getStore();
  const business = await loadBusiness(store, input.businessId);
  const [serviceId, profileText] = input.serviceId.split("|");
  const profile = profileText === undefined ? undefined : Number(profileText);
  const service = business?.services.find((s) => s.id === serviceId);
  if (!business || !service) return fail("İşletme veya hizmet bulunamadı.");

  const start = `${input.date}T${input.time}:00${business.utcOffset}`;
  const staffFilter = input.staffId === "any" ? undefined : input.staffId;
  const slots = freeSlots({
    business,
    date: input.date,
    serviceId: service.id,
    staffId: staffFilter,
    busy: (
      await store.listAppointments(business.id, {
        from: `${input.date}T00:00:00${business.utcOffset}`,
        to: `${input.date}T23:59:59${business.utcOffset}`,
      })
    ).filter((a) => !a.cancelledAt),
    profile,
  });
  const slot = slots.find((s) => s.start === start);
  if (!slot) {
    const timeOf = (iso: string) => iso.slice(11, 16);
    return fail(
      slots.length
        ? "Bu saat uygun değil. O gün boş saatler:"
        : "Bu gün için boş saat yok (kapalı gün, geçmiş saat veya tamamen dolu).",
      slots.slice(0, 12).map((s) => timeOf(s.start)),
    );
  }

  const segments = planFor(business, service.id, profile);
  const startMs = Date.parse(start);
  const end = new Date(startMs + totalMinutes(segments) * 60_000).toISOString();
  for (const staffId of slot.staffIds) {
    const appointment = await store.addAppointmentIfFree({
      businessId: business.id,
      source: "panel",
      customerName: input.customerName,
      // WhatsApp'tan gelen numarayla aynı biçim: hatırlatma gönderilebilsin, müşteri
      // WhatsApp'tan yazınca kendi randevusunu görebilsin.
      contact: (input.contact && normalizePhone(input.contact)) || input.contact || "—",
      serviceId: service.id,
      staffId: staffId === SINGLE_RESOURCE ? undefined : staffId,
      start,
      end,
      quotedPrice: priceFor(business, service.id, staffId === SINGLE_RESOURCE ? undefined : staffId),
      busy: busyIntervals(startMs, segments),
      profile: pickProfile(service, profile).index,
    }, { maxConcurrent: business.maxConcurrentCustomers });
    if (appointment) {
      revalidatePath("/panel", "layout");
      const who = business.staff.find((s) => s.id === appointment.staffId)?.name;
      return { ok: true, message: `Randevu eklendi${who ? ` (${who})` : ""}.` };
    }
  }
  return fail("Bu saat az önce doldu, başka bir saat seçin.");
}

export async function cancelAppointmentAction(formData: FormData) {
  const businessId = z.string().parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  const appointmentId = z.string().parse(formData.get("appointmentId"));
  await (await getStore()).cancelAppointment(businessId, appointmentId);
  revalidatePath("/panel", "layout");
  // Takvim sayfası "iptal edildi" mesajıyla aynı haftaya döner (sadece panel içi adres).
  const back = String(formData.get("back") ?? "");
  if (back.startsWith("/panel/")) redirect(back);
}

// Takvimdeki randevu kartından salonda alınan ücret girilir (boş bırakılırsa silinir).
export async function setPaidAction(formData: FormData) {
  const businessId = z.string().parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  const appointmentId = z.string().parse(formData.get("appointmentId"));
  const raw = String(formData.get("amount") ?? "").replace(/[^\d]/g, "");
  const amount = raw ? Math.min(Number(raw), 10_000_000) : undefined;
  await (await getStore()).setAppointmentPaid(businessId, appointmentId, amount);
  revalidatePath("/panel", "layout");
  const back = String(formData.get("back") ?? "");
  if (back.startsWith("/panel/")) redirect(back);
}

// Randevu kartından süre profilini değiştirir (ör. salonda saç görülünce kısa → uzun). Başlangıç
// ve uzman aynı kalır; yeni plan sığmıyorsa değişmez.
export async function changeProfileAction(formData: FormData) {
  const businessId = z.string().parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  const appointmentId = z.string().parse(formData.get("appointmentId"));
  const profile = z.coerce.number().int().min(0).parse(formData.get("profile"));
  const back = String(formData.get("back") ?? "");
  const store = await getStore();
  const business = await loadBusiness(store, businessId);
  const appointment = await store.getAppointment(appointmentId);
  if (!business || !appointment || appointment.businessId !== businessId || appointment.cancelledAt) return;
  const segments = planFor(business, appointment.serviceId, profile, appointment.extraServiceIds);
  if (segments.length === 0) return;
  const startMs = Date.parse(appointment.start);
  const moved = await store.rescheduleAppointment(
    businessId,
    appointmentId,
    {
      start: appointment.start,
      end: new Date(startMs + totalMinutes(segments) * 60_000).toISOString(),
      staffId: appointment.staffId,
      busy: busyIntervals(startMs, segments),
      profile,
    },
    { maxConcurrent: business.maxConcurrentCustomers },
  );
  revalidatePath("/panel", "layout");
  if (back.startsWith("/panel/")) redirect(moved ? back : `${back}&mesaj=sure-dolu`);
}

// Personel "Gecikiyor" dediğinde müşteriye "yolda mısınız?" mesajı gider (randevu başına bir kez).
// Sonuç panelin üstünde gösterilir.
export async function sendLateNoticeAction(formData: FormData) {
  const businessId = z.string().parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  const appointmentId = z.string().parse(formData.get("appointmentId"));
  const result = await sendLateNotice({ store: await getStore(), businessId, appointmentId });
  revalidatePath("/panel", "layout");
  const notice = result.ok ? "Gecikme mesajı müşteriye gönderildi." : `Gecikme mesajı gönderilemedi: ${result.message}`;
  redirect(`/panel?isletme=${encodeURIComponent(businessId)}&bildirim=${encodeURIComponent(notice)}`);
}

// Instagram bağlantısını kaldırır: anahtar silinir, mesajlar artık işlenmez. Geçmiş konuşmalar kalır.
export async function disconnectInstagram(formData: FormData) {
  const businessId = z.string().parse(formData.get("businessId"));
  await assertBusinessAccess(businessId);
  await (await getStore()).deleteInstagramAccount(businessId);
  revalidatePath("/panel/ayarlar");
}
