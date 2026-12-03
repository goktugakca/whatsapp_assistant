import { runAssistant, type CreateMessage } from "./agent/run";
import { businessIdForPhoneNumber, loadBusiness } from "./business";
import type { Conversation, Store } from "./store";
import { appUrl } from "./calendar";
import {
  downloadInstagramImage,
  fetchInstagramProfile,
  openToken,
  sendInstagramReply,
  type InstagramEcho,
  type InstagramInbound,
} from "./instagram";
import {
  countMediaMarkers,
  historyWindow,
  MAX_IMAGES_PER_CONVERSATION,
  MAX_MEDIA_BYTES,
  mediaMarker,
} from "./media";
import { notifyHandoff } from "./notify";
import { downloadMedia, sendReply, type InboundMessage } from "./whatsapp";

type Outcome =
  | "duplicate"
  | "unknown-business"
  | "handoff"
  | "blocked"
  | "replied"
  | "send-failed";
type Download = () => Promise<{ data: Buffer; mimeType: string }>;

// Kanaldan bağımsız gelen mesaj: işletme bulunmuş, gönderim ve indirme kanala göre verilmiş.
interface Incoming {
  channel: "whatsapp" | "instagram";
  businessId: string;
  from: string;
  contactName?: string;
  resolveName?: () => Promise<string | undefined>; // Adı webhook'ta gelmeyen kanallar için
  text: string;
  image?: { ref: string; download: Download };
  send: (text: string, options: string[]) => Promise<void>;
}

// İlk mesajda KVKK metninin altında sorulan ticari ileti onayı. Düğme metinleri asistanın kendi
// "Evet/Hayır" seçenekleriyle karışmasın diye ayrı.
export const CONSENT_QUESTION = "Randevu sonrası bilgilendirme, yorum ve kampanya mesajları almak ister misiniz?";
export const CONSENT_YES = "Evet, isterim";
export const CONSENT_NO = "Hayır, istemem";

function consentAnswer(text: string): "yes" | "no" | undefined {
  const t = text.trim().toLocaleLowerCase("tr");
  if (t === CONSENT_YES.toLocaleLowerCase("tr")) return "yes";
  if (t === CONSENT_NO.toLocaleLowerCase("tr")) return "no";
  return undefined;
}

type Deps = { store: Store; createMessage?: CreateMessage; notify?: Parameters<typeof notifyHandoff>[2] };

// Fotoğrafı indirip kaydeder. Panelde her zaman görünür; modele sadece konuşma başına sınır
// dolmadıysa gösterilir. İndirilemezse müşterinin metni bir notla devam eder.
async function storeImage(
  message: Incoming,
  conversation: Conversation,
  store: Store,
) {
  if (!message.image) return { text: message.text };
  try {
    const { data, mimeType } = await message.image.download();
    const media = await store.saveMedia({
      businessId: conversation.businessId,
      conversationId: conversation.id,
      mimeType,
      data,
    });
    if (
      countMediaMarkers(historyWindow(conversation.history)) >= MAX_IMAGES_PER_CONVERSATION
    ) {
      const note = "[Müşteri bir fotoğraf daha gönderdi; panelde görülebilir.]";
      return {
        text: [message.text, note].filter(Boolean).join("\n"),
        panelMediaId: media.id,
      };
    }
    return { text: message.text, mediaId: media.id };
  } catch (error) {
    console.error(
      `${message.channel} fotoğrafı indirilemedi:`,
      message.image.ref,
      error,
    );
    const note = "[Müşteri bir fotoğraf gönderdi ama indirilemedi.]";
    return { text: [message.text, note].filter(Boolean).join("\n") };
  }
}

