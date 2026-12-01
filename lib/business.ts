// İşletme yapılandırması. Randevuyla çalışan her işletme (kuaför, berber, tırnak salonu,
// klinik…) bu yapıyla tanımlanır. Başlangıç değerleri lib/businesses/ altında; işletme
// panelden değiştirdiğinde güncel hali veritabanında tutulur (loadBusiness).

import { barber } from "./businesses/barber";
import { dentalClinic } from "./businesses/dental-clinic";
import { garageAnkara } from "./businesses/garage-ankara";
import { hairSalon } from "./businesses/hair-salon";
import { nailSalon } from "./businesses/nail-salon";
import { validateBusiness } from "./business-schema";
import { applyDiscount } from "./price-text";
import { localDate } from "./week";
import type { Store } from "./store";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Pazar

export type PhotoQuotePolicy = "staff" | "assistant" | "examples";

export type BusinessType = "hair_salon" | "barber" | "nail_salon" | "dental_clinic";

export interface Service {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceInfo: string; // Serbest metin: "450–750 TL" gibi. Asistan fiyat olarak sadece bunu söyler.
  // Süre şablonları (lib/schedule.ts): "D30 A30 D30" — D uzman dolu, A müşteri bekliyor (uzman
  // boşta, araya randevu alınabilir). Birden fazlaysa ilki kısa, sonuncusu uzun profil.
  // Yoksa durationMinutes boyunca dolu. Varsa durationMinutes en uzun şablonun süresidir.
  profiles?: string[];
}

export interface WorkingHours {
  day: Weekday;
  open: string; // "09:00"
  close: string; // "18:00"
}

// Randevu verilen kişi (usta, kuaför, hekim). Hiç çalışan tanımlanmamışsa işletme
// tek bir takvim gibi davranır: aynı anda tek randevu.
export interface Staff {
  id: string;
  name: string;
  serviceIds: string[];
  workingHours?: WorkingHours[]; // Tanımlı değilse işletmenin saatleri geçerli
  // Hizmet kimliği -> bu çalışanın fiyatı. Olmayan hizmette hizmetin genel fiyatı geçerli.
  prices?: Record<string, string>;
  // Bu çalışanın yalnızca açıkça istendiğinde yaptığı hizmetler ("fark etmez" seçiminde ona
  // verilmez; ör. tesettürlü müşteriye her işlemi yapan uzman). serviceIds'te de yer alır.
  onRequestServiceIds?: string[];
}

export interface Campaign {
  percent: number;
  until?: string;
}

export interface Business {
  id: string;
  type: BusinessType;
  name: string;
  city: string;
  address: string;
  mapsUrl?: string;
  utcOffset: string; // "+03:00" (Türkiye 2016'dan beri sabit UTC+3)
  languages: string[];
  whatsappPhoneNumberId?: string; // Meta'nın verdiği phone_number_id; webhook'ta işletmeyi bulmak için
  services: Service[];
  staff: Staff[];
  workingHours: WorkingHours[];
  slotMinutes: number;
  faq: { q: string; a: string }[];
  policies: string[]; // Asistanın uyması gereken işletmeye özel kurallar
  // Müşteri fotoğraf gönderip fiyat sorduğunda: "staff" fotoğraf ustaya gider, fiyatı o yazar
  // (varsayılan); "assistant" asistan fotoğrafa bakıp listedeki kademelerden ön fiyat söyler;
  // "examples" salonun geçmiş örneklerine (lib/photo-quote.ts) bakarak ön fiyat söyler.
  photoQuotes?: PhotoQuotePolicy;
  // Asistan bir konuşmayı personele bıraktığında WhatsApp'tan haber verilecek numara (lib/notify.ts).
  notifyPhone?: string;
  // İndirim kampanyası: tüm fiyatlar bu oranda düşük söylenir (eski ve yeni fiyat birlikte).
  // until (YYYY-MM-DD, işletmenin yerel tarihi) dahil geçerlidir; boşsa sahibi kapatana kadar.
  campaign?: Campaign;
  // Müşteri ilk kez yazdığında gönderilen bilgilendirme (KVKK aydınlatma) metni; altına ticari
  // ileti onayı sorusu (Evet/Hayır) eklenir.
  welcomeNotice?: string;
  // Salonda aynı anda en fazla müşteri (boya bekleyenler dahil). Boşsa sınır yok.
  maxConcurrentCustomers?: number;
  // Müşteri asistanın son mesajına yanıt vermezse ~23 saat sonra gönderilen tek takip mesajı
  // ({isim} müşterinin adıyla değişir). Boşsa takip gönderilmez.
  followUpMessage?: string;
  // İşletmeye özel konuşma, satış ve süre kuralları (serbest metin); asistanın istemine girer.
  playbook?: string;
  // Randevunun ertesi günü müşteriden yorum istenirken gönderilen Google yorum bağlantısı.
  googleReviewUrl?: string;
  // Gerçek pilot işletme (örnek değil): herkese açık demoda gösterilmez. Kodda tanımlıdır,
  // panelden değiştirilemez.
  pilot?: boolean;
}

