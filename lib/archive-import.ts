import { z } from "zod";
import { planFor } from "./availability";
import type { Business } from "./business";
import { normalizePhone } from "./phone";
import { busyIntervals, pickProfile, totalMinutes } from "./schedule";
import type { Store } from "./store";

// Salonun eski randevu kayıtlarını (ör. WhatsApp randevu grubunun dökümü) içe aktarır:
// - history: geçmiş ziyaretler müşteri geçmişine (takvime, ciroya, mesajlara girmez);
// - upcoming: önümüzdeki randevular takvime, "teyit gerekli" notuyla. Usta belli değilse
//   kayıt salon kapasitesine sayılır ama bir ustayı bloke etmez.
// Her kaydın dış numarası (ref) saklanır; aynı dosya iki kez yüklenirse çift kayıt oluşmaz.
// Müşterilere hiçbir mesaj gönderilmez.

const ref = z.string().trim().min(1).max(40);
const archiveSchema = z.object({
  history: z
    .array(
      z.object({
        ref,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        time: z.string().max(10).nullish(),
        name: z.string().max(80).nullish(),
        contact: z.string().max(30),
        service: z.string().max(200).nullish(),
        status: z.string().max(120).nullish(),
      }),
    )
    .max(5000)
    .default([]),
  upcoming: z
    .array(
      z.object({
        ref,
        start: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?[+-]\d{2}:\d{2}$/),
        serviceId: z.string(),
        extraServiceIds: z.array(z.string()).optional(),
        profile: z.number().int().optional(),
        staffId: z.string().nullish(),
        customerName: z.string().trim().min(1).max(80),
        contact: z.string().max(30).nullish(),
        note: z.string().max(300).nullish(),
      }),
    )
    .max(500)
    .default([]),
});

export type ArchiveImportResult = {
  historyAdded: number;
  historyDuplicates: number;
  upcomingAdded: number;
  upcomingSkipped: { ref: string; reason: string }[];
};

export async function importArchive(store: Store, business: Business, raw: unknown): Promise<ArchiveImportResult> {
  const data = archiveSchema.parse(raw);

  const history = data.history.flatMap((h) => {
    const contact = normalizePhone(h.contact);
    if (!contact) return [];
    return [{
      contact,
      customerName: h.name ?? undefined,
      date: h.date,
      time: h.time ?? undefined,
      service: h.service ?? undefined,
      status: h.status ?? undefined,
      externalRef: h.ref,
    }];
  });
  const { added: historyAdded, duplicates: historyDuplicates } = await store.addCustomerHistory(business.id, history);

  const result: ArchiveImportResult = { historyAdded, historyDuplicates, upcomingAdded: 0, upcomingSkipped: [] };
  if (data.upcoming.length === 0) return result;
  const starts = data.upcoming.map((u) => Date.parse(u.start));
  const existing = await store.listAppointments(business.id, {
    from: new Date(Math.min(...starts) - 86_400_000).toISOString(),
    to: new Date(Math.max(...starts) + 2 * 86_400_000).toISOString(),
  });
  const known = new Set(existing.map((a) => a.externalRef).filter(Boolean));

  for (const u of data.upcoming) {
    const skip = (reason: string) => result.upcomingSkipped.push({ ref: u.ref, reason });
    if (known.has(u.ref)) {
      skip("zaten aktarılmış");
      continue;
    }
    const service = business.services.find((s) => s.id === u.serviceId);
    if (!service) {
      skip(`hizmet bulunamadı: ${u.serviceId}`);
      continue;
    }
    const staffId = u.staffId && business.staff.some((s) => s.id === u.staffId) ? u.staffId : undefined;
    const extras = (u.extraServiceIds ?? []).filter((id) => business.services.some((s) => s.id === id));
    const segments = planFor(business, service.id, u.profile, extras);
    const startMs = Date.parse(u.start);
    const appointment = await store.addAppointmentIfFree({
      businessId: business.id,
      source: "panel",
      customerName: u.customerName,
      contact: (u.contact && normalizePhone(u.contact)) || u.contact || "—",
      serviceId: service.id,
      staffId,
      start: new Date(startMs).toISOString(),
      end: new Date(startMs + totalMinutes(segments) * 60_000).toISOString(),
      busy: busyIntervals(startMs, segments),
      profile: pickProfile(service, u.profile).index,
      extraServiceIds: extras.length > 0 ? extras : undefined,
      note: u.note ?? undefined,
      externalRef: u.ref,
    }, staffId ? undefined : { unassigned: true });
    // Ustası belli kayıt o ustanın dolu saatine denk gelirse salon kaydı yine de korunmalı: ustasız ekle.
    if (!appointment && staffId) {
      const fallback = await store.addAppointmentIfFree({
        businessId: business.id,
        source: "panel",
        customerName: u.customerName,
        contact: (u.contact && normalizePhone(u.contact)) || u.contact || "—",
        serviceId: service.id,
        start: new Date(startMs).toISOString(),
        end: new Date(startMs + totalMinutes(segments) * 60_000).toISOString(),
        busy: busyIntervals(startMs, segments),
        profile: pickProfile(service, u.profile).index,
        note: `${u.note ?? ""} (Usta çakışıyor, ustasız eklendi)`.trim(),
        externalRef: u.ref,
      }, { unassigned: true });
      if (fallback) {
        result.upcomingAdded++;
        continue;
      }
    }
    if (appointment) result.upcomingAdded++;
    else skip("eklenemedi (çakışma)");
  }
  return result;
}
