import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { freeSlots, planFor, SINGLE_RESOURCE, type Slot } from "../availability";
import { busyIntervals, pickProfile, totalMinutes } from "../schedule";
import { photoQuotePolicy, priceFor, withCampaign, type Business } from "../business";
import { containsProfanity } from "../profanity";
import { formatRange, loadExampleImages, MIN_EXAMPLES, pickExamples, quoteFromExamples, type ParseQuote } from "../photo-quote";
import type { Conversation, Lead, Store } from "../store";

const ANY = "any";

export function buildTools(business: Business): Anthropic.Beta.Messages.BetaTool[] {
  const serviceIds = business.services.map((s) => s.id);
  const staffIds = [ANY, ...business.staff.map((s) => s.id)];
  const staffDescription =
    business.staff.length > 0
      ? 'Belirli bir çalışan isteniyorsa onun kimliği, tercih yoksa "any".'
      : 'Bu işletmede çalışan seçimi yok; her zaman "any".';

  const tools: Anthropic.Beta.Messages.BetaTool[] = [
    {
      name: "check_availability",
      description:
        "Belirli bir gün ve hizmet için boş başlangıç saatlerini (ISO) ve her saatte müsait çalışanları (fiyatlarıyla) döndürür. Müşteriye saat önermeden önce kullan; geçmiş saatleri ve kapalı günleri zaten eler. Birden fazla gün isteniyorsa her gün için ayrı çağır. Boş saat yoksa başka bir gün dene ya da müşteriye sor.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          date: { type: "string", description: "İşletmenin yerel saatine göre gün, YYYY-MM-DD" },
          service_id: { type: "string", enum: serviceIds },
          staff_id: { type: "string", enum: staffIds, description: staffDescription },
          profile: {
            type: "integer",
            description:
              "Süre profili (hizmet listesinde 'profil 0, profil 1…' olarak yazar; 0 en kısa). Kısa profili ancak basit model, uygun saç ve bilinen işlem geçmişi destekliyorsa seç; emin değilsen en büyük numarayı (en uzun) ver. Tek profilli hizmette 0.",
          },
          extra_service_ids: {
            type: "array",
            items: { type: "string", enum: serviceIds },
            description:
              "Ana işlemin sonuna eklenecek, plana dahil olmayan ek hizmetler (ör. boya sonrası model fönü veya kesim). İşlemin temel kurutması zaten dahildir; ek istek yoksa boş liste.",
          },
        },
        required: ["date", "service_id", "staff_id", "profile", "extra_service_ids"],
        additionalProperties: false,
      },
    },
    {
      name: "book_appointment",
      description:
        "Randevuyu oluşturur ve müşteriye otomatik onay kartı gönderilmesini sağlar. Sadece müşteri saati onayladıktan ve adını öğrendikten sonra kullan; start, check_availability'den dönen saatlerden biri olmalı. Saat bu arada dolduysa hata ve o günün boş saatleri döner; müşteriye onları sun. Mevcut bir randevuyu değiştirmek için bunu değil reschedule_appointment kullan.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          customer_name: { type: "string" },
          service_id: { type: "string", enum: serviceIds },
          staff_id: { type: "string", enum: staffIds, description: staffDescription },
          start: { type: "string", description: "check_availability'den dönen ISO saat" },
          profile: {
            type: "integer",
            description:
              "Süre profili (hizmet listesinde 'profil 0, profil 1…' olarak yazar; 0 en kısa). Kısa profili ancak basit model, uygun saç ve bilinen işlem geçmişi destekliyorsa seç; emin değilsen en büyük numarayı (en uzun) ver. Tek profilli hizmette 0.",
          },
          extra_service_ids: {
            type: "array",
            items: { type: "string", enum: serviceIds },
            description:
              "Ana işlemin sonuna eklenecek, plana dahil olmayan ek hizmetler (ör. boya sonrası model fönü veya kesim). İşlemin temel kurutması zaten dahildir; ek istek yoksa boş liste.",
          },
        },
        required: ["customer_name", "service_id", "staff_id", "start", "profile", "extra_service_ids"],
        additionalProperties: false,
      },
    },
    {
      name: "save_lead",
      description:
        "Müşteri hakkında öğrenilen bilgileri kaydeder; işletme bunu panelde görür. Bilmediğin alanları boş metin bırak. Yeni bilgi öğrendikçe tekrar çağırabilirsin.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          language: { type: "string" },
          country: { type: "string" },
          interest: { type: "string", description: "İlgilendiği hizmet" },
          timeframe: { type: "string", description: "Ne zaman gelmek istediği; kesin tarih ve saat olarak yaz (ör. '30 Ekim Cuma 20:00'), 'yarın' gibi göreli ifade kullanma" },
          notes: { type: "string", description: "İşletme için kısa not" },
        },
        required: ["name", "language", "country", "interest", "timeframe", "notes"],
        additionalProperties: false,
      },
    },
    {
      name: "list_my_appointments",
      description:
        "Bu müşterinin (bu kanaldaki kimliğiyle) yaklaşan randevularını kimlik, saat, hizmet ve çalışanıyla döndürür. Müşteri randevusunu sorduğunda, iptal veya değişiklik istediğinde önce bunu kullan. Geçmiş randevuları ve başka müşterilerinkini göstermez.",
      strict: true,
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "cancel_appointment",
      description:
        "Müşterinin kendi randevusunu iptal eder; saat başkalarına açılır. Sadece müşteri açıkça iptal istediğinde ve hangi randevu olduğu netken kullan. Erteleme veya çalışan değişikliği için bunu değil reschedule_appointment aracını kullan.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { appointment_id: { type: "string", description: "list_my_appointments'tan dönen kimlik" } },
        required: ["appointment_id"],
        additionalProperties: false,
      },
    },
    {
      name: "reschedule_appointment",
      description:
        "Müşterinin mevcut randevusunu yeni bir saate ve/veya başka bir çalışana taşır; eski saat boşa çıkar, randevu kimliği aynı kalır. Önce list_my_appointments ile randevuyu, check_availability ile yeni saati bul; müşteri yeni saati onayladıktan sonra kullan. Aynı saatte sadece çalışan değişiyorsa start olarak mevcut saati ver.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          appointment_id: { type: "string", description: "list_my_appointments'tan dönen kimlik" },
          start: { type: "string", description: "Yeni başlangıç, check_availability'den dönen ISO saat (aynı kalıyorsa mevcut saat)" },
          staff_id: { type: "string", enum: staffIds, description: staffDescription },
        },
        required: ["appointment_id", "start", "staff_id"],
        additionalProperties: false,
      },
    },
    {
      name: "show_options",
      description:
        "Müşteriye tıklanabilir seçenek düğmeleri gösterir (WhatsApp'ta da düğme/liste olarak gider). Boş saatleri, hizmetleri, çalışanları veya evet/hayır gibi seçimleri sunarken kullan. Her seçenek en fazla 24 karakterlik kısa bir etiket olsun (ör. \"Salı 14:30\", \"Saç + sakal\"); en fazla 10 seçenek. Müşteri bir düğmeye basarsa etiket mesaj olarak gelir.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          options: { type: "array", items: { type: "string" }, description: "Kısa seçenek etiketleri" },
        },
        required: ["options"],
        additionalProperties: false,
      },
    },
    ...(photoQuotePolicy(business) === "examples"
      ? [
          {
            name: "quote_from_photo",
            description:
              "Müşterinin gönderdiği son fotoğraf için, salonun geçmişte benzer fotoğraflara verdiği fiyatlara bakarak ön fiyat aralığı döndürür. Müşteri fotoğrafla fiyat sorduğunda kullan. Fiyat veremezse işletmeye devret.",
            strict: true,
            input_schema: {
              type: "object",
              properties: {
                question: { type: "string", description: "Müşterinin ne istediği, kendi sözleriyle (ör. 'balyaj kaç para')" },
              },
              required: ["question"],
              additionalProperties: false,
            },
          } satisfies Anthropic.Beta.Messages.BetaTool,
        ]
      : []),
    {
      name: "block_customer",
      description:
        "Küfür, hakaret, cinsel içerik, taciz veya ısrarla uygunsuz istek yazan müşteriyi engeller: bundan sonra asistan bu kişiye yanıt vermez, mesajları panelde 'engellendi' olarak görünür. Önce bir kez nazikçe sınır koy; devam ederse kullan. Açıkça uygunsuz ilk mesajda da kullanabilirsin.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { reason: { type: "string", description: "Engelleme nedeni, işletme için kısa ve nötr" } },
        required: ["reason"],
        additionalProperties: false,
      },
    },
    {
      name: "handoff_to_human",
      description:
        "Konuşmayı işletme personeline devreder. Bundan sonra asistan bu müşteriye otomatik yanıt vermez.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { reason: { type: "string", description: "Devretme nedeni, işletme için kısa" } },
        required: ["reason"],
        additionalProperties: false,
      },
    },
  ];
  // Hizmet listesi henüz boşsa (yeni işletme) hizmet seçen araçlar verilmez; boş enum geçersizdir.
  if (serviceIds.length === 0) {
    return tools.filter((t) => !["check_availability", "book_appointment", "reschedule_appointment"].includes(t.name));
  }
  return tools;
}