// Diş kliniğinde fotoğraftan değerlendirme teşhis sayılır; her zaman hekime gider.
export function photoQuotePolicy(business: Business): PhotoQuotePolicy {
  return business.type === "dental_clinic" ? "staff" : (business.photoQuotes ?? "staff");
}

// Şu an geçerli kampanya (oran > 0 ve bitiş tarihi geçmemiş).
export function activeCampaign(business: Business, now: Date = new Date()): Campaign | undefined {
  const c = business.campaign;
  if (!c || !(c.percent > 0)) return undefined;
  if (c.until) {
    if (localDate(now, business.utcOffset) > c.until) return undefined;
  }
  return c;
}

// Listede yazan fiyat (kampanyasız); çalışan belliyse ve ona özel fiyat girilmişse o.
export function listPriceFor(business: Business, serviceId: string, staffId?: string): string | undefined {
  const own = business.staff.find((s) => s.id === staffId)?.prices?.[serviceId]?.trim();
  return own || business.services.find((s) => s.id === serviceId)?.priceInfo;
}

// Müşteriye söylenecek fiyat: kampanya varsa eski ve indirimli fiyat birlikte.
export function priceFor(business: Business, serviceId: string, staffId?: string, now?: Date): string | undefined {
  const price = listPriceFor(business, serviceId, staffId);
  return price && withCampaign(business, price, now);
}

export function withCampaign(business: Business, price: string, now?: Date): string {
  const campaign = activeCampaign(business, now);
  if (!campaign) return price;
  const discounted = applyDiscount(price, campaign.percent);
  return discounted === price ? price : `${price} yerine kampanyayla %${campaign.percent} indirimli: ${discounted}`;
}

// Örnek işletmeler: demo ve panelde listelenir, ayarı hiç kaydedilmemişse başlangıç değeri.
export const businesses: Business[] = [hairSalon, barber, nailSalon, dentalClinic, garageAnkara];

// Herkese açık /demo sayfasında denenebilen örnek işletmeler (pilot salonlar hariç).
export const demoBusinesses: Business[] = businesses.filter((b) => !b.pilot);

export function getDefaultBusiness(id: string): Business | undefined {
  return businesses.find((b) => b.id === id);
}

// İşletmenin güncel hali: panelden kaydedilmiş ayar varsa o, yoksa başlangıç değeri.
export async function loadBusiness(store: Store, id: string): Promise<Business | undefined> {
  // Demo randevuları "<id>#demo" takvim kimliğiyle kaydedilir (lib/agent/tools.ts); işletme aynı.
  const businessId = id.split("#")[0];
  const fallback = getDefaultBusiness(businessId);
  const saved = await store.getBusinessSettings(businessId);
  if (!saved) return fallback;
  // Kayıt eski bir şemadan kalmış olabilir; eksik alanlar varsayılandan tamamlanır, yine de
  // geçersizse asistan çökmesin diye varsayılana dönülür ve loglanır.
  const merged = { ...fallback, ...saved } as Business;
  const result = validateBusiness(merged);
  if (result.ok) return result.business;
  console.error("İşletme ayarı geçersiz, varsayılana dönüldü:", businessId, result.errors);
  return fallback;
}

// Pilotta tek bir WhatsApp numarası, WHATSAPP_BUSINESS_ID ile seçilen işletmeye bağlanır.
export function businessIdForPhoneNumber(phoneNumberId: string): string | undefined {
  const explicit = businesses.find((b) => b.whatsappPhoneNumberId === phoneNumberId);
  if (explicit) return explicit.id;
  if (phoneNumberId && phoneNumberId === process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return process.env.WHATSAPP_BUSINESS_ID ?? businesses[0].id;
  }
  return undefined;
}

export function phoneNumberIdFor(business: Business): string | undefined {
  if (business.whatsappPhoneNumberId) return business.whatsappPhoneNumberId;
  const connectedId = process.env.WHATSAPP_BUSINESS_ID ?? businesses[0].id;
  return business.id === connectedId ? process.env.WHATSAPP_PHONE_NUMBER_ID : undefined;
}
