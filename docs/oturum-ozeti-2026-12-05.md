# Oturum özeti — 24 Kasım – 5 Aralık 2026 (bulut oturumu → yerel oturum)

Bu dosya, bulut oturumunda yapılan, kararlaştırılan ve bekleyen her şeyin eksiksiz dökümüdür. Yeni oturum
önce bunu, sonra `docs/devir-notu.md`'yi okumalı. Şifre/token **değerleri** burada yok; nerede durdukları yazılı.

Kullanıcıyla **Türkçe** konuşulur. Kullanıcı adım adım, ekran görüntüsüyle ilerlemeyi seviyor; maliyete
duyarlı (ör. 160 $'lık alan adını pahalı buldu); hız istiyor ama canlıyı bozacak adımlarda onay bekliyor.

---

## 1. Ürün ve altyapı

- **Ürün**: Türkiye'deki kuaför/berber/tırnak/klinik işletmeleri için WhatsApp + Instagram yapay zekâ resepsiyonisti.
  Kod adı/marka şu an **"Sırada"**; **"Karşıla" olarak yeniden adlandırılacak** (bkz. §9).
- **Depo**: `goktugakca/whatsapp_assistant`, her şey `main`'de. Yan dallar (`kampanya-gecikme-yorum`,
  `next-guvenlik`, `sure-sablonlari`, `arsiv-ice-aktarma`, `ig-personel-yaniti`, `sifre-degistir`) birleşti.
- **Yığın**: Next.js **16.4.6** (App Router, server actions; `AGENTS.md`: kod yazmadan önce
  `node_modules/next/dist/docs/`), Neon Postgres (`pg`), Anthropic SDK (model `claude-haiku-5-5`, düşük efor),
  zod, Vitest + PGlite.
