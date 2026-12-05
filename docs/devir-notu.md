# Devir notu — 5 Aralık 2026

Ürün: **Sırada**, Türkiye'deki kuaför/berber/tırnak/klinik işletmeleri için WhatsApp + Instagram yapay
zekâ resepsiyonisti (Next.js 16.4.6, Neon Postgres, Anthropic SDK). Kodun tamamı `main`'de; eski
eksikler listesi `docs/eksikler.md`.

## Canlı ortam
- Adres: **https://karsila.tr** (5 Aralık'tan beri; DNS Cloudflare'de `karsila.tr` zone'u, `@` ve `www` CNAME → Vercel,
  DNS only; `www` → apex 308). Eski `sirada.akcalabs.com` aynı projeye bağlı, çalışmaya devam ediyor.
  Eski `whatsapp-assistant-phi-ecru.vercel.app` hâlâ çalışıyor ama Meta adresleri yeni alan adında.
- Vercel projesi `whatsapp-assistant`; `main`'e push otomatik yayına alır. Derlemede
  `scripts/migrate.mjs` şemayı (`lib/db/schema.sql`) uygular.
- `/api/health`: veritabanı, anahtarlar; WhatsApp anahtarı bozuksa `whatsappTokenProblem` gösterir.
- Panel: `admin` (şifre Vercel'de `PANEL_PASSWORD`, 1 Aralık'ta yenilendi) tüm işletmeleri görür.
  İşletme kullanıcıları yalnız kendi işletmesini görür; **Şifre** bağlantısından kendi şifresini
  değiştirir (diğer cihazlardaki oturumlar kapanır).
- Meta (Sırada Asistan uygulaması, Sırada işletme portföyü):
  - Webhook'lar, Instagram yönlendirme/deauthorize/veri silme, gizlilik adresleri `karsila.tr`'de (5 Aralık).
    Instagram redirect listesinde eski adresler de duruyor. Verify token 5 Aralık'ta yenilendi (Vercel'de
    `WHATSAPP_VERIFY_TOKEN`, sensitive; değeri kullanıcının şifre yöneticisinde). `APP_URL` = `https://karsila.tr`.
  - `WHATSAPP_ACCESS_TOKEN`: **sirada-sistem** sistem kullanıcısının süresiz jetonu (4 Aralık).
    Sistem kullanıcısına Sırada Asistan ve Test WhatsApp Account atandı.
  - Numara hâlâ Meta'nın **test numarası** (+1 555…); yalnız izinli 5 alıcıya yazabilir.
  - `WHATSAPP_BUSINESS_ID=garage-ankara`: sistemdeki WhatsApp numarası Garage'a bağlı.
- Anthropic anahtarı 24 Kasım'da süresi dolunca yenilendi; **yeni anahtarın bitiş tarihi teyit edilmedi**
  (30 günlükse 24 Aralık civarı asistan susar).
- Zamanlanmış görev: günde bir (`/api/cron/reminders`: hatırlatma, Google yorum isteği, Instagram anahtar
  yenileme). **Saatlik `/api/cron/takip` tanımlı değil**: Vercel planı (Hobby/Pro) netleşince eklenecek;
  Hobby ise GitHub Actions ile saatlik tetiklenecek. O zamana kadar 23. saat takip mesajı gitmez.

## Bu oturumda eklenenler (24 Kasım – 5 Aralık)
- **Kampanya**: Ayarlar'da yüzde indirim (+ bitiş tarihi); asistan eski ve indirimli fiyatı birlikte söyler.
- **Gecikme mesajı**: panelde randevu saatinden sonra 3 saat "Gecikiyor" düğmesi (randevu başına bir kez).
- **Google yorum isteği**: dünkü randevulara, yalnız ticari ileti onayı verenlere (günlük görev).
- **İlk mesaj KVKK metni** (Ayarlar) + "Evet, isterim / Hayır, istemem" ticari ileti onayı.
- **Takvim randevu kartı**: müşteri bilgisi, önceki ziyaretler, söylenen fiyat, onay durumu, **alınan ücret**
  (yeşil vurgu). Aylık özet: alınan ücret; tahmini ciro önce alınan ücret, sonra söylenen fiyat.
- **Süre şablonları** (`lib/schedule.ts`): hizmete "D30 A30 D30" (D uzman dolu, A müşteri bekliyor) kısa/uzun
  profiller; çakışma yalnız uzmanın dolu dilimlerine bakar, bekleme aralığına randevu alınır. Salon kapasitesi
  (aynı anda en fazla müşteri). Veritabanındaki aralık çakışma kısıtı kaldırıldı; denetim işletme kilidi
  altında uygulamada. Takvimde bekleme aralıkları taralı; karttan süre profili değiştirilebilir.
- Asistan: profil ve ek hizmet seçimi, süre soruları; işletmeye özel **konuşma/satış kuralları** metni
  (`playbook`); uzmana "yalnız istenirse" hizmet (`onRequestServiceIds`).
