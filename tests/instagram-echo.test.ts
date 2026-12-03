import { describe, expect, it } from "vitest";
import { handleInstagramEcho } from "@/lib/inbound";
import { parseInstagramEchoes, sealToken } from "@/lib/instagram";
import { InMemoryStore } from "@/lib/store";

const noWait = async () => {};
const t = Date.parse("2026-12-03T12:00:00Z");

async function setup() {
  process.env.INSTAGRAM_TOKEN_KEY ??= "test-anahtar-test-anahtar-test-anahtar";
  const store = new InMemoryStore();
  await store.saveInstagramAccount({
    businessId: "garage-ankara",
    accountId: "IG-GARAGE",
    username: "garage",
    sealedToken: sealToken("tok"),
    tokenExpiresAt: new Date(t + 50 * 86_400_000).toISOString(),
    connectedAt: new Date(t).toISOString(),
  });
  const key = { businessId: "garage-ankara", channel: "instagram" as const, contact: "IG-MUSTERI" };
  const c = await store.findOrCreateConversation(key);
  c.transcript.push(
    { from: "customer", text: "Ombre ne kadar?", at: new Date(t).toISOString() },
    { from: "assistant", text: "Ombre bizde çok aşamalı bir işlem.   18.940 TL'den başlıyor.", at: new Date(t + 5000).toISOString() },
  );
  await store.saveConversation(c);
  return { store, key };
}

const echo = (id: string, text: string, at = t + 6000) => ({ id, accountId: "IG-GARAGE", customer: "IG-MUSTERI", text, timestamp: at });

describe("Instagram'dan giden mesajlar (echo)", () => {
  it("webhook gövdesinden yalnızca echo'ları çıkarır", () => {
    const payload = {
      object: "instagram",
      entry: [
        {
          id: "IG-GARAGE",
          messaging: [
            { sender: { id: "IG-GARAGE" }, recipient: { id: "IG-MUSTERI" }, timestamp: t, message: { mid: "m1", text: "Merhaba", is_echo: true } },
            { sender: { id: "IG-MUSTERI" }, recipient: { id: "IG-GARAGE" }, timestamp: t, message: { mid: "m2", text: "Selam" } },
          ],
        },
      ],
    };
    expect(parseInstagramEchoes(payload)).toEqual([{ id: "m1", accountId: "IG-GARAGE", customer: "IG-MUSTERI", text: "Merhaba", timestamp: t }]);
  });

  it("asistanın kendi mesajını tanır, konuşmayı değiştirmez", async () => {
    const { store, key } = await setup();
    expect(await handleInstagramEcho(echo("e1", "Ombre bizde çok aşamalı bir işlem. 18.940 TL'den başlıyor."), { store, wait: noWait })).toBe("own");
    const c = (await store.findConversation(key))!;
    expect(c.status).toBe("bot");
    expect(c.transcript).toHaveLength(2);
  });

  it("çalışanın Instagram'dan yazdığını konuşmaya ekler ve asistanı susturur; tekrar gelirse yok sayar", async () => {
    const { store, key } = await setup();
    expect(await handleInstagramEcho(echo("e2", "Merhaba, ben Bayram; yarın 14:00 uygun mu?"), { store, wait: noWait })).toBe("staff");
    const c = (await store.findConversation(key))!;
    expect(c.status).toBe("handoff");
    expect(c.handoffReason).toContain("Instagram uygulamasından yazdı");
    expect(c.transcript.at(-1)).toMatchObject({ from: "staff", text: expect.stringContaining("ben Bayram") });
    expect(c.history.at(-1)).toEqual({ role: "assistant", content: expect.stringContaining("Instagram'dan yazdı") });
    expect(await handleInstagramEcho(echo("e2", "Merhaba, ben Bayram; yarın 14:00 uygun mu?"), { store, wait: noWait })).toBe("duplicate");
  });

  it("bağlı olmayan hesabı ve konuşması olmayan müşteriyi atlar", async () => {
    const { store } = await setup();
    expect(await handleInstagramEcho({ ...echo("e3", "x"), accountId: "BASKA" }, { store, wait: noWait })).toBe("unknown-business");
    expect(await handleInstagramEcho({ ...echo("e4", "x"), customer: "YENI" }, { store, wait: noWait })).toBe("no-conversation");
  });
});
