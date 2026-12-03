import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { importArchive } from "@/lib/archive-import";
import { freeSlots } from "@/lib/availability";
import type { Business } from "@/lib/business";
import { hairSalon } from "@/lib/businesses/hair-salon";
import { InMemoryStore, type Store } from "@/lib/store";
import { PostgresStore } from "@/lib/store-postgres";
import { createTestDatabase } from "./pglite-db";

const salon: Business = {
  ...hairSalon,
  id: "arsiv-salon",
  staff: [{ id: "bayram", name: "Bayram", serviceIds: ["dip", "kesim"] }],
  services: [
    { id: "dip", name: "Dip boya", description: "", durationMinutes: 90, priceInfo: "", profiles: ["D30 A30 D30"] },
    { id: "kesim", name: "Kesim", description: "", durationMinutes: 45, priceInfo: "" },
  ],
  workingHours: [{ day: 5, open: "10:00", close: "20:00" }],
  maxConcurrentCustomers: 1,
};

const archive = {
  history: [
    { ref: "WA-0011", date: "2026-07-15", time: "10:00", name: "Gizem", contact: "0532 111 22 33", service: "Ombre", status: "ARŞİV" },
    { ref: "WA-0500", date: "2026-10-01", time: null, name: null, contact: "05321112233", service: "Kesim", status: "GELMEDİ" },
    { ref: "WA-0600", date: "2026-10-02", contact: "telefon yok" },
  ],
  upcoming: [
    { ref: "WA-1190", start: "2026-12-04T13:00:00+03:00", serviceId: "dip", extraServiceIds: ["kesim"], customerName: "Betül", contact: "05320000000", note: "Teyit gerekli" },
    { ref: "WA-1999", start: "2026-12-04T15:00:00+03:00", serviceId: "yok", customerName: "X" },
    { ref: "WA-1213", start: "2026-12-04T13:30:00+03:00", serviceId: "kesim", customerName: "Zeynep" }, // ustasız, ötekiyle çakışır
  ],
};

const pglite = await createTestDatabase();
afterAll(() => pglite.close());

describe.each([
  ["InMemoryStore", async () => new InMemoryStore() as Store],
  [
    "PostgresStore",
    async () => {
      await pglite.query("truncate appointments, customer_history cascade");
      return new PostgresStore(pglite) as Store;
    },
  ],
] as const)("%s: arşiv aktarımı", (_n, create) => {
  let store: Store;
  beforeEach(async () => {
    store = await create();
  });

  it("geçmişi müşteri geçmişine, planlıları ustasız takvime ekler; ikinci yükleme çift kayıt yapmaz", async () => {
    const first = await importArchive(store, salon, archive);
    expect(first).toMatchObject({ historyAdded: 2, historyDuplicates: 0, upcomingAdded: 2 });
    expect(first.upcomingSkipped).toEqual([{ ref: "WA-1999", reason: "hizmet bulunamadı: yok" }]);

    const history = await store.listCustomerHistory(salon.id, "905321112233");
    expect(history.map((h) => h.date)).toEqual(["2026-10-01", "2026-07-15"]);
    expect(history[1]).toMatchObject({ customerName: "Gizem", time: "10:00", service: "Ombre", externalRef: "WA-0011" });

    const [a] = (await store.listAppointments(salon.id)).filter((x) => x.externalRef === "WA-1190");
    expect(a).toMatchObject({ customerName: "Betül", contact: "905320000000", note: "Teyit gerekli", externalRef: "WA-1190", extraServiceIds: ["kesim"] });
    expect(a.staffId).toBeUndefined();
    expect(Date.parse(a.end) - Date.parse(a.start)).toBe(135 * 60_000);

    const again = await importArchive(store, salon, archive);
    expect(again).toMatchObject({ historyAdded: 0, historyDuplicates: 2, upcomingAdded: 0 });
    expect(again.upcomingSkipped[0]).toEqual({ ref: "WA-1190", reason: "zaten aktarılmış" });
    expect(await store.listAppointments(salon.id)).toHaveLength(2);
  });

  it("ustasız aktarılan randevu ustayı bloke etmez ama salon kapasitesini doldurur", async () => {
    await importArchive(store, salon, { upcoming: [archive.upcoming[0]] });
    const busy = await store.listAppointments(salon.id);
    const now = new Date("2026-12-01T09:00:00+03:00");
    const slots = freeSlots({ business: salon, date: "2026-12-04", serviceId: "kesim", busy, now }).map((s) => s.start);
    expect(slots).not.toContain("2026-12-04T13:30:00+03:00"); // kapasite 1 ve salonda müşteri var
    const open = freeSlots({ business: { ...salon, maxConcurrentCustomers: 5 }, date: "2026-12-04", serviceId: "kesim", busy, now }).map((s) => s.start);
    expect(open).toContain("2026-12-04T13:30:00+03:00");
  });
});
