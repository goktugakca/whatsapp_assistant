import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeCampaign, priceFor, type Business } from "@/lib/business";
import { barber } from "@/lib/businesses/barber";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import { sendLateNotice, sendYesterdayReviewRequests } from "@/lib/followups";
import { applyDiscount } from "@/lib/price-text";
import { validateBusiness } from "@/lib/business-schema";
import { InMemoryStore, type NewAppointment } from "@/lib/store";

const withReview: Business = { ...barber, googleReviewUrl: "https://g.page/r/ornek/review" };

function appt(over: Partial<NewAppointment> = {}): NewAppointment {
  return {
    businessId: barber.id,
    source: "assistant",
    channel: "whatsapp",
    customerName: "Ali",
    contact: "905551112233",
    serviceId: "sac",
    staffId: "mehmet",
    start: "2026-10-26T10:00:00+03:00",
    end: "2026-10-26T10:30:00+03:00",
    ...over,
  };
}

async function storeWith(business: Business) {
  const store = new InMemoryStore();
  await store.saveBusinessSettings(business);
  return store;
}

async function customerWrote(store: InMemoryStore, at: string) {
  const key = { businessId: barber.id, channel: "whatsapp" as const, contact: "905551112233" };
  const c = await store.findOrCreateConversation(key);
  c.transcript.push({ from: "customer", text: "Merhaba", at });
  await store.saveConversation(c);
}

beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "pn-1");
  vi.stubEnv("WHATSAPP_BUSINESS_ID", barber.id);
});
afterEach(() => vi.unstubAllEnvs());

describe("kampanya indirimi", () => {
  it("tutarları orana göre düşürür, 10 TL'ye yuvarlar, metnin geri kalanına dokunmaz", () => {
    expect(applyDiscount("1.000 TL", 20)).toBe("800 TL");
    expect(applyDiscount("900–1.200 TL", 20)).toBe("720–960 TL");
    expect(applyDiscount("Kısa 1.500 TL · Uzun 2.500 TL", 15)).toBe("Kısa 1.280 TL · Uzun 2.130 TL");
    expect(applyDiscount("Muayene sonrası", 20)).toBe("Muayene sonrası");
    expect(applyDiscount("1.000 TL", 0)).toBe("1.000 TL");
  });

  it("fiyatı eski ve indirimli haliyle verir; bitiş tarihinden sonra kampanya biter", () => {
    const b: Business = { ...barber, campaign: { percent: 20, until: "2026-10-31" } };
    const during = new Date("2026-10-31T20:00:00Z"); // İstanbul'da 31 Ekim 23:00
    const after = new Date("2026-10-31T21:30:00Z"); // İstanbul'da 1 Kasım
    expect(priceFor(b, "sac", undefined, during)).toBe("400 TL yerine kampanyayla %20 indirimli: 320 TL");
    expect(priceFor(b, "sac", "mehmet", during)).toContain("indirimli");
    expect(activeCampaign(b, after)).toBeUndefined();
    expect(priceFor(b, "sac", undefined, after)).toBe("400 TL");
  });

  it("asistan istemine kampanya notu ve indirimli fiyatlar girer", () => {
    const prompt = buildSystemPrompt({ ...barber, campaign: { percent: 20 } });
    expect(prompt).toContain("KAMPANYA: Şu an tüm hizmetlerde %20 indirim var");
    expect(prompt).toContain("400 TL yerine kampanyayla %20 indirimli: 320 TL");
    expect(buildSystemPrompt(barber)).not.toContain("KAMPANYA");
  });

  it("ayarlarda oranı ve bağlantıyı doğrular, boşları atar", () => {
    const ok = validateBusiness({ ...barber, campaign: { percent: 20, until: "" }, googleReviewUrl: "" });
    expect(ok.ok && ok.business.campaign).toEqual({ percent: 20 });
    expect(ok.ok && "googleReviewUrl" in ok.business).toBe(false);
    const off = validateBusiness({ ...barber, campaign: { percent: 0 } });
    expect(off.ok && off.business.campaign).toBeUndefined();
    expect(validateBusiness({ ...barber, campaign: { percent: 95 } }).ok).toBe(false);
    expect(validateBusiness({ ...barber, googleReviewUrl: "yorum" }).ok).toBe(false);
  });
});

