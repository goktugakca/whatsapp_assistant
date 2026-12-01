import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freeSlots, planFor } from "@/lib/availability";
import type { Business } from "@/lib/business";
import { hairSalon } from "@/lib/businesses/hair-salon";
import { validateBusiness } from "@/lib/business-schema";
import { busyIntervals, fits, parsePattern, pickProfile, serviceProfiles, totalMinutes } from "@/lib/schedule";
import { InMemoryStore, type NewAppointment, type Store } from "@/lib/store";
import { PostgresStore } from "@/lib/store-postgres";
import { createTestDatabase } from "./pglite-db";

// Tek uzmanlı salon: dip boya D30 A30 D30, kesim 30 dk, ombre üç profilli.
const salon: Business = {
  ...hairSalon,
  id: "test-salon",
  staff: [{ id: "bayram", name: "Bayram", serviceIds: ["dip", "kesim", "ombre"] }],
  services: [
    { id: "dip", name: "Dip boya", description: "", durationMinutes: 90, priceInfo: "3.000 TL", profiles: ["D30 A30 D30"] },
    { id: "kesim", name: "Saç kesimi", description: "", durationMinutes: 30, priceInfo: "4.000 TL" },
    { id: "ombre", name: "Ombre", description: "", durationMinutes: 240, priceInfo: "18.940 TL", profiles: ["D80 A25 D75", "D90 A30 D90", "D105 A30 D60 A15 D30"] },
  ],
  workingHours: [{ day: 1, open: "10:00", close: "20:00" }],
  slotMinutes: 15,
};
const monday = "2026-10-26";
const before = new Date("2026-10-25T09:00:00+03:00");
const at = (hm: string) => `${monday}T${hm}:00+03:00`;

describe("süre şablonu", () => {
  it("D/A dizisini okur, bitişik aynı türleri birleştirir, D ile başlayıp bitmeyeni reddeder", () => {
    expect(parsePattern("D30 A30 D30")).toEqual([
      { busy: true, minutes: 30 },
      { busy: false, minutes: 30 },
      { busy: true, minutes: 30 },
    ]);
    expect(parsePattern("d20, d10")).toEqual([{ busy: true, minutes: 30 }]);
    expect(parsePattern("A10 D20")).toBeUndefined();
    expect(parsePattern("D20 A10")).toBeUndefined();
    expect(parsePattern("D20 X10 D5")).toBeUndefined();
    expect(parsePattern("")).toBeUndefined();
  });

  it("profilleri sıralar; profil verilmezse ya da geçersizse en uzunu seçer", () => {
    const ombre = salon.services[2];
    expect(serviceProfiles(ombre).map((p) => p.minutes)).toEqual([180, 210, 240]);
    expect(pickProfile(ombre).minutes).toBe(240);
    expect(pickProfile(ombre, 0).minutes).toBe(180);
    expect(pickProfile(ombre, 9).minutes).toBe(240);
    expect(serviceProfiles(salon.services[1])).toEqual([{ index: 0, minutes: 30, segments: [{ busy: true, minutes: 30 }] }]);
  });

  it("ek hizmeti planın sonuna dolu süre olarak ekler", () => {
    const plan = planFor(salon, "dip", undefined, ["kesim"]);
    expect(plan).toEqual([
      { busy: true, minutes: 30 },
      { busy: false, minutes: 30 },
      { busy: true, minutes: 60 },
    ]);
    expect(totalMinutes(plan)).toBe(120);
  });

  it("ayarlarda geçersiz şablonu reddeder, geçerliyi düzenleyip süreyi en uzun şablondan alır", () => {
    const withProfiles = (profiles: string[]) => ({ ...salon, services: [{ ...salon.services[0], durationMinutes: 5, profiles }, ...salon.services.slice(1)] });
    const ok = validateBusiness(withProfiles(["d30 a30 d30", "D45 A30 D45"]));
    expect(ok.ok && ok.business.services[0]).toMatchObject({ profiles: ["D30 A30 D30", "D45 A30 D45"], durationMinutes: 120 });
    expect(validateBusiness(withProfiles(["A30 D30"])).ok).toBe(false);
    expect(validateBusiness(withProfiles(["D400 A300 D10"])).ok).toBe(false);
  });
});

