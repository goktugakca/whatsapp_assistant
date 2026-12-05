# WhatsApp mesaj şablonları (Meta'ya gönderilecek taslaklar)

24 saatlik pencere kapalıyken (müşteri son 24 saatte yazmadıysa) WhatsApp yalnızca Meta'da onaylı şablonla
mesaj gönderir. Kod dört şablonu ortam değişkenindeki adla çağırır; değişken sırası koddakiyle aynı olmalı.

Nereden: Meta Business Suite → WhatsApp Manager → **Message templates → Create template**
(WhatsApp hesabı: şimdilik Test WhatsApp Account; Garage'ın gerçek numarası eklenince o hesapta da oluşturulmalı,
şablonlar WhatsApp hesabına bağlıdır).

Her şablonda ortak:
- **Language**: Turkish (`tr`) — kod `WHATSAPP_REMINDER_LANGUAGE` yoksa `tr` gönderir.
- **Variable type**: Number (`{{1}}`, `{{2}}` …). Name değil.
- Header, footer, düğme yok (kod yalnız gövde parametresi gönderir; düğme eklenirse gönderim hata verir).
- Meta kuralı: gövde değişkenle başlayıp değişkenle bitemez, iki değişken yan yana olamaz; aşağıdakiler buna uygun.
- "Sample" alanlarına aşağıdaki örnek değerleri girin (gerçek müşteri adı girmeyin).

Onaylanınca Vercel → Settings → Environment Variables (Production) eklenecek değişken tabloda; ekledikten sonra
yeniden yayın (Redeploy) gerekir.

| Şablon adı | Kategori | Vercel değişkeni | Nerede kullanılıyor |
|---|---|---|---|
| `randevu_hatirlatma` | Utility | `WHATSAPP_REMINDER_TEMPLATE=randevu_hatirlatma` | `lib/reminders.ts` (günlük görev, yarınki randevular) |
| `personel_bildirim` | Utility | `WHATSAPP_HANDOFF_TEMPLATE=personel_bildirim` | `lib/notify.ts` (asistan konuşmayı personele bıraktığında işletmeye) |
| `randevu_gecikme` | Utility | `WHATSAPP_LATE_TEMPLATE=randevu_gecikme` | `lib/followups.ts` (panelde "Gecikiyor") |
| `google_yorum` | Marketing | `WHATSAPP_REVIEW_TEMPLATE=google_yorum` | `lib/followups.ts` (dünkü randevulara, yalnız ticari ileti onayı "Evet" olana) |

---

## 1. `randevu_hatirlatma` — Utility

Değişkenler: `{{1}}` müşteri adı, `{{2}}` hizmet, `{{3}}` gün ve saat, `{{4}}` işletme adı.

```
Merhaba {{1}}, yarın {{3}} için {{2}} randevunuzu hatırlatmak istedik. {{4}} olarak sizi bekliyoruz. Gelemeyecekseniz ya da saati değiştirmek isterseniz bu mesaja yanıt vermeniz yeterli.
```

Örnek değerler: `{{1}}` Ayşe · `{{2}}` Dip boya · `{{3}}` 9 Aralık Çarşamba 14:00 · `{{4}}` Garage Ankara

> Not: kod `{{3}}`'ü "9 Aralık Çarşamba 14:00" biçiminde gönderir (gün adı dahil). Müşteri yanıt verirse asistan
> konuşmayı hatırlatma bağlamıyla sürdürür (iptal/erteleme).

## 2. `personel_bildirim` — Utility

İşletmenin bildirim numarasına (Ayarlar → bildirim telefonu) gider. Değişkenler: `{{1}}` müşteri adı (yoksa
"Instagram müşterisi" ya da telefon), `{{2}}` neden.

```
Asistan bir konuşmayı size devretti. Müşteri: {{1}}. Neden: {{2}}. Lütfen panelden yanıtlayın.
```

Örnek değerler: `{{1}}` Ayşe · `{{2}}` Örnek iş istiyor

## 3. `randevu_gecikme` — Utility

Personel panelde randevu saatinden sonra "Gecikiyor"a basınca. Değişkenler: `{{1}}` müşteri adı, `{{2}}` hizmet,
`{{3}}` saat, `{{4}}` işletme adı.

```
Merhaba {{1}}, bugün saat {{3}} için {{2}} randevunuzda sizi bekliyoruz. Yolda mısınız? 15 dakikadan fazla gecikecekseniz lütfen bu mesaja yanıt verin, gerekirse randevunuzu kaydıralım. {{4}} olarak iyi günler dileriz.
```

Örnek değerler: `{{1}}` Ayşe · `{{2}}` Fön · `{{3}}` 14:00 · `{{4}}` Garage Ankara

## 4. `google_yorum` — Marketing

Meta yorum isteğini pazarlama sayar; kategori **Marketing** seçin (Utility seçilirse Meta ya reddeder ya da kendisi
değiştirir). Kod zaten yalnız ilk mesajda "Evet, isterim" diyenlere gönderiyor. "5 yıldız" gibi puan istemek Google
politikasına aykırı; metinde yok. Değişkenler: `{{1}}` müşteri adı, `{{2}}` işletme adı, `{{3}}` yorum bağlantısı.

```
Merhaba {{1}}, dün {{2}}'ı tercih ettiğiniz için teşekkür ederiz. Deneyiminizi Google'da birkaç cümleyle paylaşırsanız bize çok yardımcı olur: {{3}} Görüşleriniz bizim için değerli.
```

Örnek değerler: `{{1}}` Ayşe · `{{2}}` Garage Ankara · `{{3}}` https://g.page/r/ornek/review

> Meta pazarlama şablonlarına kendisi "Durdur" (opt-out) düğmesi eklemeyi önerebilir; **eklemeyin**
> (kod düğme parametresi göndermiyor). Müşteri "istemiyorum" yazarsa panelden onayı "Hayır"a çekin.
> "{{2}}'ı" eki işletme adına göre bozulabilir ("Garage Ankara'yı" olmalı); Meta onayladıktan sonra ek değişmez.
> Pilotta yalnız Garage olduğu için sorun değil; başka salon eklenince ek gerektirmeyen bir cümleye geçilecek.

---

## Onay sonrası kontrol
1. Vercel'de dört değişkeni ekle → Redeploy.
2. `/api/health` sayfası açılıyor mu bak.
3. Test numarasına izinli bir alıcı için yarına randevu aç; günlük görevden (her gün 18:00 TR) sonra hatırlatma
   gelmeli. Gecikme mesajını panelde geçmiş bir randevuda "Gecikiyor" ile dene (müşteri 24 saattir yazmamış olmalı ki
   şablon yolu denensin).
