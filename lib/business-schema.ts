import { z } from "zod";
import type { Business } from "./business";
import { formatPattern, parsePattern, totalMinutes } from "./schedule";

// Panelden kaydedilen işletme ayarlarının doğrulaması. Asistan bu bilgilerle randevu
// verdiği için tutarsız ayar (kapanış açılıştan önce, olmayan hizmet vb.) kaydedilmez.

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saat SS:DD biçiminde olmalı");
const id = z.string().regex(/^[a-z0-9-]{1,40}$/, "Kimlik sadece küçük harf, rakam ve tire içerebilir");
const text = (max: number) => z.string().trim().max(max);

const workingHours = z
  .array(
    z
      .object({ day: z.number().int().min(0).max(6), open: time, close: time })
      .refine((h) => h.open < h.close, { message: "Kapanış saati açılıştan sonra olmalı" }),
  )
  .refine((list) => new Set(list.map((h) => h.day)).size === list.length, { message: "Aynı gün iki kez girilmiş" });

export const businessSchema = z
  .object({
    id,
    type: z.enum(["hair_salon", "barber", "nail_salon", "dental_clinic"]),
    name: text(100).min(2, "İşletme adı gerekli"),
    city: text(60),
    address: text(200),
    mapsUrl: z.union([z.url("Harita bağlantısı geçerli bir adres olmalı"), z.literal("")]).optional(),
    utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
    languages: z.array(text(30).min(1)).min(1, "En az bir dil gerekli").max(10),
    whatsappPhoneNumberId: z.string().optional(),
    services: z
      .array(
        z.object({
          id,
          name: text(80).min(1, "Hizmet adı gerekli"),
          description: text(300),
          durationMinutes: z.number().int().min(5, "Süre en az 5 dakika").max(600, "Süre en fazla 600 dakika"),
          priceInfo: text(120),
          profiles: z
            .array(z.string().trim().max(80).refine((p) => { const seg = parsePattern(p); return !!seg && totalMinutes(seg) <= 600; }, { message: "Süre şablonu geçersiz (ör. D30 A30 D30; D ile başlayıp D ile bitmeli)" }))
            .max(4, "En fazla 4 süre şablonu")
            .optional(),
        }),
      )
      .min(1, "En az bir hizmet gerekli")
      .max(50),
    staff: z
      .array(
        z.object({
          id,
          name: text(60).min(1, "Çalışan adı gerekli"),
          serviceIds: z.array(id).min(1, "Her çalışan en az bir hizmet yapmalı"),
          workingHours: workingHours.optional(),
          prices: z.record(id, text(120)).optional(),
          onRequestServiceIds: z.array(id).optional(),
        }),
      )
      .max(30),
    workingHours: workingHours.min(1, "En az bir çalışma günü gerekli"),
    slotMinutes: z.number().int().refine((n) => [10, 15, 20, 30, 60].includes(n), {
      message: "Randevu aralığı 10, 15, 20, 30 veya 60 dakika olmalı",
    }),
    faq: z.array(z.object({ q: text(200).min(1), a: text(600).min(1) })).max(30),
    policies: z.array(text(300).min(1)).max(20),
    photoQuotes: z.enum(["staff", "assistant", "examples"]).optional(),
    notifyPhone: z
      .string()
      .trim()
      .max(30)
      .refine((v) => !v || /^\+?[\d\s()-]{10,20}$/.test(v), { message: "Bildirim numarası geçerli bir telefon olmalı" })
      .optional(),
    campaign: z
      .object({
        percent: z.number().int("İndirim oranı tam sayı olmalı").min(0).max(90, "İndirim oranı en fazla %90 olabilir"),
        until: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Kampanya bitişi YYYY-AA-GG olmalı"), z.literal("")]).optional(),
      })
      .optional(),
    welcomeNotice: text(1000).optional(),
    maxConcurrentCustomers: z.number().int().min(1).max(100).optional(),
    playbook: text(12000).optional(),
    followUpMessage: text(500).optional(),
    googleReviewUrl: z.union([z.url("Google yorum bağlantısı geçerli bir adres olmalı"), z.literal("")]).optional(),
  })
  .superRefine((b, ctx) => {
    const serviceIds = new Set(b.services.map((s) => s.id));
    if (serviceIds.size !== b.services.length) {
      ctx.addIssue({ code: "custom", message: "İki hizmet aynı kimliğe sahip", path: ["services"] });
    }
    if (new Set(b.staff.map((s) => s.id)).size !== b.staff.length) {
      ctx.addIssue({ code: "custom", message: "İki çalışan aynı kimliğe sahip", path: ["staff"] });
    }
    for (const person of b.staff) {
      for (const sid of person.serviceIds) {
        if (!serviceIds.has(sid)) {
          ctx.addIssue({
            code: "custom",
            message: `${person.name} artık olmayan bir hizmete atanmış`,
            path: ["staff"],
          });
        }
      }
      for (const sid of Object.keys(person.prices ?? {})) {
        if (!person.serviceIds.includes(sid)) {
          ctx.addIssue({
            code: "custom",
            message: `${person.name} için yapmadığı bir hizmete fiyat girilmiş`,
            path: ["staff"],
          });
        }
      }
    }
  });