- **23. saat takip** (`lib/dm-followup.ts`, `/api/cron/takip`) ve 7. gün "son nazik mesaj" panel listesi.
- **Arşiv içe aktarma** (yönetici, Ayarlar): eski kayıtlar ayrı `customer_history` tablosuna (takvim/ciro/mesaj
  etkilenmez), planlı randevular "teyit gerekli" notuyla takvime; ustasız kayıt yalnız kapasiteye sayılır.
- **Instagram echo**: salon çalışanı Instagram uygulamasından yazınca asistan o konuşmada susar
  (gerçek hesapla henüz denenmedi).
- WhatsApp anahtarındaki boşluk/görünmez karakterler temizlenir.
- Next.js 16.4.6 güvenlik yaması.

## Garage Ankara (`garage-ankara`, pilot)
- Panel kullanıcısı: `garage` (şifre kullanıcıya iletildi; salon ilk girişte değiştirecek).
- Hazır ayar uygulandı (`lib/businesses/garage-ankara-preset.ts`): 44 hizmet süre şablonlu, fiyatlar korundu;
  uzmanlar Bayram, Okan (saçla ilgili her şey), Kadir, Aleyna (dip/bütün boya, bakım; Aleyna tesettürlü
  müşteriye her şey, yalnız istenirse), Dila (makyaj, kaş, tırnak); kapasite 8; adres; DM'den randevuya
  satış kuralları (Hurşit Yücel raporu, 10 Kasım); takip metni.
- Panelde yer tutucu "Mehmet Bey" ve "Ahmet Bey" silindi. **Ahmet Bey gerçek çalışan** (arşivde müşteriler
  istiyor); ekibe sorulup geri eklenecek. 7 Aralık 13:30 ombre randevusu ustasız, notta "Ahmet Bey'i istiyor".
- Randevu grubu arşivi (Temmuz–Aralık) aktarıldı: 397 müşterinin 494 eski kaydı + 4–12 Aralık 10 planlı randevu.
  Kişisel veri içeren kaynak dosyalar sunucuda tutulmadı.
- Karar: **panel ana takvim**; salonun telefonla aldığı randevular panelden girilecek.
- Instagram: Garage hesabı uygulamaya "Instagram Test Kullanıcısı" olarak eklendi (**beklemede**);
  Garage instagram.com/accounts/manage_access → Test kullanıcısı davetleri'nden kabul edecek, sonra
  panelden Ayarlar → Instagram'ı bağla (gizli pencerede, Garage hesabıyla). Meta Business Suite gelen
  kutusu otomasyonları kapatılmalı.
- Garage'dan beklenenler: gerçek çalışma saatleri (arşivde Pazar randevuları var, sistemde Pazar kapalı),
  uzman saatleri/izinleri, Ahmet Bey, bildirim numarası, KVKK metni, Google yorum linki, boş fiyatlar
  (kahkül, kaynak sökümü, gelin/davet saç-makyaj, tırnak paketleri vb.), taksit sayısı, kapora/iptal/no-show
  kuralları, hitap, örnek iş fotoğrafları, 30–50 fiyatlı fotoğraf örneği, KVKK veri işleyen sözleşmesi.

## Meta'da bekleyenler
- **Garage'ın gerçek WhatsApp numarası**: WhatsApp → Production setup'ta numara ekleme, görünen ad onayı.
  Numara telefondaki WhatsApp Business uygulamasında da kalacaksa "coexistence" gerekir (denenmedi).
  Numara eklenince sistem kullanıcısına o WhatsApp hesabı da atanmalı, `WHATSAPP_PHONE_NUMBER_ID` güncellenmeli.
- **Mesaj şablonları** (24 saat dışı mesajlar için): `randevu_hatirlatma`, `personel_bildirim`,
  `randevu_gecikme`, `google_yorum`; onaylanınca Vercel'de `WHATSAPP_REMINDER_TEMPLATE`,
  `WHATSAPP_HANDOFF_TEMPLATE`, `WHATSAPP_LATE_TEMPLATE`, `WHATSAPP_REVIEW_TEMPLATE`.
- **Instagram App Review**: yalnız tester olmayan salonlar için; pilot için gerekmez.
- Sırada işletme portföyünün **işletme doğrulaması** (mesaj limitleri ve inceleme için).
- Alert Inbox'ta 1 okunmamış uyarı bakılmadı.

## Teknik notlar
- `CLAUDE.md` / `AGENTS.md`: Next.js 16, kod yazmadan önce `node_modules/next/dist/docs/`.
- Testler: `npx vitest run` (PGlite ile Postgres dahil, 252 test), `npm run typecheck`, `npx eslint .`,
  `npx next build`. Ajan ortamında `next build` ilk denemede yükseltme hatırlatmasıyla durabilir; tekrar çalıştırın.
- Commit sonu: `Co-Authored-By` satırı ve oturum linki; model adı kodda veya commit'te geçmez.
- Müşteri yazışmaları, fotoğrafları ve randevu kayıtları sohbete değil, panele yüklenir.
