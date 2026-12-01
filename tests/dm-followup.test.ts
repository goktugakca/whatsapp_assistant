import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { barber } from "@/lib/businesses/barber";
import { dueForLastNudge, followUpText, needsFollowUp, sendDueFollowUps } from "@/lib/dm-followup";
import { InMemoryStore, type Conversation } from "@/lib/store";

const H = 60 * 60_000;
const t0 = Date.parse("2026-10-26T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

async function setup(over: Partial<Conversation> = {}, followUpMessage = "{isim} merhaba, dün konuşmuştuk. Size uygun bir gün ayarlayalım mı?") {
  const store = new InMemoryStore();
  await store.saveBusinessSettings({ ...barber, followUpMessage });
  const c = await store.findOrCreateConversation({ businessId: barber.id, channel: "whatsapp", contact: "905551112233", contactName: "Ayşe Yılmaz" });
  c.transcript.push({ from: "customer", text: "Ombre ne kadar?", at: iso(t0) }, { from: "assistant", text: "18.940 TL'den başlıyor…", at: iso(t0 + 60_000) });
  c.history.push({ role: "user", content: "Ombre ne kadar?" }, { role: "assistant", content: "18.940 TL'den başlıyor…" });
  Object.assign(c, over);
  await store.saveConversation(c);
  return { store, id: c.id };
}

beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "pn-1");
  vi.stubEnv("WHATSAPP_BUSINESS_ID", barber.id);
});
afterEach(() => vi.unstubAllEnvs());

describe("23. saat takibi", () => {
  it("müşterinin son mesajından 22–23,5 saat sonra bir kez gönderir, adıyla", async () => {
    const { store, id } = await setup();
    const sendText = vi.fn(async () => {});
    expect((await sendDueFollowUps({ store, now: new Date(t0 + 21 * H), deps: { sendText } })).sent).toBe(0);
    expect((await sendDueFollowUps({ store, now: new Date(t0 + 22.5 * H), deps: { sendText } })).sent).toBe(1);
    expect(sendText).toHaveBeenCalledWith({ phoneNumberId: "pn-1", to: "905551112233", text: "Ayşe merhaba, dün konuşmuştuk. Size uygun bir gün ayarlayalım mı?" });
    expect((await sendDueFollowUps({ store, now: new Date(t0 + 23 * H), deps: { sendText } })).sent).toBe(0);
    const c = (await store.getConversation(id))!;
    expect(c.followUpAt).toBeDefined();
    expect(c.history.at(-1)).toEqual({ role: "assistant", content: expect.stringContaining("Ayşe merhaba") });
  });

  it("pencere kapanmaya yakınsa, müşteri son sözü söylediyse, devredildiyse ya da metin yoksa göndermez", async () => {
    const late = new Date(t0 + 23.6 * H);
    expect(needsFollowUp((await (await setup()).store.listConversations(barber.id))[0], late)).toBe(false);

    const customerLast = await setup();
    const c = (await customerLast.store.getConversation(customerLast.id))!;
    c.transcript.push({ from: "customer", text: "Teşekkürler", at: iso(t0 + 2 * 60_000) });
    expect(needsFollowUp(c, new Date(t0 + 22.5 * H))).toBe(false);

    const handoff = await setup({ status: "handoff" });
    const sendText = vi.fn(async () => {});
    expect((await sendDueFollowUps({ store: handoff.store, now: new Date(t0 + 22.5 * H), deps: { sendText } })).sent).toBe(0);

    const noText = await setup({}, "");
    expect((await sendDueFollowUps({ store: noText.store, now: new Date(t0 + 22.5 * H), deps: { sendText } })).sent).toBe(0);
    expect(sendText).not.toHaveBeenCalled();
  });

  it("randevusu olan müşteriye ve ticari ileti onayı vermeyene göndermez", async () => {
    const booked = await setup();
    await booked.store.addAppointmentIfFree({
      businessId: barber.id,
      source: "assistant",
      customerName: "Ayşe",
      contact: "905551112233",
      serviceId: "sac",
      staffId: "mehmet",
      start: iso(t0 + 48 * H),
      end: iso(t0 + 48.5 * H),
    });
    const sendText = vi.fn(async () => {});
    expect((await sendDueFollowUps({ store: booked.store, now: new Date(t0 + 22.5 * H), deps: { sendText } })).sent).toBe(0);
    const refused = await setup({ marketingConsent: "no" });
    expect((await sendDueFollowUps({ store: refused.store, now: new Date(t0 + 22.5 * H), deps: { sendText } })).sent).toBe(0);
  });

  it("ad yoksa {isim}'i atar; 7. günde son mesaj listesine düşer", async () => {
    const { store, id } = await setup({ contactName: undefined });
    const c = (await store.getConversation(id))!;
    expect(followUpText({ ...barber, followUpMessage: "{isim} merhaba, dün konuştuk." }, c)).toBe("Merhaba, dün konuştuk.");
    c.followUpAt = iso(t0 + 22.5 * H);
    expect(dueForLastNudge(c, new Date(t0 + 6 * 24 * H))).toBe(false);
    expect(dueForLastNudge(c, new Date(t0 + 7.5 * 24 * H))).toBe(true);
    expect(dueForLastNudge(c, new Date(t0 + 15 * 24 * H))).toBe(false);
  });
});