export type BusinessValidation = { ok: true; business: Business } | { ok: false; errors: string[] };

export function validateBusiness(input: unknown): BusinessValidation {
  const result = businessSchema.safeParse(input);
  if (!result.success) {
    return { ok: false, errors: [...new Set(result.error.issues.map((i) => i.message))] };
  }
  // Saatler randevu aralığına oturmalı; 12:15 açılış 30 dakikalık ızgarada hiç saat üretmez.
  const minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  const step = result.data.slotMinutes;
  const offGrid = [...result.data.workingHours, ...result.data.staff.flatMap((s) => s.workingHours ?? [])].filter(
    (h) => minutes(h.open) % step !== 0,
  );
  if (offGrid.length > 0) {
    return { ok: false, errors: [`Açılış saatleri randevu aralığına (${step} dk) uymalı: ${[...new Set(offGrid.map((h) => h.open))].join(", ")}`] };
  }
  const { mapsUrl, notifyPhone, campaign, googleReviewUrl, welcomeNotice, playbook, followUpMessage, ...rest } = result.data;
  // Şablonlu hizmetin süresi en uzun şablondur; boş şablon listesi saklanmaz.
  rest.services = rest.services.map(({ profiles, ...service }) => {
    const valid = (profiles ?? []).filter(Boolean);
    if (valid.length === 0) return service;
    const longest = Math.max(...valid.map((p) => totalMinutes(parsePattern(p)!)));
    return { ...service, profiles: valid.map((p) => formatPattern(parsePattern(p)!)), durationMinutes: longest };
  });
  return {
    ok: true,
    business: {
      ...rest,
      ...(mapsUrl ? { mapsUrl } : {}),
      ...(notifyPhone ? { notifyPhone } : {}),
      ...(campaign && campaign.percent > 0 ? { campaign: { percent: campaign.percent, ...(campaign.until ? { until: campaign.until } : {}) } } : {}),
      ...(googleReviewUrl ? { googleReviewUrl } : {}),
      ...(welcomeNotice ? { welcomeNotice } : {}),
      ...(playbook ? { playbook } : {}),
      ...(followUpMessage ? { followUpMessage } : {}),
    } as Business,
  };
}

// Hizmet veya çalışan adından kalıcı kimlik üretir (ör. "Saç + sakal" -> "sac-sakal").
export function slugify(name: string, taken: Set<string>): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  const base =
    name
      .toLocaleLowerCase("tr")
      .replace(/[çğıöşü]/g, (c) => map[c])
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "oge";
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
  return candidate;
}
