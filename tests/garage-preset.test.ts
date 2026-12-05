import { describe, expect, it } from "vitest";
import { freeSlots } from "@/lib/availability";
import type { Business } from "@/lib/business";
import { validateBusiness } from "@/lib/business-schema";
import { garageAnkara } from "@/lib/businesses/garage-ankara";
import { applyGaragePreset, garagePlaybook, garagePresetServices, garagePriceList } from "@/lib/businesses/garage-ankara-preset";
import { buildSystemPrompt } from "@/lib/agent/prompt";

const imported: Business = {
  ...garageAnkara,
  services: [
    { id: "dip-boya", name: "Dip Boya", description: "", durationMinutes: 60, priceInfo: "3.500 TL" },
    { id: "ombre", name: "Ombre", description: "Uzun saç", durationMinutes: 180, priceInfo: "" },
    { id: "keratin", name: "Keratin Bakım", description: "", durationMinutes: 120, priceInfo: "6.000 TL" },
    { id: "makyaj-fotograf", name: "Makyaj tablosu görseli", description: "", durationMinutes: 30, priceInfo: "" },
    { id: "r-kirma-r-acma", name: "R. Kırma – R. Açma", description: "", durationMinutes: 180, priceInfo: "6.980 TL" },
    { id: "gelin-sac", name: "Gelin Saç", description: "", durationMinutes: 120, priceInfo: "" },
  ],
};

describe("Garage hazır ayarı", () => {
  const { business, matched, added, untouched } = applyGaragePreset(imported);

  it("var olan hizmetleri adıyla eşleştirir, kimliği korur, şablonu ekler; fiyatı sitedeki listeden yazar", () => {
    const dip = business.services.find((s) => s.id === "dip-boya")!;
    expect(dip).toMatchObject({ name: "Dip Boya", profiles: ["D30 A30 D30"], durationMinutes: 90 });
    expect(dip.priceInfo).toContain("5.000 / 7.000 TL"); // eski 3.500 TL'nin yerine site fiyatı
    expect(business.services.find((s) => s.id === "keratin")!.priceInfo).toContain("7.500 / 8.500 / 9.500 TL");
    const ombre = business.services.find((s) => s.id === "ombre")!;
    expect(ombre.priceInfo).toBe("18.940 TL'den başlıyor, saç yapısına göre netleşir"); // fiyat boştu
    expect(ombre.description).toBe("Uzun saç"); // dolu açıklama korunur
    expect(matched.map((m) => m.existing)).toEqual(expect.arrayContaining(["Dip Boya", "Ombre", "Keratin Bakım", "R. Kırma – R. Açma", "Gelin Saç"]));
    expect(added).not.toContain("Renk açma / renk kırma");
    expect(added).not.toContain("Gelin saçı");
    expect(added).toContain("Ücretsiz saç analizi");
    expect(untouched).toEqual(["Makyaj tablosu görseli"]);
  });

  it("doğrulamadan geçer; uzmanlar, kapasite, adres ve kurallar gelir", () => {
    const result = validateBusiness(business);
    if (!result.ok) throw new Error(result.errors.join("; "));
    const b = result.business;
    expect(b.maxConcurrentCustomers).toBe(8);
    expect(b.address).toContain("2818. Cd. No:75");
    expect(b.playbook).toBe(garagePlaybook);
    expect(b.staff.map((s) => s.name)).toEqual(["Bayram", "Okan", "Kadir", "Aleyna", "Dila"]);
    const aleyna = b.staff.find((s) => s.name === "Aleyna")!;
    expect(aleyna.serviceIds).toContain("dip-boya");
    expect(aleyna.onRequestServiceIds).toContain("ombre");
    expect(aleyna.onRequestServiceIds).not.toContain("dip-boya");
    const dila = b.staff.find((s) => s.name === "Dila")!;
    expect(dila.serviceIds.map((id) => b.services.find((s) => s.id === id)!.name)).toEqual(expect.arrayContaining(["Manikür", "Gelin makyajı"]));
    expect(dila.serviceIds).not.toContain("ombre");
  });

  it("'fark etmez' seçiminde Aleyna'ya yalnız istenirse verdiği hizmet düşmez; istenirse düşer", () => {
    const result = validateBusiness(business);
    if (!result.ok) throw new Error();
    const b = { ...result.business, workingHours: [{ day: 1 as const, open: "10:00", close: "20:00" }] };
    const now = new Date("2026-10-25T09:00:00+03:00");
    const anyOmbre = freeSlots({ business: b, date: "2026-10-26", serviceId: "ombre", busy: [], now });
    const aleyna = b.staff.find((s) => s.name === "Aleyna")!.id;
    expect(anyOmbre.every((s) => !s.staffIds.includes(aleyna))).toBe(true);
    expect(freeSlots({ business: b, date: "2026-10-26", serviceId: "ombre", staffId: aleyna, busy: [], now }).length).toBeGreaterThan(0);
    expect(buildSystemPrompt(b)).toContain("Yalnızca istenirse (staff_id ile seçilmeli)");
  });

  it("ikinci kez uygulanınca aynı sonucu verir (kimlikler değişmez)", () => {
    const again = applyGaragePreset(business);
    expect(again.business.services.map((s) => s.id)).toEqual(business.services.map((s) => s.id));
    expect(again.business.staff.map((s) => s.id)).toEqual(business.staff.map((s) => s.id));
    expect(again.added).toEqual([]);
  });

  it("fiyat listesindeki her ad hazır ayarda bir hizmete karşılık gelir", () => {
    const names = garagePresetServices.map((p) => p.name);
    for (const name of Object.keys(garagePriceList)) expect(names).toContain(name);
  });

  it("her gün 08:00–19:00 açık; taksit bilgisi kurallarda", () => {
    expect(business.workingHours).toHaveLength(7);
    expect(business.workingHours.every((h) => h.open === "08:00" && h.close === "19:00")).toBe(true);
    expect(garagePlaybook).toContain("vade farksız 2 taksit");
    expect(garagePlaybook).toContain("vade farklı 3 taksit");
  });

  it("ilk mesaj KVKK metni salonun aydınlatma metnine bağlanır ve sınır içinde", () => {
    expect(business.welcomeNotice).toContain("garagehairankara.com/kisisel-verilerin-korunmasi.html");
    expect(business.welcomeNotice!.length).toBeLessThanOrEqual(1000);
  });

  it("satış kuralları metni sınır içinde", () => {
    expect(garagePlaybook.length).toBeLessThanOrEqual(12000);
  });
});
