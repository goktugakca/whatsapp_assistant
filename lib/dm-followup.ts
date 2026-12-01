import { businesses, loadBusiness, phoneNumberIdFor, type Business } from "./business";
import { openToken, sendInstagramReply } from "./instagram";
import type { Conversation, Store } from "./store";
import { sendText } from "./whatsapp";

// Yanıtsız kalan konuşmaya tek takip mesajı. Asistan son sözü söylemiş, müşteri yazmamışsa,
// müşterinin son mesajından ~23 saat sonra (Meta'nın 24 saatlik serbest mesaj penceresi
// kapanmadan) işletmenin takip metni gider. Saatlik görevle çalışır (app/api/cron/takip).
// 7 günlük son mesaj otomatik değil: pencere kapandığı için panelde personele listelenir.

const HOUR = 60 * 60_000;
export const FOLLOW_UP_FROM = 22 * HOUR; // Bu kadar sessizlikten sonra
export const FOLLOW_UP_UNTIL = 23.5 * HOUR; // Pencere kapanmadan önce son fırsat

export type FollowUpDeps = { sendText?: typeof sendText; sendInstagram?: typeof sendInstagramReply };

function lastCustomerAt(c: Conversation): number | undefined {
  for (let i = c.transcript.length - 1; i >= 0; i--) if (c.transcript[i].from === "customer") return Date.parse(c.transcript[i].at);
  return undefined;
}

// Takip gönderilecek konuşma mı? (Kilitsiz ön eleme ve kilit altında son kontrol için.)
export function needsFollowUp(c: Conversation, now: Date): boolean {
  if (c.status !== "bot" || (c.channel !== "whatsapp" && c.channel !== "instagram")) return false;
  if (c.marketingConsent === "no") return false;
  const last = c.transcript.at(-1);
  if (!last || last.from !== "assistant") return false;
  const customerAt = lastCustomerAt(c);
  if (customerAt === undefined) return false;
  if (c.followUpAt && Date.parse(c.followUpAt) > customerAt) return false; // bu sessizlik için zaten gönderildi
  const age = now.getTime() - customerAt;
  return age >= FOLLOW_UP_FROM && age < FOLLOW_UP_UNTIL;
}

export function followUpText(business: Business, c: Conversation): string | undefined {
  const template = business.followUpMessage?.trim();
  if (!template) return undefined;
  const first = c.contactName?.trim().split(/\s+/)[0];
  const text = first ? template.replaceAll("{isim}", first) : template.replace(/\{isim\}\s*/g, "");
  return text.charAt(0).toLocaleUpperCase("tr") + text.slice(1);
}

export interface FollowUpReport {
  sent: number;
  failed: { id: string; error: string }[];
}

export async function sendDueFollowUps(params: { store: Store; now?: Date; deps?: FollowUpDeps }): Promise<FollowUpReport> {
  const { store } = params;
  const now = params.now ?? new Date();
  const deps = params.deps ?? {};
  const report: FollowUpReport = { sent: 0, failed: [] };
  const since = new Date(now.getTime() - 25 * HOUR).toISOString();

  for (const base of businesses) {
    const business = await loadBusiness(store, base.id);
    if (!business?.followUpMessage?.trim()) continue;
    // Upcoming randevusu olan (randevuyu almış) müşteriye takip gitmez.
    const upcoming = new Set(
      (await store.listAppointments(business.id, { from: now.toISOString(), to: new Date(now.getTime() + 365 * 24 * HOUR).toISOString() })).map(
        (a) => a.contact,
      ),
    );
    const candidates = (await store.listConversations(business.id, { since })).filter((c) => needsFollowUp(c, now) && !upcoming.has(c.contact));
    for (const candidate of candidates) {
      try {
        const sent = await store.withConversationLock(candidate, async () => {
          const c = await store.getConversation(candidate.id);
          if (!c || !needsFollowUp(c, now)) return false;
          const text = followUpText(business, c);
          if (!text) return false;
          if (c.channel === "whatsapp") {
            const phoneNumberId = phoneNumberIdFor(business);
            if (!phoneNumberId) throw new Error("WhatsApp numarası bağlı değil");
            await (deps.sendText ?? sendText)({ phoneNumberId, to: c.contact, text });
          } else {
            const account = await store.getInstagramAccount(business.id);
            if (!account) throw new Error("Instagram hesabı bağlı değil");
            await (deps.sendInstagram ?? sendInstagramReply)({ token: openToken(account.sealedToken), to: c.contact, text });
          }
          const at = now.toISOString();
          c.followUpAt = at;
          c.transcript.push({ from: "assistant", text, at });
          c.history.push({ role: "user", content: "[Müşteri yaklaşık bir gündür yanıt vermedi; sistem takip mesajı gönderdi.]" }, { role: "assistant", content: text });
          await store.saveConversation(c);
          return true;
        });
        if (sent) report.sent++;
      } catch (error) {
        report.failed.push({ id: candidate.id, error: (error as Error).message.slice(0, 300) });
      }
    }
  }
  return report;
}

// Panelde "son nazik mesaj" hatırlatması: takip gönderilmiş, müşteri hâlâ yazmamış ve son
// mesajının üzerinden 7 gün geçmiş konuşmalar (14 güne kadar). Meta penceresi kapalı olduğu
// için personel bunu uygulamadan elle gönderir.
export function dueForLastNudge(c: Conversation, now: Date): boolean {
  if (!c.followUpAt || c.status === "blocked") return false;
  const customerAt = lastCustomerAt(c);
  if (customerAt === undefined || Date.parse(c.followUpAt) < customerAt) return false;
  const age = now.getTime() - customerAt;
  return age >= 7 * 24 * HOUR && age < 14 * 24 * HOUR;
}