describe("boşluklara randevu", () => {
  const dip = { start: at("10:00"), end: at("11:30"), staffId: "bayram", busy: busyIntervals(Date.parse(at("10:00")), parsePattern("D30 A30 D30")!) };

  it("dip boyanın bekleme aralığına 30 dakikalık kesim sığar, 45 dakikalık iş sığmaz", () => {
    const slots = freeSlots({ business: salon, date: monday, serviceId: "kesim", staffId: "bayram", busy: [dip], now: before }).map((s) => s.start);
    expect(slots).toContain(at("10:30"));
    expect(slots).not.toContain(at("10:15"));
    expect(slots).not.toContain(at("10:45"));
    expect(slots).toContain(at("11:30"));

    const fortyFive = { ...salon, services: [...salon.services, { id: "fon", name: "Fön", description: "", durationMinutes: 45, priceInfo: "" }] };
    fortyFive.staff = [{ ...salon.staff[0], serviceIds: [...salon.staff[0].serviceIds, "fon"] }];
    const fon = freeSlots({ business: fortyFive, date: monday, serviceId: "fon", busy: [dip], now: before }).map((s) => s.start);
    expect(fon).not.toContain(at("10:30"));
  });

  it("şablonu olmayan eski randevu baştan sona dolu sayılır", () => {
    const old = { start: at("10:00"), end: at("11:30"), staffId: "bayram" };
    const slots = freeSlots({ business: salon, date: monday, serviceId: "kesim", busy: [old], now: before }).map((s) => s.start);
    expect(slots).not.toContain(at("10:30"));
  });

  it("iki şablonlu işin dolu dilimleri iç içe geçebilir", () => {
    // 10:00 dip boya (D 10:00–10:30, A, D 11:00–11:30); 10:30'da başlayan dip boya D 10:30–11:00, D 11:30–12:00.
    const slots = freeSlots({ business: salon, date: monday, serviceId: "dip", busy: [dip], now: before }).map((s) => s.start);
    expect(slots).toContain(at("10:30"));
    expect(slots).not.toContain(at("10:15"));
  });

  it("salon kapasitesi doluyken bekleme aralığı olsa da randevu verilmez", () => {
    const full = { ...salon, maxConcurrentCustomers: 1 };
    const slots = freeSlots({ business: full, date: monday, serviceId: "kesim", busy: [dip], now: before }).map((s) => s.start);
    expect(slots).not.toContain(at("10:30"));
    expect(slots).toContain(at("11:30"));
  });

  it("kapasite sayımında biten randevu, aynı anda başlayanla çakışmaz", () => {
    const a = { start: at("10:00"), end: at("10:30"), staffId: "x" };
    expect(fits({ existing: [a], startMs: Date.parse(at("10:30")), endMs: Date.parse(at("11:00")), busy: [[Date.parse(at("10:30")), Date.parse(at("11:00"))]], maxConcurrent: 1 })).toBe(true);
    expect(fits({ existing: [a], startMs: Date.parse(at("10:15")), endMs: Date.parse(at("11:00")), busy: [[Date.parse(at("10:15")), Date.parse(at("11:00"))]], maxConcurrent: 1 })).toBe(false);
  });
});

const pglite = await createTestDatabase();
afterAll(() => pglite.close());

const implementations: [string, () => Promise<Store>][] = [
  ["InMemoryStore", async () => new InMemoryStore()],
  [
    "PostgresStore",
    async () => {
      await pglite.query("truncate conversations, appointments cascade");
      return new PostgresStore(pglite);
    },
  ],
];