// Gelen mesajın tüm akışı: devredilmiş konuşmada sessiz kal, değilse asistanı çalıştırıp
// yanıtla. Aynı müşterinin art arda gelen mesajları kilit sayesinde sırayla işlenir.
async function handleIncoming(message: Incoming, deps: Deps): Promise<Outcome> {
  const { store } = deps;
  const business = await loadBusiness(store, message.businessId);
  if (!business) return "unknown-business";

  const key = {
    businessId: business.id,
    channel: message.channel,
    contact: message.from,
  };
  return store.withConversationLock(key, async () => {
    const conversation = await store.findOrCreateConversation({
      ...key,
      contactName: message.contactName,
    });
    if (!conversation.contactName && message.resolveName)
      conversation.contactName = await message.resolveName();
    const { text, mediaId, panelMediaId } = await storeImage(
      message,
      conversation,
      store,
    );

    if (
      conversation.status === "handoff" ||
      conversation.status === "blocked"
    ) {
      // Personel devraldı ya da müşteri engellendi: mesajı panelde göster, otomatik yanıt verme.
      // Geçmişe de ekle ki asistan yeniden açıldığında konuşmanın bu kısmını bilsin.
      const shown = mediaId ?? panelMediaId;
      conversation.transcript.push({
        from: "customer",
        text,
        at: new Date().toISOString(),
        mediaId: shown,
      });
      conversation.history.push({
        role: "user",
        content: mediaId
          ? [mediaMarker(mediaId), { type: "text", text: text || "(Fotoğraf)" }]
          : text || "(Fotoğraf)",
      });
      await store.saveConversation(conversation);
      return conversation.status;
    }

    const now = new Date().toISOString();
    // Ticari ileti onayı düğmesine basıldı: kaydet, asistanı çalıştırmadan kısa teşekkür.
    const answer = conversation.marketingConsent === "pending" ? consentAnswer(text) : undefined;
    if (answer) {
      conversation.marketingConsent = answer;
      conversation.marketingConsentAt = now;
      const ack =
        answer === "yes"
          ? "Teşekkürler, tercihiniz kaydedildi. Size nasıl yardımcı olabilirim?"
          : "Tercihiniz kaydedildi; size bilgilendirme ve kampanya mesajı göndermeyeceğiz. Size nasıl yardımcı olabilirim?";
      conversation.transcript.push({ from: "customer", text, at: now }, { from: "assistant", text: ack, at: now });
      conversation.history.push({ role: "user", content: text }, { role: "assistant", content: ack });
      await store.saveConversation(conversation);
      try {
        await message.send(ack, []);
      } catch (error) {
        console.error(`${message.channel} onay yanıtı gönderilemedi:`, error);
      }
      return "replied";
    }

    // İlk kez yazan müşteriye KVKK bilgilendirmesi ve ticari ileti onayı sorusu (bir kez).
    let notice: string | undefined;
    if (conversation.transcript.length === 0 && conversation.marketingConsent === undefined && (business.welcomeNotice || business.googleReviewUrl)) {
      notice = [business.welcomeNotice?.trim(), CONSENT_QUESTION].filter(Boolean).join("\n\n");
      conversation.marketingConsent = "pending";
      try {
        await message.send(notice, [CONSENT_YES, CONSENT_NO]);
      } catch (error) {
        console.error(`${message.channel} KVKK bilgilendirmesi gönderilemedi:`, error);
      }
    }

    const wasBot = conversation.status === "bot";
    const customerEntry = conversation.transcript.length; // runAssistant müşterinin mesajını buraya ekler
    const { reply, options, appointments } = await runAssistant({
      business,
      conversation,
      store,
      text,
      mediaId,
      createMessage: deps.createMessage,
    });
    // Sınır dolduğu için modele gösterilmeyen fotoğraf panelde yine de görünsün.
    if (panelMediaId)
      conversation.transcript[customerEntry].mediaId = panelMediaId;
    // Bilgilendirme müşterinin ilk mesajından hemen sonra, asistanın yanıtından önce gitti.
    if (notice) conversation.transcript.splice(customerEntry + 1, 0, { from: "assistant", text: notice, at: now });
    await store.saveConversation(conversation);
    // Asistan bu turda konuşmayı personele bıraktıysa işletmeye haber ver (engellemede değil).
    const after = conversation.status as Conversation["status"]; // runAssistant durumu değiştirmiş olabilir
    if (wasBot && after === "handoff") await notifyHandoff(business, conversation, deps.notify);
    // Oluşan randevu için takvime ekleme sayfasının bağlantısı yanıta eklenir.
    const base = appUrl();
    const links = base
      ? appointments.map(
          (a) => `📅 Randevu ve takvime ekle: ${base}/randevu/${a.id}`,
        )
      : [];
    try {
      await message.send([reply, ...links].join("\n\n"), options);
    } catch (error) {
      // Yanıt üretildi ama gidemedi (Meta hatası, süresi dolmuş anahtar…). Konuşma zaten
      // kaydedildi; yeniden denemek müşteri mesajını ikinci kez işlerdi. Personel görsün.
      console.error(`${message.channel} yanıtı gönderilemedi:`, error);
      conversation.status = "handoff";
      conversation.handoffReason = "Asistanın yanıtı müşteriye gönderilemedi (teknik hata); lütfen siz yazın.";
      conversation.transcript.push({ from: "staff", text: "[Yukarıdaki yanıt müşteriye ulaşmadı.]", at: new Date().toISOString() });
      await store.saveConversation(conversation);
      return "send-failed";
    }
    return "replied";
  });
}

// İşleme başarısız olursa "görüldü" işareti geri alınır: Meta aynı mesajı yeniden gönderir
// ve tekrar denenir. (Süre aşımıyla kesilen işler geri alınamaz; o yüzden webhook mesajları
// paralel işler.)
async function retryable<T>(
  store: Store,
  seenId: string,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    await store.forgetMessage(seenId).catch(() => {});
    throw error;
  }
}