- **Yayın**: Vercel projesi `whatsapp-assistant` (proje `prj_gSOUrzEwlHRv1gwEJ2ZndX64Ko7P`, takım
  `team_eHKIe44Ts6kftIycVqmT09Yv`). `main`'e push → otomatik production. `vercel-build` önce
  `scripts/migrate.mjs` ile `lib/db/schema.sql`'i uygular (yalnız `add column if not exists` vb. — idempotent).
  Ortam değişkeni değişince yeniden dağıtım gerekir (API: `POST /v13/deployments?forceNew=1` ile son
  production dağıtımının `deploymentId`'si + `target: production`).
- **Canlı adres**: **https://sirada.akcalabs.com** (Cloudflare'de `akcalabs.com`, `sirada` CNAME → Vercel, DNS only).
  Eski `whatsapp-assistant-phi-ecru.vercel.app` hâlâ açık ama Türkiye'de bazı ağlarda erişilemiyor.
- **Sağlık**: `/api/health` → database, anthropic, whatsapp (+ `whatsappTokenProblem` bozuk anahtarda),
  instagram, panelPassword, separateSecrets.
- **Zamanlanmış görev** (`vercel.json`): yalnız günlük `0 15 * * *` (`/api/cron/reminders`: yarınki hatırlatmalar,
  dünkü Google yorum istekleri, Instagram anahtar yenileme, eski mesaj kimliklerini silme).
  **Saatlik `/api/cron/takip` (23. saat takip) zamanlanmadı** — Vercel planı (Hobby/Pro) bilinmiyor; Hobby'de
  saatlik cron yayını bozar. Pro ise `vercel.json`'a ekle; Hobby ise GitHub Actions ile saatlik `CRON_SECRET`'lı istek.
- **Panel**: `admin` (Vercel `PANEL_PASSWORD`; 24 Kasım'da yenilendi) tüm işletmeleri görür. İşletme kullanıcıları
  yalnız kendi işletmesini görür.

## 2. Gizli değerler nerede (değerleri yazılmadı)

| Değer | Nerede | Not |
|---|---|---|
| `PANEL_PASSWORD` (admin) | Vercel env (sensitive) | 24 Kasım'da üretildi, kullanıcıya iletildi |
| Garage panel şifresi (`garage`) | Kullanıcıya iletildi; bulut scratchpad'de vardı | Salon ilk girişte **Şifre** bölümünden değiştirecek |
| `WHATSAPP_VERIFY_TOKEN` | Vercel env | 24 Kasım'da yenilendi; Meta'daki iki webhook'ta aynısı |
| `WHATSAPP_ACCESS_TOKEN` | Vercel env | **sirada-sistem** sistem kullanıcısının süresiz jetonu (4 Aralık) |
| `ANTHROPIC_API_KEY` | Vercel env | 24 Kasım'da eskisi **süresi dolduğu için** yenilendi; **yenisinin bitiş tarihi teyit edilmedi** |
| `WHATSAPP_BUSINESS_ID` | Vercel env = `garage-ankara` | Test numarasına gelen mesajlar Garage'a düşer |
| `APP_URL` | Vercel env = `https://sirada.akcalabs.com` | Takvim/randevu linkleri, Instagram OAuth dönüşü |
| Cloudflare API token | Bulut ortamının "network secret"ı | Yalnız `akcalabs.com` zone'u; `karsila.tr` eklenmeli |
| Vercel API token | Bulut ortamının "network secret"ı | 30 gün; iş bitince silinebilir |

Yerel oturumda Vercel/Cloudflare API'leri bu tokenlar olmadan çalışmaz; Vercel CLI (`vercel login`) ve
Cloudflare panosu kullanılabilir.

## 3. Meta (uygulama "Sırada Asistan", App ID 2982859315409733, portföy "Sırada")

- Uygulama **Published**. Webhook'lar:
  - WhatsApp: `https://sirada.akcalabs.com/api/whatsapp/webhook`
  - Instagram: `https://sirada.akcalabs.com/api/instagram/webhook`
- Instagram business login: redirect `…/api/instagram/callback`, deauthorize `…/api/instagram/deauthorize`,
  data deletion `…/api/instagram/data-deletion`. Uygulama ayarları: gizlilik `…/gizlilik`, veri silme
  `…/gizlilik#veri-silme`, App domains'e `sirada.akcalabs.com` eklendi (eski vercel.app de duruyor).
- **WhatsApp numarası hâlâ Meta test numarası `+1 555 152 0576`**; yalnız "To" listesindeki ≤5 numaraya yazabilir
  (kullanıcının numarası ekli; Rüzgar Demirkıran adlı biri de denedi). Gerçek müşteriler WhatsApp'tan yazamaz.
- **Sistem kullanıcısı `sirada-sistem`** (Admin): atanan varlıklar = Sırada Asistan (tam), Test WhatsApp Account (tam).
  Süresiz jeton üretildi ve Vercel'e girildi; **4 Aralık'ta WhatsApp'tan gerçek cevap geldi** (çalışıyor).
  İlk denemede jeton "…" ile kısaltılmış kopyalanmıştı (ByteString hatası) → koda temizleme eklendi.
- **Instagram**: Garage'ın Instagram hesabı "Instagram Test Kullanıcısı" olarak eklendi — **beklemede**.
  Garage instagram.com/accounts/manage_access → Test kullanıcısı davetleri'nden kabul edecek. Sonra panelde
  Ayarlar → Instagram'ı bağla (gizli pencerede, Garage hesabıyla). Kullanıcının kendi hesabı `goktugakca` da
  tester; Garage bağlanınca kullanıcı kendi hesabını manage_access → Aktif → "Sırada Asistan-IG" → Kaldır yapacak.
  Meta Business Suite gelen kutusu otomasyonları (anında yanıt, uzakta, SSS) Garage'da kapatılmalı.
- **Alert Inbox'ta 1 okunmamış uyarı** — bakılmadı.

## 4. Bu oturumda yazılan özellikler (hepsi canlıda)

1. **Kampanya** (`Business.campaign {percent, until?}`, `lib/price-text.ts applyDiscount`, `lib/business.ts
   priceFor/withCampaign/activeCampaign`): tüm fiyatlar % indirimli; asistan "X TL yerine kampanyayla %N indirimli: Y TL"
   der. Kişiye özel indirim/pazarlık yok (Garage raporu kuralı). Ayarlar → Kampanya.
2. **Gecikme mesajı** (`lib/followups.ts sendLateNotice`, panel randevu listesinde "Gecikiyor" düğmesi, randevu
   saatinden sonra 3 saat): müşteriye "yolda mısınız?" mesajı, randevu başına bir kez (`late_notice_at`).
3. **Google yorum isteği** (`sendYesterdayReviewRequests`, günlük görev): dünkü randevulara, işletme
   `googleReviewUrl` girdiyse ve müşteri **ticari ileti onayı "yes"** ise. "5 yıldız" istenmez (Google politikası).
4. 24 saat penceresi kapalıysa WhatsApp şablon gerekir: `WHATSAPP_LATE_TEMPLATE`, `WHATSAPP_REVIEW_TEMPLATE`
   (henüz Meta'ya gönderilmedi/onaylanmadı); yoksa panelde açıklayıcı hata.
5. **İlk mesaj KVKK metni** (`Business.welcomeNotice`) + **ticari ileti onayı** düğmeleri "Evet, isterim / Hayır,
   istemem" (`lib/inbound.ts`; `Conversation.marketingConsent pending/yes/no`). Asistanın kendi "Evet"i onay sayılmaz.
6. **Randevu kartı** (takvimde randevuya tıklayınca, `app/panel/takvim/page.tsx AppointmentDetail`): telefon,
   kanal, önceki ziyaretler, söylenen fiyat, onay durumu, not, salonun eski kayıtları, **alınan ücret** girişi
   (`paid_amount`, yeşil vurgu), süre profili değiştirme.
7. **Söylenen fiyat** (`Appointment.quotedPrice`): son 14 günde fotoğrafa ön fiyat verildiyse o, yoksa liste fiyatı
   (+ ek hizmetler). **Aylık özet**: "Alınan ücret" kartı; tahmini ciro = alınan ücret → söylenen fiyat → liste fiyatı.
8. **Süre şablonları** (`lib/schedule.ts`): hizmete `profiles: ["D30 A30 D30", …]` (D uzman dolu, A müşteri
   bekliyor; ilki kısa, sonuncusu uzun). Randevu `busy` dilimlerini, `profile`, `extraServiceIds` saklar.
   Çakışma yalnız aynı uzmanın dolu dilimlerine bakar → boya beklerken araya randevu. **Salon kapasitesi**
   (`maxConcurrentCustomers`, bekleyenler dahil). **Veritabanındaki aralık çakışma kısıtı kaldırıldı**; denetim
   `PostgresStore` içinde `withLock("booking:<işletme>")` altında uygulamada (`appointmentFits`). Panel: şablon
   alanı + önizleme, kapasite, elle randevuda profil seçimi, takvimde taralı bekleme aralıkları.
9. **Asistan**: `check_availability`/`book_appointment` araçlarında `profile` ve `extra_service_ids`; istemde
   profil kuralları (emin değilsen en uzun), ek hizmet, işletmeye özel **`playbook`** (konuşma/satış/süre
   kuralları, 12.000 karakter), uzmanın **`onRequestServiceIds`** ("fark etmez"de verilmez, yalnız istenirse).
10. **23. saat takip** (`lib/dm-followup.ts`, `/api/cron/takip`): asistan son sözü söylemiş, müşteri 22–23,5 saattir
    yazmamışsa `followUpMessage` bir kez gider (randevusu olana, devredilmiş/engellenmişe, onay "no" olana gitmez).
    7. gün "son nazik mesaj" panelde liste (personel uygulamadan elle gönderir). **Zamanlama bekliyor** (§1).
11. **Arşiv içe aktarma** (`lib/archive-import.ts`, yalnız yönetici, Ayarlar sayfası): JSON → `customer_history`
    tablosu (takvim/ciro/mesaj etkilenmez) + planlı randevular "teyit gerekli" notuyla takvime; `external_ref` ile
    tekrar aktarım çift kayıt yapmaz; ustasız kayıt (`BookingRules.unassigned`) yalnız kapasiteye sayılır.
    Asistan eski müşteriyi tanır (ayrıntı/eski fiyat söylemez).
12. **Instagram echo** (`parseInstagramEchoes`, `handleInstagramEcho`): salon çalışanı Instagram uygulamasından
    yazınca mesaj konuşmaya "(Instagram'dan yazıldı)" eklenir, asistan susar (handoff). Asistanın kendi mesajları
    metin eşleşmesi + konuşma kilidiyle ayırt edilir. **Gerçek hesapla henüz denenmedi.**
13. **WhatsApp anahtarı temizleme** (`cleanToken`): boşluk, satır sonu, tırnak, "Bearer" atılır; ASCII dışı → hata.
14. **Şifremi değiştir** (`/panel/sifre`): işletme kullanıcısı kendi şifresini değiştirir; diğer cihazlardaki
    oturumlar düşer (`panel_users.password_changed_at`, oturumda `iat`). Canlıda uçtan uca denendi.
15. **Next.js 16.3 → 16.4.6** güvenlik yaması.
16. Önceki eksikler (A1–A15 vb.) daha önceki oturumlarda yapılmıştı; `docs/eksikler.md`.

Testler: 252 (`npx vitest run`), `npm run typecheck`, `npx eslint .`, `npx next build` (ajan ortamında ilk denemede
"upgrade nudge" ile durabilir; tekrar çalıştır). Yeni test dosyaları: `followups`, `schedule`, `garage-preset`,
`dm-followup`, `archive-import`, `instagram-echo`.

## 5. Garage Ankara (`garage-ankara`, pilot) — durum

- Panel kullanıcısı **`garage`**; yalnız Garage'ı görür (canlıda doğrulandı). Tek hesap, çalışan başına giriş yok
  (kullanıcının kararı).
- **Hazır ayar uygulandı** (`lib/businesses/garage-ankara-preset.ts`, Ayarlar'daki "Hazır ayarı uygula"):
  - 44 hizmet, hepsi süre şablonlu; salonun fiyatları korundu. Fiyatı boş olanlar: Kahkül kesimi, Mikro kaynak,
    Kaynak sökümü, Gelin Saç, Gelin Makyaj, Nişan/davet saçı, Davet/nişan makyajı, Ombre/yoğun paket, Kurşuni (ön açma
    dahil), Kapsamlı renk düzeltme, Kaş alımı, Dudak üstü, Yüz alımı, Manikür+kalıcı oje, Jel, Protez, Oje/protez sökümü.
  - Uzmanlar: **Bayram, Okan** (saçla ilgili her şey), **Kadir** (dip boya, bütün boya, bakım), **Aleyna** (aynı +
    tesettürlü müşteriye saçla ilgili her şey, yalnız istenirse), **Dila** (makyaj, kaş, yüz, tırnak; aynı anda 1 kişi).
  - Kapasite **8**, adres "Prof. Dr. Ahmet Taner Kışlalı Mah. 2818. Cd. No:75, Çankaya", playbook = Hurşit Yücel'in
    "DM'den Randevuya Süreç Raporu" (10 Kasım; ücretsiz saç analizi daveti, fiyat aralığı, emoji kuralı, hazır mesajlar)
    + süre kuralları, takip metni.
  - Çalışma saatleri **hâlâ geçici** Pzt–Cmt 10:00–20:00; **Pazar kapalı ama arşivde Pazar randevuları var**.
- Panelde yer tutucu "Mehmet Bey" ve "Ahmet Bey" silindi. **Ahmet Bey gerçek çalışan** (arşivde müşteriler istiyor;
  "her zaman gelmiyor") — kullanıcı ekibe sorup bildirecek, sonra geri eklenecek.
- **Randevu grubu arşivi** (WhatsApp "Garage Ankara Randevular" grubu, Temmuz–Aralık) aktarıldı: 397 müşterinin 494
  eski kaydı + 4–12 Aralık 10 planlı randevu (Dila'ya 1 kalıcı oje, diğerleri ustasız; 7 Aralık 13:30 Nursel Barlas
  ombre "Ahmet Bey'i istiyor"; 10 Aralık Kübra Dönmez manikür+pedikür ayrıca istiyor, saat teyit). Kaynak dosyalar silindi.
  Salon sahibi "geriye dönük kaydedebilir miyiz" diye sordu → seçenekler sunuldu (şimdiki hâl yeterli / eski
  kayıtları takvime "arşiv" etiketiyle de ekle); **cevap bekleniyor**.
- **Karar: panel ana takvim**; telefonla alınan randevular panelden girilecek (yoksa çifte randevu riski).
- Garage'ın verdiği bilgiler: 20 koltuk, aynı anda 6–8 müşteri; ödeme kredi kartı, nakit, taksit, IBAN; çocuk/
  refakatçi sınırı yok; geç kalana haber, 15 dk'dan fazla gecikmede mesaj; kampanya döneminde herkese aynı indirim.
- WhatsApp test numarası Garage'a bağlı; gerçek numara yok.
- **Toplantı formu** (Claude Docs): https://claude.ai/artifact/3oYvZnM6ggf7VH3vEsh6Kc — kullanıcı içine notlar ekledi.

### Garage'dan istenecekler (kullanıcıya liste olarak verildi)
Bugün: Instagram davet kabulü + bağlantı, gelen kutusu otomasyonlarını kapatma, çalışma saatleri (Pazar, tatil),
uzman saatleri/izinleri (Bayram'ın analiz saatleri), Ahmet Bey, bildirim numarası.
Bu hafta: boş fiyatlar, kapora/iptal/no-show, taksit sayısı, KVKK aydınlatma metni + veri işleyen sözleşmesi, Google
yorum linki, WhatsApp numarası kararı (telefondaki uygulamada kalacak mı = coexistence) ve Meta Business yönetici
erişimi, örnek iş fotoğrafları, 30–50 fiyatlı fotoğraf sohbeti, hitap ("Hanım"), tesettür alanı.

## 6. Meta / dış bekleyenler

- Garage Instagram tester kabulü (kritik, bugün).
- Garage'ın gerçek WhatsApp numarası: Production setup'ta ekleme, görünen ad onayı; eklenince `sirada-sistem`'e o WABA
  atanmalı, `WHATSAPP_PHONE_NUMBER_ID` güncellenmeli. Coexistence denenmedi.
- Mesaj şablonları: `randevu_hatirlatma`, `personel_bildirim`, `randevu_gecikme`, `google_yorum` (metinler henüz yazılmadı).
- Instagram App Review: yalnız başka salonlara açılırken. İşletme doğrulaması: limitler için ileride.
- **Anthropic anahtarının bitiş tarihi**: kullanıcı console.anthropic.com → API Keys "Expires" sütununa bakacak;
  30 günlükse ~24 Aralık'ta asistan susar → süresiz anahtar.
- **Vercel planı** (Hobby/Pro): 23. saat takip zamanlaması buna bağlı.

## 7. Ticari kararlar ve öneriler

- **Fiyat önerisi** (kullanıcıya verildi): kurulum 7.500–10.000 TL (ilk pilot olduğu için referans/vaka çalışması
  izni karşılığında vazgeçilebilir), aylık 4.000–5.000 TL; ilk ay 2.000–2.500 TL ve ay sonunda DM→randevu sayısına
  birlikte bakma. Gerekçe: Garage reklamları 3 günde 39 sohbet (~57 TL/sohbet), 0 randevu; ombre 18.940 TL'den,
  brushlight 7.980 TL'den. Eski fiyat aralığı 1.500–2.000 TL'ydi. Maliyet (LLM) pilotun ilk iki haftasında ölçülecek.
- Garage teslimatı 5 Aralık'ta ~4 saat sonraya planlandı (bu özet yazılırken). Teslim kontrol listesi devir notunda.

## 8. Rakip bulgusu

- **"Sırada: Randevu Sistemi"** — Moimaere OU (Estonya), App Store + Google Play (`com.randevuapp.mobile`),
  kuaför/berber/klinik hedefli, WhatsApp hatırlatma + yapay zekâ/sesli asistan, 14,99 €/ay. Bu yüzden marka değişiyor.
  Diğer benzer adlar: Sıradaki Randevu, SıraGO (WhatsApp randevu).

## 9. Yeni marka: **Karşıla**

- 12 aday tarandı (web/uygulama mağazası): Karşıla, Buyur, Selamla öne çıktı; **Karşıla seçildi**.
- **TÜRKPATENT araması** (kullanıcı Safari'den yaptı, sonuçları paylaştı): "karşıla" 35 kayıt — hepsi uzun slogan ya
  da başka kelime (karşılaştır, karşılaşmalar…); tek başına "Karşıla" yok. Dikkat: "callix arasın karşılasın yönetsin"
  (2025, Sedat Çağlak, 35/38/41/42), "karşılaşmalar" (Turaz Bilişim, 09/35/41/42), "itiraz karşılayıcı"
  (Viennalife, 09/35/45), "yk yorumkarşılaştır" (Revlo Yapay Zekâ, 09/35/42) — hepsi düşük risk. "karsila" aramasında
  tek kayıt geçersiz "karsilastirma.com.tr". **Öneri**: marka vekiliyle 9, 35, 42 (+38) sınıflarında başvuru — yapılmadı.
- Bulut ortamının ağ izinlerine TÜRKPATENT ve WIPO eklendi ama robot doğrulaması yüzünden işe yaramadı (kaldırılabilir).
- **Alan adı**: `karsila.com`, `karsila.com.tr`, `karsila.app`, `karsila.xyz`, `karsila.link` alınmış. Kullanıcı
  **`karsila.tr`'yi İsimtescil'den aldı** (2 yıl seçildi, 13,98 $; ama WHOIS bitiş 2027-12-04 = 1 yıl görünüyor →
  sipariş/fatura kontrolü). Natro'da ilk yıl 2,99 $ / yenileme 14,99 $; İsimtescil 4,99 $ / 8,99 $ (uzun vadede ucuz).
  `.ai` 160 $ pahalı bulundu; `karsila.net` (~11,86 $) yedek olarak önerildi (alınmadı).
- **Cloudflare**: `karsila.tr` Free plana eklendi; ad sunucuları **`keenan.ns.cloudflare.com`**,
  **`rachel.ns.cloudflare.com`**. İsimtescil → Host Name (DNS) Yönetimi'nde ilk denemede adresler yanlışlıkla "IP Adresi"
  sütununa yazıldı; düzeltildiği söylendi. Ama **5 Aralık 16:17 WHOIS'te hâlâ `tr.dnsenable.com / eu.dnsenable.com`**
  ve `.tr` bölgesinde alan adı yayınlanmıyor (NXDOMAIN). Bekleyen işlem ve evrak yok. Sonraki adım: DNS ekranını kontrol
  et; yarın sabaha kadar yansımazsa İsimtescil (0850 200 04 44). Cloudflare token'ına `karsila.tr` eklenmedi.
- **Geçiş planı** (alan adı yayına girince, Garage teslimatından sonra):
  1. Vercel'e `karsila.tr` (+ `www`) ekle, Cloudflare'de DNS kayıtları (DNS only).
  2. Meta: App domains, gizlilik ve veri silme URL'leri, Instagram redirect/deauthorize/data-deletion, iki webhook
     (verify token aynı). Önce Meta'ya yeni Instagram redirect'i ekle, sonra `APP_URL`.
  3. Eski `sirada.akcalabs.com` yönlendirme olarak kalsın.
  4. Koddaki "Sırada" → "Karşıla" (site, panel başlığı, KVKK/gizlilik, mesaj metinleri, Meta uygulama adı).
  **Açık soru**: panelde marka adı bugünden mi değişsin, geçiş gününe kadar "Sırada" mı kalsın — cevap bekleniyor.
- **Instagram marka hesabı** açılacak (kullanıcı adı alan adıyla uyumlu, ör. `karsila.tr`/`karsila.app` denenecek).
  Garage ile **ortak (Collab) gönderi** yapılacak: başında #işbirliği/#reklam (Ticaret Bakanlığı etkileyici kılavuzu),
  gerçek müşteri verisi gösterilmeyecek. Öneri: Karşıla'nın Instagram'ını sisteme canlı demo olarak bağlamak; video
  senaryosu ("Gece 23:00'te gelen DM'ye 10 saniyede cevap") ve açıklama metni hazırlanabilir.

## 10. Teknik notlar ve tuzaklar

- Bulut checkout'u `--depth 1` klonlandı; yeni dallar için `git config --add remote.origin.fetch` gerekti (yerelde yok).
- `next build` ajan ortamında "Your version of Next.js is affected…" ile ilk denemede durabilir (artık 16.4.6, uyarı yok).
- Panel otomasyonu Playwright ile yapıldı (giriş → Ayarlar → hazır ayar, arşiv yükleme, kullanıcı açma, şifre testi).
- `freeSlots` parametresi `busy` artık `Booked[]` (randevular, dolu dilimleriyle).
- Postgres randevu ekleme/taşıma `withLock` + `overlapping()` sorgusu; `EXCLUSION_VIOLATION` yolu kaldırıldı.
- Garage hazır ayarı adla eşleştirir (`norm` + alias, 6+ harfli içerme); salonun "R. Kırma – R. Açma", "Gelin Saç",
  "Gelin Makyaj" adları için alias eklendi.
- Müşteri yazışmaları/fotoğrafları/randevu kayıtları sohbete değil panele yüklenir; kişisel veri depoya girmez.
- Commit sonu: `Co-Authored-By` + oturum linki; model adı kodda/commit'te geçmez.

## 11. Sıradaki işler (öncelik sırasıyla)

1. Garage teslimatı: Instagram bağlantısı, şifre değişimi, saatler, Ahmet Bey, ilk canlı DM denemesi (echo dahil).
2. Anthropic anahtarı bitiş tarihi; Vercel planı → saatlik takip görevi.
3. `karsila.tr` ad sunucuları → Cloudflare aktif → token'a ekle → geçiş (§9) → marka metinleri.
4. Marka tescili (marka vekili), Instagram marka hesabı, Garage ile ortak gönderi.
5. Garage'ın WhatsApp numarası ve mesaj şablonları.
6. Garage'dan eksik bilgiler; salon sahibinin "geriye dönük kayıt" cevabı.
7. Pilot ölçümü: DM → randevu, konuşma başına model maliyeti.