describe.each(implementations)("%s: şablonlu kayıt", (_name, create) => {
  let store: Store;
  beforeEach(async () => {
    store = await create();
  });

  function appt(start: string, minutesPattern: string, over: Partial<NewAppointment> = {}): NewAppointment {
    const segments = parsePattern(minutesPattern)!;
    const startMs = Date.parse(start);
    return {
      businessId: salon.id,
      source: "panel",
      customerName: "Ali",
      contact: "905551112233",
      serviceId: "dip",
      staffId: "bayram",
      start,
      end: new Date(startMs + totalMinutes(segments) * 60_000).toISOString(),
      busy: busyIntervals(startMs, segments),
      profile: 0,
      ...over,
    };
  }

  it("bekleme aralığına başka randevu kaydeder, dolu dilime kaydetmez; planı saklar", async () => {
    const first = await store.addAppointmentIfFree(appt(at("10:00"), "D30 A30 D30"));
    expect(first?.busy).toHaveLength(2);
    expect(first?.profile).toBe(0);
    expect(await store.addAppointmentIfFree(appt(at("10:30"), "D30", { serviceId: "kesim" }))).not.toBeNull();
    expect(await store.addAppointmentIfFree(appt(at("10:45"), "D30", { serviceId: "kesim" }))).toBeNull();
    // Başka uzmana aynı saat serbest.
    expect(await store.addAppointmentIfFree(appt(at("10:00"), "D30", { staffId: "okan" }))).not.toBeNull();
  });

  it("kapasite sınırını aşan kaydı reddeder", async () => {
    await store.addAppointmentIfFree(appt(at("10:00"), "D30 A30 D30"), { maxConcurrent: 2 });
    await store.addAppointmentIfFree(appt(at("10:00"), "D30", { staffId: "okan" }), { maxConcurrent: 2 });
    expect(await store.addAppointmentIfFree(appt(at("10:00"), "D30", { staffId: "kadir" }), { maxConcurrent: 2 })).toBeNull();
    expect(await store.addAppointmentIfFree(appt(at("10:30"), "D30", { staffId: "kadir" }), { maxConcurrent: 2 })).not.toBeNull();
  });

  it("aynı boşluğa aynı anda iki kayıt gelirse yalnız biri girer", async () => {
    await store.addAppointmentIfFree(appt(at("10:00"), "D30 A30 D30"));
    const results = await Promise.all([
      store.addAppointmentIfFree(appt(at("10:30"), "D30", { serviceId: "kesim", customerName: "A" })),
      store.addAppointmentIfFree(appt(at("10:30"), "D30", { serviceId: "kesim", customerName: "B" })),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("taşırken dolu dilimleri kaydırır; yeni plan verilirse onu yazar; çakışırsa taşımaz", async () => {
    const a = await store.addAppointmentIfFree(appt(at("10:00"), "D30 A30 D30"));
    const moved = await store.rescheduleAppointment(salon.id, a!.id, { start: at("12:00"), end: at("13:30"), staffId: "bayram" });
    expect(moved?.busy?.map((b) => new Date(b.start).toISOString())).toEqual([
      new Date(at("12:00")).toISOString(),
      new Date(at("13:00")).toISOString(),
    ]);
    await store.addAppointmentIfFree(appt(at("14:00"), "D60"));
    const longer = parsePattern("D45 A30 D45")!;
    const startMs = Date.parse(at("12:00"));
    const changed = await store.rescheduleAppointment(salon.id, a!.id, {
      start: at("12:00"),
      end: new Date(startMs + 120 * 60_000).toISOString(),
      staffId: "bayram",
      busy: busyIntervals(startMs, longer),
      profile: 1,
    });
    expect(changed?.profile).toBe(1);
    expect(await store.rescheduleAppointment(salon.id, a!.id, { start: at("13:30"), end: at("15:00"), staffId: "bayram" })).toBeNull();
  });
});

describe("asistan araçlarıyla şablonlu randevu", () => {
  it("profili ve ek hizmeti kaydeder; bekleme aralığına ikinci müşteriyi alır", async () => {
    const { executeTool } = await import("@/lib/agent/tools");
    const store = new InMemoryStore();
    const now = before;
    const ctxFor = async (contact: string) => ({
      business: salon,
      store,
      now,
      conversation: await store.findOrCreateConversation({ businessId: salon.id, channel: "whatsapp", contact }),
    });

    const avail = JSON.parse(
      (await executeTool("check_availability", { date: monday, service_id: "dip", staff_id: "bayram", profile: 0, extra_service_ids: ["kesim"] }, await ctxFor("905550000001"))).content,
    );
    expect(avail.minutes).toBe(120);

    const first = await executeTool(
      "book_appointment",
      { customer_name: "Ayşe", service_id: "dip", staff_id: "bayram", start: at("10:00"), profile: 0, extra_service_ids: ["kesim"] },
      await ctxFor("905550000001"),
    );
    expect(first.isError).toBeFalsy();
    const [saved] = await store.listAppointments(salon.id);
    expect(saved).toMatchObject({ profile: 0, extraServiceIds: ["kesim"], quotedPrice: "3.000 TL + Saç kesimi: 4.000 TL" });
    expect(Date.parse(saved.end) - Date.parse(saved.start)).toBe(120 * 60_000);

    const second = await executeTool(
      "book_appointment",
      { customer_name: "Zeynep", service_id: "kesim", staff_id: "bayram", start: at("10:30"), profile: 0, extra_service_ids: [] },
      await ctxFor("905550000002"),
    );
    expect(second.isError).toBeFalsy();
    expect(await store.listAppointments(salon.id)).toHaveLength(2);
  });
});