// WhatsApp: tekrarları ele, numaradan işletmeyi bul.
export async function handleInboundMessage(
  message: InboundMessage,
  deps: Deps & {
    send?: typeof sendReply;
    download?: (mediaId: string) => Promise<{ data: Buffer; mimeType: string }>;
  },
): Promise<Outcome> {
  if (!(await deps.store.markMessageSeen(message.id))) return "duplicate";
  const businessId = businessIdForPhoneNumber(message.phoneNumberId);
  if (!businessId) {
    console.warn(
      "Bilinmeyen phone_number_id; WHATSAPP_PHONE_NUMBER_ID ile aynı mı?",
      message.phoneNumberId,
    );
    return "unknown-business";
  }
  const send = deps.send ?? sendReply;
  const download =
    deps.download ?? ((id: string) => downloadMedia(id, MAX_MEDIA_BYTES));
  const image = message.image;
  return retryable(deps.store, message.id, () =>
    handleIncoming(
      {
        channel: "whatsapp",
        businessId,
        from: message.from,
        contactName: message.contactName,
        text: message.text,
        image: image && {
          ref: image.mediaId,
          download: () => download(image.mediaId),
        },
        send: (text, options) =>
          send({
            phoneNumberId: message.phoneNumberId,
            to: message.from,
            text,
            options,
          }),
      },
      deps,
    ),
  );
}

// Instagram: hesap kimliğinden bağlı işletmeyi ve erişim anahtarını bul.
export async function handleInstagramMessage(
  message: InstagramInbound,
  deps: Deps & { fetchImpl?: typeof fetch },
): Promise<Outcome> {
  if (!(await deps.store.markMessageSeen(`ig:${message.id}`)))
    return "duplicate";
  const account = await deps.store.findInstagramAccount(message.accountId);
  if (!account) {
    console.warn(
      "Bağlı olmayan Instagram hesabından mesaj:",
      message.accountId,
    );
    return "unknown-business";
  }
  const { fetchImpl } = deps;
  const url = message.imageUrl;
  return retryable(deps.store, `ig:${message.id}`, async () => {
    const token = openToken(account.sealedToken);
    return handleIncoming(
      {
        channel: "instagram",
        businessId: account.businessId,
        from: message.from,
        resolveName: () =>
          fetchInstagramProfile(token, message.from, fetchImpl),
        text: message.text,
        image: url
          ? {
              ref: message.id,
              download: () =>
                downloadInstagramImage(url, MAX_MEDIA_BYTES, fetchImpl),
            }
          : undefined,
        send: (text, options) =>
          sendInstagramReply({
            token,
            to: message.from,
            text,
            options,
            fetchImpl,
          }),
      },
      deps,
    );
  });
}

// Instagram echo: işletme hesabından giden mesaj. Asistanın ya da panelin gönderdiği metinler
// konuşmada zaten kayıtlıdır; eşleşmeyen bir metin salon çalışanının Instagram uygulamasından
// yazdığı anlamına gelir: konuşmaya eklenir ve asistan o konuşmada susar (personele bırakılır).
const NORMALIZE = (t: string) => t.replace(/\s+/g, " ").trim();
export const ECHO_WAIT_MS = 4000;

export async function handleInstagramEcho(
  echo: InstagramEcho,
  deps: { store: Store; wait?: (ms: number) => Promise<void> },
): Promise<"duplicate" | "unknown-business" | "own" | "no-conversation" | "staff"> {
  const { store } = deps;
  if (!(await store.markMessageSeen(`igecho:${echo.id}`))) return "duplicate";
  const account = await store.findInstagramAccount(echo.accountId);
  if (!account) return "unknown-business";
  // Asistanın kendi mesajı gönderildikten hemen sonra kaydedilir; echo daha önce gelebilir.
  await (deps.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(ECHO_WAIT_MS);
  const key = { businessId: account.businessId, channel: "instagram" as const, contact: echo.customer };
  return store.withConversationLock(key, async () => {
    const conversation = await store.findConversation(key);
    if (!conversation) return "no-conversation";
    const text = NORMALIZE(echo.text);
    const since = echo.timestamp - 10 * 60_000;
    const ours = conversation.transcript.some(
      (t) => t.from !== "customer" && Date.parse(t.at) >= since && NORMALIZE(t.text).includes(text),
    );
    if (ours) return "own";
    const at = new Date(echo.timestamp).toISOString();
    conversation.transcript.push({ from: "staff", text: `${echo.text} (Instagram'dan yazıldı)`, at });
    conversation.history.push({ role: "assistant", content: `[İşletme personeli Instagram'dan yazdı] ${echo.text}` });
    if (conversation.status === "bot") {
      conversation.status = "handoff";
      conversation.handoffReason = "Salon çalışanı Instagram uygulamasından yazdı; asistan bu konuşmada sustu. Asistanın devam etmesini isterseniz panelden açın.";
    }
    await store.saveConversation(conversation);
    return "staff";
  });
}