const planInput = {
  profile: z.number().int().optional(),
  extra_service_ids: z.array(z.string()).optional(),
};
const checkAvailabilityInput = z.object({ date: z.string(), service_id: z.string(), staff_id: z.string(), ...planInput });
const bookAppointmentInput = z.object({
  customer_name: z.string().min(1),
  service_id: z.string(),
  staff_id: z.string(),
  start: z.string(),
  ...planInput,
});
const saveLeadInput = z.object({
  name: z.string(),
  language: z.string(),
  country: z.string(),
  interest: z.string(),
  timeframe: z.string(),
  notes: z.string(),
});
const handoffInput = z.object({ reason: z.string() });
const showOptionsInput = z.object({ options: z.array(z.string()) });
const cancelInput = z.object({ appointment_id: z.string() });
const rescheduleInput = z.object({ appointment_id: z.string(), start: z.string(), staff_id: z.string() });
const quoteInput = z.object({ question: z.string() });

export const MAX_OPTIONS = 10;
export const MAX_OPTION_LENGTH = 24; // WhatsApp liste satırı başlık sınırı

// Bir asistan turunda araçların ürettiği, metin dışındaki çıktılar.
export interface TurnEffects {
  options: string[];
  bookedAppointmentIds: string[];
}

export interface ToolContext {
  business: Business;
  conversation: Conversation;
  store: Store;
  now?: Date;
  effects?: TurnEffects;
  parseQuote?: ParseQuote; // Testlerde fotoğraf fiyat modelini taklit etmek için
}