describe("gecikme mesajı", () => {
  const now = new Date("2026-10-26T07:20:00Z"); // 10:20, randevu 10:00

  it("müşteri son 24 saatte yazdıysa serbest metin gönderir, konuşmaya yazar ve ikinci kez göndermez", async () => {
    const store = await storeWith(barber);
    const a = await store.addAppointmentIfFree(appt());
    await customerWrote(store, "2026-10-25T18:00:00Z");
    const sendText = vi.fn(async () => {});

    const result = await sendLateNotice({ store, businessId: barber.id, appointmentId: a!.id, now, deps: { sendText } });
    expect(result).toEqual({ ok: true });
    expect(sendText).toHaveBeenCalledWith(expect.objectContaining({ to: "905551112233", text: expect.stringContaining("Yolda mısınız?") }));
    const c = (await store.listConversations(barber.id))[0];
    expect(c.transcript.at(-1)?.text).toContain("10:00 Saç kesimi randevunuz");

    const again = await sendLateNotice({ store, businessId: barber.id, appointmentId: a!.id, now, deps: { sendText } });
    expect(again.ok).toBe(false);
    expect(sendText).toHaveBeenCalledTimes(1);
  });

  it("pencere kapalıysa şablonla gönderir; şablon yoksa anlaşılır hata verir ve tekrar denenebilir", async () => {
    const store = await storeWith(barber);
    const a = await store.addAppointmentIfFree(appt());
    await customerWrote(store, "2026-10-20T10:00:00Z");
    const sendText = vi.fn(async () => {});
    const sendTemplate = vi.fn(async () => {});

    const failed = await sendLateNotice({ store, businessId: barber.id, appointmentId: a!.id, now, deps: { sendText, sendTemplate } });
    expect(failed).toEqual({ ok: false, message: expect.stringContaining("onaylı bir mesaj şablonu") });
    expect(sendText).not.toHaveBeenCalled();

    vi.stubEnv("WHATSAPP_LATE_TEMPLATE", "randevu_gecikme");
    const sent = await sendLateNotice({ store, businessId: barber.id, appointmentId: a!.id, now, deps: { sendText, sendTemplate } });
    expect(sent.ok).toBe(true);
    expect(sendTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "randevu_gecikme", bodyParams: ["Ali", "Saç kesimi", "10:00", "Ustura Berber"] }),
    );
  });

  it("randevu saati gelmeden ya da başka işletmenin randevusuna gönderilmez", async () => {
    const store = await storeWith(barber);
    const a = await store.addAppointmentIfFree(appt());
    const early = await sendLateNotice({ store, businessId: barber.id, appointmentId: a!.id, now: new Date("2026-10-26T06:50:00Z") });
    expect(early).toEqual({ ok: false, message: "Randevu saati henüz gelmedi." });
    const other = await sendLateNotice({ store, businessId: "demo-kuafor", appointmentId: a!.id, now });
    expect(other).toEqual({ ok: false, message: "Randevu bulunamadı." });
  });
});

describe("Google yorumu isteği", () => {
  const now = new Date("2026-10-27T15:00:00Z"); // 27 Ekim 18:00; dün = 26 Ekim

  it("yalnızca dünkü randevulara, bağlantı girilmişse bir kez gönderir", async () => {
    vi.stubEnv("WHATSAPP_REVIEW_TEMPLATE", "google_yorum");
    const store = await storeWith(withReview);
    await store.addAppointmentIfFree(appt());
    await store.addAppointmentIfFree(appt({ staffId: "can", start: "2026-10-25T10:00:00+03:00", end: "2026-10-25T10:30:00+03:00" })); // önceki gün
    await store.addAppointmentIfFree(appt({ staffId: "can", channel: "instagram", contact: "ig-123" }));
    const sendTemplate = vi.fn(async () => {});

    const report = await sendYesterdayReviewRequests({ store, now, deps: { sendTemplate } });
    expect(report.sent).toBe(1);
    expect(report.skipped).toHaveLength(1);
    expect(sendTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "google_yorum", bodyParams: ["Ali", "Ustura Berber", "https://g.page/r/ornek/review"] }),
    );

    expect((await sendYesterdayReviewRequests({ store, now, deps: { sendTemplate } })).sent).toBe(0);
  });

  it("işletme yorum bağlantısı girmediyse hiçbir şey göndermez", async () => {
    vi.stubEnv("WHATSAPP_REVIEW_TEMPLATE", "google_yorum");
    const store = await storeWith(barber);
    await store.addAppointmentIfFree(appt());
    const sendTemplate = vi.fn(async () => {});
    const report = await sendYesterdayReviewRequests({ store, now, deps: { sendTemplate } });
    expect(report.sent).toBe(0);
    expect(sendTemplate).not.toHaveBeenCalled();
  });
});