export interface ToolOutcome {
  content: string;
  isError?: boolean;
}

// Model bazen Türkçe karakterleri araç girdisinde kaçış kodu olarak yazıyor: "Sal\\u0131"
// ya da ters eğik çizgiyi de atlayıp "Salu0131". Müşteriye ve veritabanına gerçek karakter
// gitsin diye tüm metin alanlarında çözülür. Çizgisiz biçim sadece Türkçe harf kodları için
// çözülür; normal metindeki "u" ile başlayan rastgele dizileri bozmamak için.
const TURKISH_CODES = "00e7|00c7|011f|011e|0131|0130|00f6|00d6|015f|015e|00fc|00dc|00e2|00c2|00ee|00fb";
const BARE_TURKISH_ESCAPE = new RegExp(`u(${TURKISH_CODES})`, "gi");

export function decodeUnicodeEscapes<T>(value: T): T {
  if (typeof value === "string") {
    const fromHex = (_: string, hex: string) => String.fromCharCode(parseInt(hex, 16));
    return value.replace(/\\u([0-9a-fA-F]{4})/g, fromHex).replace(BARE_TURKISH_ESCAPE, fromHex) as T;
  }
  if (Array.isArray(value)) return value.map(decodeUnicodeEscapes) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decodeUnicodeEscapes(v)])) as T;
  }
  return value;
}

// Demo sohbetleri (herkese açık /demo sayfası) gerçek takvime yazmaz: randevuları ayrı bir
// takvim kimliği altında tutulur; panel ve müsaitlik hesabı bunları görmez.
export function calendarIdFor(businessId: string, channel: Conversation["channel"]): string {
  return channel === "demo" ? `${businessId}#demo` : businessId;
}

// Randevuya yazılan fiyat: son 14 günde fotoğrafa ön fiyat verildiyse o, yoksa listedeki fiyat.
export function quotedPriceFor(
  business: Business,
  conversation: Conversation,
  serviceId: string,
  staffId: string | undefined,
  now?: Date,
  extraServiceIds: string[] = [],
): string | undefined {
  const lead = conversation.lead;
  const t = (now ?? new Date()).getTime();
  const main =
    lead?.quote && lead.quoteAt && t - Date.parse(lead.quoteAt) < 14 * 86_400_000
      ? `Fotoğrafa ön fiyat · ${lead.quote}`
      : priceFor(business, serviceId, staffId, now);
  const extras = extraServiceIds
    .map((id) => {
      const s = business.services.find((x) => x.id === id);
      const price = s && priceFor(business, id, staffId, now);
      return s && price ? `${s.name}: ${price}` : undefined;
    })
    .filter(Boolean);
  return [main, ...extras].filter(Boolean).join(" + ") || undefined;
}

export async function executeTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const input = decodeUnicodeEscapes(rawInput);
  const { business, conversation, store, now } = ctx;
  const calendarId = calendarIdFor(business.id, conversation.channel);
  const staffName = (id: string) => business.staff.find((s) => s.id === id)?.name;

  switch (name) {
    case "check_availability": {
      const args = checkAvailabilityInput.parse(input);
      const service = business.services.find((s) => s.id === args.service_id);
      if (!service) return { content: "Bilinmeyen hizmet.", isError: true };
      const plan = { profile: args.profile, extras: validExtras(business, service.id, args.extra_service_ids) };
      const slots = await slotsFor(ctx, args.date, service.id, args.staff_id, undefined, plan);
      if (slots.length === 0) return { content: `${args.date} için boş saat yok. Başka bir gün dene.` };
      return {
        content: JSON.stringify({
          date: args.date,
          service: service.name,
          minutes: totalMinutes(planFor(business, service.id, plan.profile, plan.extras)),
          slots: slots.map((s) =>
            business.staff.length > 0
              ? {
                  start: s.start,
                  staff: s.staffIds.map((id) => ({ id, name: staffName(id), price: priceFor(business, service.id, id, now) })),
                }
              : { start: s.start },
          ),
        }),
      };
    }

    case "book_appointment": {
      const args = bookAppointmentInput.parse(input);
      if (containsProfanity(args.customer_name)) {
        return {
          content: "Bu ad kabul edilmez (uygunsuz). Randevu alınmadı. Müşteriden gerçek adını bir kez daha iste; yine uygunsuz yazarsa block_customer kullan.",
          isError: true,
        };
      }
      const service = business.services.find((s) => s.id === args.service_id);
      if (!service) return { content: "Bilinmeyen hizmet.", isError: true };
      const plan = { profile: args.profile, extras: validExtras(business, service.id, args.extra_service_ids) };
      const daySlots = await slotsFor(ctx, args.start.slice(0, 10), service.id, args.staff_id, undefined, plan);
      const slot = daySlots.find((s) => s.start === args.start);
      if (!slot) {
        const alternatives = daySlots.slice(0, 6).map((s) => s.start);
        return {
          content:
            alternatives.length > 0
              ? `Bu saat uygun değil. O gün boş saatler: ${alternatives.join(", ")}. Müşteriye bunları sun.`
              : "Bu saat uygun değil ve o gün başka boş saat yok. Başka bir gün için check_availability kullan.",
          isError: true,
        };
      }
      // Müsait çalışanları sırayla dene: kontrol ile kayıt arasında başka bir müşteri
      // aynı kişiyi almış olabilir; veritabanı çakışmayı reddeder.
      const segments = planFor(business, service.id, plan.profile, plan.extras);
      const startMs = Date.parse(args.start);
      const end = new Date(startMs + totalMinutes(segments) * 60_000).toISOString();
      const profileIndex = pickProfile(service, plan.profile).index;
      let appointment = null;
      for (const staffId of slot.staffIds) {
        appointment = await store.addAppointmentIfFree({
          businessId: calendarId,
          conversationId: conversation.id,
          source: "assistant",
          channel: conversation.channel,
          customerName: args.customer_name,
          contact: conversation.contact,
          serviceId: service.id,
          staffId: staffId === SINGLE_RESOURCE ? undefined : staffId,
          start: args.start,
          end,
          quotedPrice: quotedPriceFor(business, conversation, service.id, staffId === SINGLE_RESOURCE ? undefined : staffId, now, plan.extras),
          busy: busyIntervals(startMs, segments),
          profile: profileIndex,
          extraServiceIds: plan.extras.length > 0 ? plan.extras : undefined,
        }, { maxConcurrent: business.maxConcurrentCustomers });
        if (appointment) break;
      }
      if (!appointment) {
        return { content: "Bu saat az önce doldu. check_availability ile yeni saatleri al.", isError: true };
      }
      ctx.effects?.bookedAppointmentIds.push(appointment.id);
      return {
        content: JSON.stringify({
          ok: true,
          appointmentId: appointment.id,
          start: args.start,
          service: service.name,
          staff: appointment.staffId ? staffName(appointment.staffId) : undefined,
          price: priceFor(business, service.id, appointment.staffId, now),
          // "Fark etmez" denip randevu belirli bir ustaya düşünce fiyat o ustanınkidir.
          note:
            args.staff_id === ANY && appointment.staffId && business.staff.some((s) => s.prices?.[service.id])
              ? "Fiyat randevunun verildiği çalışana göredir; daha önce başka bir fiyat söylediysen doğrusunu belirt."
              : undefined,
        }),
      };
    }

    case "save_lead": {
      const args = saveLeadInput.parse(input);
      const merged: Lead = { ...(conversation.lead ?? { updatedAt: "" }) };
      for (const [key, value] of Object.entries(args) as [keyof typeof args, string][]) {
        if (!value.trim()) continue;
        if (key === "name" && containsProfanity(value)) continue; // uygunsuz ad kaydedilmez
        merged[key] = value.trim();
      }
      conversation.lead = { ...merged, updatedAt: new Date().toISOString() };
      return { content: "Kaydedildi." };
    }

    case "list_my_appointments": {
      const upcoming = await customerAppointments(ctx);
      if (upcoming.length === 0) return { content: "Bu müşterinin yaklaşan randevusu yok." };
      return {
        content: JSON.stringify(
          upcoming.map((a) => ({
            appointment_id: a.id,
            start: a.start,
            service: business.services.find((s) => s.id === a.serviceId)?.name ?? a.serviceId,
            staff: a.staffId ? staffName(a.staffId) : undefined,
          })),
        ),
      };
    }

    case "cancel_appointment": {
      const args = cancelInput.parse(input);
      // Müşteri sadece kendi yaklaşan randevusunu iptal edebilir.
      const own = (await customerAppointments(ctx)).find((a) => a.id === args.appointment_id);
      if (!own) {
        return { content: "Bu müşteriye ait böyle yaklaşan bir randevu yok. list_my_appointments ile kontrol et.", isError: true };
      }
      await store.cancelAppointment(calendarId, own.id);
      return { content: JSON.stringify({ ok: true, cancelled: own.id, start: own.start }) };
    }

    case "reschedule_appointment": {
      const args = rescheduleInput.parse(input);
      const own = (await customerAppointments(ctx)).find((a) => a.id === args.appointment_id);
      if (!own) {
        return { content: "Bu müşteriye ait böyle yaklaşan bir randevu yok. list_my_appointments ile kontrol et.", isError: true };
      }
      const service = business.services.find((s) => s.id === own.serviceId);
      if (!service) return { content: "Randevunun hizmeti artık listede yok; işletmeye devret.", isError: true };
      // Müsaitlik, taşınan randevunun kendisi sayılmadan hesaplanır.
      const plan = { profile: own.profile, extras: own.extraServiceIds ?? [] };
      const slot = (await slotsFor(ctx, args.start.slice(0, 10), service.id, args.staff_id, own.id, plan)).find((s) => s.start === args.start);
      if (!slot) {
        return { content: "Bu saat uygun değil veya geçerli bir saat değil. check_availability ile tekrar kontrol et.", isError: true };
      }
      const segments = planFor(business, service.id, plan.profile, plan.extras);
      const end = new Date(Date.parse(args.start) + totalMinutes(segments) * 60_000).toISOString();
      let moved = null;
      for (const staffId of slot.staffIds) {
        moved = await store.rescheduleAppointment(calendarId, own.id, {
          start: args.start,
          end,
          staffId: staffId === SINGLE_RESOURCE ? undefined : staffId,
          busy: busyIntervals(Date.parse(args.start), segments),
        }, { maxConcurrent: business.maxConcurrentCustomers });
        if (moved) break;
      }
      if (!moved) return { content: "Bu saat az önce doldu. check_availability ile yeni saatleri al.", isError: true };
      return {
        content: JSON.stringify({
          ok: true,
          appointmentId: moved.id,
          start: moved.start,
          service: service.name,
          staff: moved.staffId ? staffName(moved.staffId) : undefined,
          price: priceFor(business, service.id, moved.staffId, now),
        }),
      };
    }

    case "show_options": {
      const args = showOptionsInput.parse(input);
      const canonical = [...business.services.map((s) => s.name), ...business.staff.map((s) => s.name), "Fark etmez"];
      const options = [
        ...new Set(
          args.options
            .map((o) => canonicalLabel(o, canonical))
            .filter(Boolean)
            .map((o) => (o.length > MAX_OPTION_LENGTH ? `${o.slice(0, MAX_OPTION_LENGTH - 1)}…` : o)),
        ),
      ].slice(0, MAX_OPTIONS);
      if (options.length === 0) return { content: "Seçenek listesi boş.", isError: true };
      if (ctx.effects) ctx.effects.options = options;
      return {
        content: "Seçenekler müşteriye düğme olarak gösterilecek. Soruyu bu aracı çağırmadan önce sorduysan başka bir şey yazma; sormadıysan tek kısa cümleyle sor. Listeyi metinde tekrar yazma.",
      };
    }

    case "quote_from_photo": {
      const args = quoteInput.parse(input);
      const mediaId = lastPhotoId(conversation);
      const media = mediaId && (await store.getMedia(mediaId));
      if (!media || !/^image\/(jpeg|png|webp|gif)$/.test(media.mimeType)) {
        return { content: "Bu konuşmada okunabilir bir fotoğraf yok. Fiyat verme; işletmeye devret." };
      }
      const all = await store.listPriceExamples(business.id);
      const picked = pickExamples(all, args.question);
      if (all.filter((e) => e.included && e.priceMin !== undefined).length < MIN_EXAMPLES || picked.length === 0) {
        return { content: "Salonun yeterli fiyat örneği yok. Fiyat verme; işletmeye devret." };
      }
      const examples = await loadExampleImages(store, picked);
      const quote = await quoteFromExamples({
        business,
        photo: { mediaType: media.mimeType as "image/jpeg", data: media.data.toString("base64") },
        question: args.question,
        examples,
        parse: ctx.parseQuote,
      });
      if (!quote || quote.matchQuality === "low") {
        return { content: "Benzer örnek bulunamadı veya fotoğraf yeterli değil. Fiyat verme; işletmeye devret." };
      }
      const quotedPrice = withCampaign(business, formatRange(quote.priceMin, quote.priceMax), now);
      // Randevu bu konuşmadan alınırsa takvimde "ön fiyat" olarak görünsün.
      const at = (now ?? new Date()).toISOString();
      conversation.lead = { ...conversation.lead, quote: `${quote.service}: ${quotedPrice}`, quoteAt: at, updatedAt: at };
      return {
        content: JSON.stringify({
          service: quote.service,
          price: quotedPrice,
          confidence: quote.matchQuality,
          note: quote.note,
          reminder: "Bunu ön fiyat olarak söyle; kesin fiyat salonda belirlenir.",
        }),
      };
    }

    case "block_customer": {
      const args = handoffInput.parse(input);
      conversation.status = "blocked";
      conversation.handoffReason = args.reason;
      return { content: "Müşteri engellendi. Tek kısa ve nötr bir cümleyle bu konuda yardımcı olamayacağını söyle; tartışma, açıklama yapma." };
    }

    case "handoff_to_human": {
      const args = handoffInput.parse(input);
      conversation.status = "handoff";
      conversation.handoffReason = args.reason;
      return { content: "Konuşma işletmeye devredildi. Müşteriye en kısa sürede dönüleceğini söyle." };
    }

    default:
      return { content: `Bilinmeyen araç: ${name}`, isError: true };
  }
}

// Model düğme etiketinde Türkçe harfi bozabiliyor ("Sa\"c + sakal", "Sac + sakal"). Etiket
// bir hizmet/çalışan adına harf bazında benziyorsa işletmenin yazdığı asıl ad kullanılır;
// kalan tırnak ve ters bölü işaretleri temizlenir.
const ASCII: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };
const letterKey = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (c) => ASCII[c])
    .replace(/[^a-z0-9]/g, "");
export function canonicalLabel(label: string, canonical: string[]): string {
  const cleaned = label.replace(/["'`\\]/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const key = letterKey(cleaned);
  const match = canonical.find((c) => letterKey(c) === key);
  return match ?? cleaned;
}

// Konuşmadaki son müşteri fotoğrafının kimliği (lib/media.ts işareti).
function lastPhotoId(conversation: Conversation): string | undefined {
  for (let i = conversation.history.length - 1; i >= 0; i--) {
    const m = conversation.history[i];
    if (m.role !== "user" || typeof m.content === "string") continue;
    for (const b of m.content) {
      const match = b.type === "text" ? /^\[\[foto:([0-9a-f-]{36})\]\]$/.exec(b.text) : null;
      if (match) return match[1];
    }
  }
  return undefined;
}

// Ek hizmetlerden geçerli olanlar (listede var, ana hizmetle aynı değil, tekrar yok).
function validExtras(business: Business, serviceId: string, ids: string[] = []): string[] {
  return [...new Set(ids)].filter((id) => id !== serviceId && business.services.some((s) => s.id === id));
}

async function slotsFor(
  ctx: ToolContext,
  date: string,
  serviceId: string,
  staffId: string,
  ignoreId?: string,
  plan: { profile?: number; extras?: string[] } = {},
): Promise<Slot[]> {
  // Sadece o günün randevuları (gece yarısı taşmaları için bir gün pay).
  const dayStart = new Date(`${date}T00:00:00${ctx.business.utcOffset}`).getTime();
  const appointments = await ctx.store.listAppointments(calendarIdFor(ctx.business.id, ctx.conversation.channel), {
    from: new Date(dayStart - 86_400_000).toISOString(),
    to: new Date(dayStart + 2 * 86_400_000).toISOString(),
  });
  return freeSlots({
    business: ctx.business,
    date,
    serviceId,
    staffId: staffId === ANY ? undefined : staffId,
    busy: appointments.filter((a) => a.id !== ignoreId && !a.cancelledAt),
    profile: plan.profile,
    extraServiceIds: plan.extras,
    now: ctx.now,
  });
}

async function customerAppointments(ctx: ToolContext) {
  const now = (ctx.now ?? new Date()).getTime();
  const range = { from: new Date(now).toISOString(), to: new Date(now + 365 * 86_400_000).toISOString() };
  return (await ctx.store.listAppointments(calendarIdFor(ctx.business.id, ctx.conversation.channel), range)).filter(
    (a) => a.contact === ctx.conversation.contact && Date.parse(a.end) > now,
  );
}
