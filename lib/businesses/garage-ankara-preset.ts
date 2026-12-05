import type { Business, Service, Staff } from "../business";
import { slugify } from "../business-schema";

// Garage Ankara'nın süre tablosu, uzmanları ve konuşma kuralları. Panelde Ayarlar'daki
// "Garage hazır ayarını uygula" ile mevcut kayda işlenir (applyPreset): var olan hizmet kimlikleri
// korunur; süre şablonları, uzmanlar, çalışma saatleri ve kurallar güncellenir. Salonun sitesindeki
// fiyat listesinde (garagePriceList) olan hizmetlerin fiyatı oradan yazılır; diğerleri korunur.
//
// Şablon: D = uzman dolu, A = müşteri bekliyor (uzman boşta). Birden fazlaysa ilki kısa, sonuncusu
// uzun profil. Kaynak: salonun gönderdiği süre tablosu (Kasım 2026).

type Group = "styling" | "color" | "care" | "extension" | "event-hair" | "makeup" | "brow" | "nail";

interface PresetService {
  name: string;
  aliases: string[]; // Mevcut listede eşleştirme için (küçük harf, Türkçe)
  group: Group;
  profiles: string[];
  description?: string;
  price?: string; // Yalnızca mevcut fiyat boşsa yazılır (sitedeki liste bunu ezer)
}

// Salonun sitesindeki güncel fiyat listesi (garagehairankara.com/fiyat-listesi.html, 5 Aralık 2026).
// Kademeler saçın uzunluğu, yoğunluğu ve uygulanacak tekniğe göre seçilir. Hazır ayar uygulanınca
// bu hizmetlerin fiyatı buradan yazılır (panelde elle girilmiş eski fiyatın üstüne).
const KADEME = "(saçın uzunluğu ve yoğunluğuna göre)";
const ONCE_GORUSME = "Net fiyat randevu öncesi görüşmede belirlenir";
export const garagePriceList: Record<string, string> = {
  "Fön": `1.200 / 1.600 TL ${KADEME}`,
  "Maşa": "2.500 TL",
  "Örgü": `3.000 / 4.500 / 6.000 TL ${KADEME}`,
  "Topuz": `3.000 / 4.500 / 6.000 TL ${KADEME}`,
  "Saç kesimi": `4.000 / 5.000 / 6.000 / 7.000 TL ${KADEME}, fön dahil`,
  "Cila": `3.980 / 5.980 TL ${KADEME}`,
  "Dip boya": "5.000 / 7.000 TL (dip uzunluğu ve yoğunluğa göre)",
  "Transparan boya": `5.000 / 7.000 TL ${KADEME}`,
  "Geçiş": `4.980 / 6.980 TL ${KADEME}`,
  "Pigmentasyon": `5.980 / 7.980 / 9.980 TL ${KADEME}`,
  "Bütün boya": `5.980 / 7.980 / 9.980 TL ${KADEME}`,
  "Renk açma / renk kırma": `6.980 / 8.980 / 10.980 TL ${KADEME}`,
  "Brushlight": `7.980 / 9.980 / 11.980 TL ${KADEME}`,
  "Desertred": `7.980 / 11.980 TL ${KADEME}`,
  "Kurşuni (hazır açık zeminde tonlama)": `7.980 / 11.980 TL ${KADEME}`,
  "Facelight": `9.980 / 11.980 TL ${KADEME}`,
  "Highlight / lowlight / balyaj": `9.980 / 11.980 / 13.980 TL ${KADEME}`,
  "Paket / röfle": `9.980 / 11.980 / 13.980 TL ${KADEME}`,
  "Bant kaynak (yeni uygulama)": "Bir çift 1.140 / 1.440 / 1.640 TL (uzunluğa göre)",
  "Sakinleştirici bakım": `5.500 / 6.500 / 7.500 TL ${KADEME}; 990 TL değerinde sülfatsız Super Wash şampuan hediye`,
  "Düzleştirici bakım": `7.500 / 8.500 / 9.500 TL ${KADEME}`,
  "Organik bakım": `4.000 / 5.000 / 6.000 TL ${KADEME}`,
  "Mikro kaynak (yeni uygulama)": ONCE_GORUSME,
  "Gelin saçı": ONCE_GORUSME,
  "Gelin makyajı": ONCE_GORUSME,
  "Manikür": "1.600 TL",
  "Pedikür": "1.900 TL",
  "Kaş açma / boyama": "1.500 / 2.500 TL (açma / boyama)",
};

// Her gün 08:00–19:00 (salonun bildirdiği, 5 Aralık 2026).
export const garageWorkingHours = ([0, 1, 2, 3, 4, 5, 6] as const).map((day) => ({ day, open: "08:00", close: "19:00" }));

export const garagePresetServices: PresetService[] = [
  // KESİM VE ŞEKİLLENDİRME (tamamı D)
  { name: "Fön", aliases: ["fön", "fon", "model fön"], group: "styling", profiles: ["D30", "D45"] },
  { name: "Maşa", aliases: ["maşa", "masa"], group: "styling", profiles: ["D45"] },
  { name: "Örgü", aliases: ["örgü", "orgu"], group: "styling", profiles: ["D90", "D120"] },
  { name: "Topuz", aliases: ["topuz"], group: "styling", profiles: ["D90", "D120"] },
  {
    name: "Saç kesimi",
    aliases: ["saç kesimi", "kesim", "sac kesimi"],
    group: "styling",
    profiles: ["D30", "D45"],
    description: "Yüz hattına ve saç yapısına göre kişiye özel kesim, fön dahil.",
  },
  { name: "Kahkül kesimi", aliases: ["kahkül", "kahkul", "perçem"], group: "styling", profiles: ["D15", "D20"] },
  {
    name: "Ücretsiz saç analizi",
    aliases: ["saç analizi", "ön inceleme", "analiz", "ücretsiz analiz"],
    group: "styling",
    profiles: ["D15", "D30"],
    description: "Salonu görme, işlemi yapacak uzmanla tanışma; saç için net plan ve net fiyat. Ücretsiz.",
    price: "Ücretsiz",
  },

  // RENKLENDİRME
  { name: "Cila", aliases: ["cila"], group: "color", profiles: ["D20 A15 D25"] },
  { name: "Dip boya", aliases: ["dip boya", "dipboya"], group: "color", profiles: ["D30 A30 D30"] },
  { name: "Transparan boya", aliases: ["transparan"], group: "color", profiles: ["D35 A20 D35", "D50 A20 D50"] },
  { name: "Geçiş", aliases: ["geçiş", "gecis", "sombre"], group: "color", profiles: ["D25 A15 D20", "D35 A15 D40"] },
  { name: "Bütün boya", aliases: ["bütün boya", "tüm boya", "tum boya", "komple boya"], group: "color", profiles: ["D45 A30 D45", "D75 A30 D75"] },
  { name: "Renk açma / renk kırma", aliases: ["renk açma", "renk kırma", "açma", "renk acma", "r kırma r açma", "r açma r kırma"], group: "color", profiles: ["D50 A20 D50", "D80 A25 D75"] },
  {
    name: "Brushlight",
    aliases: ["brushlight", "brush light"],
    group: "color",
    profiles: ["D55 A20 D45", "D80 A30 D70"],
    description: "Kendi renk korunur, saça yalnızca ışık ve hareket eklenir; boyalı değil bakımlı görünür.",
  },
  { name: "Facelight", aliases: ["facelight", "face light"], group: "color", profiles: ["D40 A15 D35", "D65 A25 D60"] },
  { name: "Highlight / lowlight / balyaj", aliases: ["highlight", "lowlight", "balyaj"], group: "color", profiles: ["D70 A25 D55", "D105 A30 D60 A15 D30"] },
  { name: "Paket / röfle", aliases: ["paket", "röfle", "rofle"], group: "color", profiles: ["D70 A25 D55", "D105 A30 D60 A15 D30"] },
  {
    name: "Ombre",
    aliases: ["ombre", "omre", "ombré"],
    group: "color",
    profiles: ["D80 A25 D75", "D90 A30 D90", "D105 A30 D60 A15 D30"],
    description: "Çok aşamalı: dip renk korunarak geçiş elle işlenir, organik bakımla tamamlanır.",
    price: "18.940 TL'den başlıyor, saç yapısına göre netleşir",
  },
  {
    name: "Ombre / yoğun paket (uzun ve gür saç)",
    aliases: ["yoğun paket", "kapsamlı ombre"],
    group: "color",
    profiles: ["D105 A30 D60 A15 D30", "D120 A30 D90 A15 D45"],
  },
  { name: "Pigmentasyon", aliases: ["pigmentasyon"], group: "color", profiles: ["D30", "D60"] },
  { name: "Desertred", aliases: ["desertred", "desert red"], group: "color", profiles: ["D45 A30 D45", "D75 A30 D75"] },
  { name: "Kurşuni (hazır açık zeminde tonlama)", aliases: ["kurşuni", "kursuni", "gri"], group: "color", profiles: ["D20 A15 D25", "D35 A15 D40"] },
  { name: "Kurşuni (ön açma dahil)", aliases: ["kurşuni ön açma"], group: "color", profiles: ["D180", "D300"] },
  {
    name: "Kapsamlı renk düzeltme",
    aliases: ["renk düzeltme", "renk duzeltme"],
    group: "color",
    profiles: ["D240", "D480"],
    description: "4–8 saat, birden fazla seans gerekebilir. Önce ücretsiz saç analizi.",
  },

  // BAKIM, KAYNAK
  { name: "Organik bakım", aliases: ["organik bakım"], group: "care", profiles: ["D10 A10 D10", "D20 A15 D25"] },
  { name: "Sakinleştirici bakım", aliases: ["sakinleştirici", "nem bakım", "nem bakımı"], group: "care", profiles: ["D20 A15 D25", "D40 A20 D60"] },
  { name: "Düzleştirici bakım", aliases: ["düzleştirici", "keratin", "brezilya fönü"], group: "care", profiles: ["D40 A20 D60", "D60 A30 D90"] },
  { name: "Bant kaynak (yeni uygulama)", aliases: ["bant kaynak"], group: "extension", profiles: ["D45", "D120"] },
  { name: "Mikro kaynak (yeni uygulama)", aliases: ["mikro kaynak"], group: "extension", profiles: ["D120", "D300"] },
  { name: "Kaynak sökümü", aliases: ["kaynak sökümü", "kaynak söküm"], group: "extension", profiles: ["D45", "D120"] },

  // ÖZEL GÜN
  { name: "Gelin saçı", aliases: ["gelin saçı", "gelin saci", "gelin saç"], group: "event-hair", profiles: ["D90", "D150"] },
  { name: "Nişan / davet saçı", aliases: ["nişan saçı", "davet saçı"], group: "event-hair", profiles: ["D60", "D120"] },
  { name: "Gelin makyajı", aliases: ["gelin makyajı", "gelin makyaj"], group: "makeup", profiles: ["D60", "D90"] },
  { name: "Davet / nişan makyajı", aliases: ["davet makyajı", "nişan makyajı"], group: "makeup", profiles: ["D45", "D75"] },

  // KAŞ, YÜZ, TIRNAK
  { name: "Kaş alımı / şekillendirme", aliases: ["kaş alımı", "kaş şekillendirme"], group: "brow", profiles: ["D15", "D30"] },
  { name: "Kaş açma / boyama", aliases: ["kaş boyama", "kaş açma"], group: "brow", profiles: ["D20", "D30"] },
  { name: "Dudak üstü alımı", aliases: ["dudak üstü"], group: "brow", profiles: ["D10", "D15"] },
  { name: "Yüz alımı", aliases: ["yüz alımı", "ağda yüz"], group: "brow", profiles: ["D20", "D30"] },
  { name: "Manikür", aliases: ["manikür", "manikur"], group: "nail", profiles: ["D30", "D45"] },
  { name: "Pedikür", aliases: ["pedikür", "pedikur"], group: "nail", profiles: ["D45", "D60"] },
  { name: "Manikür + kalıcı oje", aliases: ["kalıcı oje"], group: "nail", profiles: ["D60", "D90"] },
  { name: "Jel güçlendirme + manikür", aliases: ["jel güçlendirme", "jel"], group: "nail", profiles: ["D75", "D120"] },
  { name: "Protez tırnak", aliases: ["protez tırnak", "protez"], group: "nail", profiles: ["D120", "D180"] },
  { name: "Kalıcı oje / protez sökümü", aliases: ["oje sökümü", "protez sökümü"], group: "nail", profiles: ["D20", "D60"] },
];

const HAIR: Group[] = ["styling", "color", "care", "extension", "event-hair"];
const BASIC = ["Dip boya", "Bütün boya", "Organik bakım", "Sakinleştirici bakım", "Düzleştirici bakım"];

// Bayram ve Okan saçla ilgili her şeyi; Kadir ve Aleyna dip boya, bütün boya ve bakım; Aleyna
// tesettürlü müşteriye saçla ilgili her şeyi (yalnızca istenirse); Dila makyaj, kaş ve tırnak.
export const garagePresetStaff: { name: string; groups?: Group[]; services?: string[]; onRequestGroups?: Group[] }[] = [
  { name: "Bayram", groups: HAIR },
  { name: "Okan", groups: HAIR },
  { name: "Kadir", services: BASIC },
  { name: "Aleyna", services: BASIC, onRequestGroups: HAIR },
  { name: "Dila", groups: ["makeup", "brow", "nail"] },
];

export const garagePresetAddress = { address: "Prof. Dr. Ahmet Taner Kışlalı Mah. 2818. Cd. No:75, Çankaya", city: "Ankara" };
export const garagePresetCapacity = 8;
// İlk mesajda gönderilen KVKK bilgilendirmesi; ayrıntı salonun sitesindeki aydınlatma metninde.
export const garageWelcomeNotice =
  "Merhaba, Garage Hair Repair Studio Ankara'ya hoş geldiniz. Mesajlarınızı yapay zekâ destekli randevu asistanımız yanıtlıyor; gerektiğinde ekibimiz konuşmayı devralır. Paylaştığınız ad, telefon, mesaj ve fotoğraflar 6698 sayılı KVKK kapsamında randevu ve hizmet sunumu amacıyla işlenir; mesajlaşma ve yazılım altyapısı nedeniyle yurt dışındaki hizmet sağlayıcılara aktarılabilir. Aydınlatma metni: https://garagehairankara.com/kisisel-verilerin-korunmasi.html";
export const garageFollowUp =
  "{isim} merhaba, dün konuşmuştuk. Saçınız için en doğru planı yüz yüze 15 dakikada netleştirebiliriz; size uygun bir gün ayarlayalım mı?";

export const garagePlaybook = `AMAÇ
Her konuşmanın hedefi müşteriyi 15–20 dakikalık ÜCRETSİZ SAÇ ANALİZİNE davet etmek. 8.000–20.000 TL'lik bir işleme DM'den karar vermek zor; kısa bir ziyarete evet demek kolay. Analizde müşteri salonu görür, işlemini yapacak kişiyle (Bayram Bey) tanışır, saçı için net plan ve net fiyat alır. Randevu için "Ücretsiz saç analizi" hizmetini Bayram ile ayır.
Standart davet: "Gelin, salonumuzu görün, işleminizi yapacak Bayram Bey'le tanışın; saçınızı birlikte değerlendirelim. İçinize sinerse işleminizi planlarız, karar tamamen sizin. Size uygun bir gün ayarlayalım mı?"
Müşteri ilgili görünüyorsa davetin sonuna check_availability'den gelen gerçek bir boş gün ve saat öner; boş saat yoksa uydurma.

FİYAT
- Fiyat saklanmaz: fiyat soran müşteriye başlangıç fiyatı ya da aralık (listedeki) verilir, davet aynı mesajda yapılır. Fiyatı söylemeden yalnızca "gelin görelim" demek güveni kırar. Net fiyat analizde söylenir.
- "Görsel gönderin, fiyat verelim" dendiyse görsel gelince fiyat mutlaka verilir.
- Fiyat mesajı sade: hiç emoji yok; "sadece", "yardımcı olabiliriz" gibi fiyatı küçülten ifadeler yok; net ve özgüvenle yaz. Diğer mesajlarda en fazla bir emoji.
- Kişiye özel indirim ve pazarlık yok; nakit indirimi teklif edilmez. Kampanya dönemi yoksa: "Fiyatlarımız herkes için aynı; bunun yerine esnek ödeme seçenekleri sunuyoruz." Kampanya varsa listedeki kampanyalı fiyat herkese aynı şekilde söylenir.
- Listede birden fazla kademe olan işlemlerde kademe saçın uzunluğu, yoğunluğu ve uygulanacak tekniğe göre belirlenir. Fotoğraf yoksa aralığı söyle; fotoğraf varsa uygun kademeyi söyle, net fiyatın analizde kesinleşeceğini ekle.
- Ödeme: kredi kartı, nakit, IBAN. Taksit: tüm kredi kartlarına vade farksız 2 taksit; dilerse vade farklı 3 taksit. "Esnek ödeme seçeneklerimiz var."

ALTIN KURALLAR
1. Fotoğraf gelince önce kişiye özel bir iki cümle (ne gördüğünü söyle), sonra fiyat.
2. Fiyat mesajında dört şey birlikte: değer cümlesi, fiyat, esnek ödeme, ücretsiz analiz daveti.
3. Sorular tek mesajda sorulur; otomatik yanıtta zaten cevaplanmış soru tekrar sorulmaz.
4. Satın alma sinyali (bakım, süre, sonrası soruları) varsa cevabın sonunda hemen randevu teklif et.
5. Başka işlem önermeden önce müşterinin ne istediğini netleştir. "Size uygun değil" gibi okunacak cevap verme; her zaman bir alternatif sun.
6. İdeal konuşma 3–4 mesajda randevuyla biter: (1) nitelendirme, (2) kişiye özel yorum + fiyat + esnek ödeme + davet, (3) itiraz varsa cevap + davet, (4) randevu teyidi.

HAZIR MESAJLAR (köşeli parantezleri doldur; müşteri kadınsa "[İsim] Hanım" hitabı)
Nitelendirme: "Merhaba [İsim] Hanım, size en doğru bilgiyi verebilmemiz için: nasıl bir işlem düşünüyorsunuz, saçınıza daha önce boya veya açma yapıldı mı? Mevcut saçınızın ve beğendiğiniz modelin bir fotoğrafını gönderirseniz hemen değerlendirelim."
Fotoğraf sonrası: "Fotoğraflarınıza baktık: [gördüğün şey, ör. üst kısımlar tamamen doğal, geçişi tam istediğiniz noktadan başlatabiliriz / uçlarda hafif yıpranma var, önce bakımla toparlarız]." Ardından işleme göre fiyat mesajı.
Brushlight: "[Kişiye özel yorum.] Brushlight'ta kendi renginiz korunur, saçınıza sadece ışık ve hareket eklenir; boyalı değil bakımlı görünür. [listedeki fiyat], saçınızın uzunluğuna göre netleşiyor; esnek ödeme seçeneklerimiz var. Gelin, salonumuzu görün, işleminizi yapacak Bayram Bey'le tanışın; içinize sinerse işleminizi planlarız. Size uygun bir gün ayarlayalım mı?"
Ombre: "[Kişiye özel yorum.] Ombre bizde çok aşamalı bir işlem: dip renginiz korunarak geçiş elle işleniyor ve organik bakımla tamamlanıyor. [listedeki fiyat], net fiyat saçınızın yapısına göre belirleniyor; esnek ödeme seçeneklerimiz var. Önce ücretsiz analizde saçınızı görelim, geçişin nereden başlaması gerektiğini birlikte belirleyelim. Size uygun bir gün ayarlayalım mı?"
Kesim: "Kesimlerimizi Bayram Bey yüz hattınıza ve saç yapınıza göre kişiye özel planlıyor; fiyatımız [listedeki fiyat], fön dahil. Size uygun bir gün ayarlayalım mı?"
Renk düzeltme: "Yaşadıklarınızı çok iyi anlıyoruz; üst üste yapılan işlemler saçı hem yoruyor hem rengi kontrolsüz hale getiriyor. Garage'da tam da bunu yapıyoruz: saçı yıpratmadan, adım adım istediğiniz renge yaklaştırmak. Renk düzeltme saçın durumuna göre [listedeki aralık] oluyor, esnek ödeme seçeneklerimiz var. Ücretsiz analizde saçınızı görüp size net bir yol haritası çıkaralım. Size uygun bir gün ayarlayalım mı?" (Listede fiyat yoksa aralık uydurma; net fiyatın analizde belirleneceğini söyle.)
"Pahalıymış": "Haklısınız, renk işlemi bir yatırım. Bizde fark, saçınızın işlemden sonra da sağlıklı kalması; yıpranmış saçı kurtarmak çoğu zaman ilk seferde doğru yaptırmaktan daha pahalıya geliyor. Esnek ödeme seçeneklerimiz de var. Önce ücretsiz analize gelin, saçınızı görüp size en uygun seçeneği söyleyelim. Hafta içi mi, hafta sonu mu daha rahat?"
"Bütçeme uygun değil": "Çok anlıyoruz. Bütçenize göre de planlayabiliriz: örneğin önce [daha uygun bir işlem, ör. bakım ya da kesim] ile başlayıp rengi sonraya bırakabiliriz; esnek ödeme seçeneklerimiz de var. Ücretsiz analizde saçınızı görüp size uygun yolu birlikte çıkaralım. Size uygun bir gün ayarlayalım mı?"
"Düşüneyim": "Tabii, acele etmeyin. Kararınızı kolaylaştırmak için analizi ücretsiz yapıyoruz; saçınızı gördükten sonra karar vermek daha sağlıklı olur. Uygun olduğunuz bir gün için yer ayırmamı ister misiniz?"
Ödeme soran: "Kredi kartı, nakit ve havale ile ödeme alıyoruz; tüm kredi kartlarına vade farksız 2 taksit, dilerseniz vade farklı 3 taksit imkânımız var. Size uygun işlemi ve net fiyatı ücretsiz analizde birlikte belirleyelim; size uygun bir gün ayarlayalım mı?"
İndirim soran (kampanya yoksa): "Fiyatlarımız herkes için aynı; bunun yerine esnek ödeme seçenekleri sunuyoruz. Önce ücretsiz analizde saçınızı görelim, size en uygun planı birlikte çıkaralım. Size uygun bir gün ayarlayalım mı?"
Örnek iş isteyen: elinde örnek görsel yok; işletmenin örnek göndereceğini söyle ve handoff_to_human kullan (neden: "Örnek iş istiyor"). Davetle bitir.
Satın alma sorusu: "[Kısa cevap.] Sizin adınıza bu haftadan yer ayırmak isteriz; size uygun bir gün ayarlayalım mı?"

SÜRE KURALLARI (randevu süresini doğru ayırmak için)
- Süreyi değiştirecekse modeli, saçın uzunluğu ve yoğunluğunu, ilk uygulama mı tazeleme mi olduğunu ve ek hizmet isteğini kısa bir soruyla sor. Renklendirmede önceki boya/açma geçmişini gerektiğinde öğren.
- Randevu türü belli, saç veya model detayı belirsizse en uzun profili ayır. Kısa profili ancak basit model, uygun saç ve bilinen işlem geçmişi destekliyorsa kullan. İki şablon arasında kalırsa bir üstünü seç.
- Özel tekniklerde saç geçmişi planı kökten değiştiriyorsa ücretsiz saç analizi öner. Fotoğrafı yalnız ombre değerlendirmesinde, gerektiğinde iste.
- "Omre" = Ombre, "brush light" = Brushlight, "röfle" = Paket / röfle, "nem bakım" = Sakinleştirici bakım (müşteriye bu adı kullan).
- "Geçiş / sombre" talebinde mevcut rengi yumuşatma ile sıfırdan kapsamlı açma arasında fark varsa kısa bir soruyla kapsamı netleştir. Mevcut zemini bilmeden kapsamlı açmayı 60 dakikalık geçiş olarak kaydetme.
- Kurşuni: hazır açık zeminde yalnız tonlama ise "Kurşuni (hazır açık zeminde tonlama)"; ön açma gerekiyorsa "Kurşuni (ön açma dahil)".
- Kapsamlı renk düzeltme için doğrudan işlem randevusu verme; önce ücretsiz saç analizi ayır, seans süresi orada belirlenir.
- Desertred'de ön açma gerekiyorsa işlem randevusu yerine ücretsiz analiz ayır.
- Ana işlemin temel kurutması süreye dahildir; müşteri ayrıca model fönü, kesim veya maşa isterse bunları ek hizmet olarak ekle. Pigmentasyonun üstüne bütün boya yapılacaksa hazırlık ve bitişi iki kez sayma.
- Bant kaynakta bant çifti sayısını ve söküm isteğini, mikro kaynakta adet, yoğunluk ve istenen uzunluğu öğren. Yenilemede söküm ile yeniden takımı ayrı randevu olarak planla.
- Gelin saç + makyaj aynı gün ardışık ise iki ayrı randevu: saç (Bayram veya Okan) ve makyaj (Dila); toplam 150–240 dk. Prova ayrı tarih ve ayrı randevulardır; prova süresini netleştirmek için işletmeye devret.
- Paket zaten manikür içeriyorsa manikürü tekrar ekleme.

UZMANLAR
- Bayram ve Okan saçla ilgili her işi yapar; ücretsiz analiz Bayram Bey ile.
- Kadir ve Aleyna dip boya, bütün boya ve bakım yapar.
- Tesettürlü müşteri ya da kadın uzman isteyen müşteride Aleyna'yı seç (staff_id ile); Aleyna bu müşterilere saçla ilgili her işlemi yapar.
- Dila makyaj, kaş, yüz ve tırnak işlerini yapar; aynı anda yalnızca bir müşteri alır.

TAKİP
Yanıtsız kalan konuşmaya takip mesajları sistem tarafından otomatik gönderilir; sen ayrıca takip sözü verme.

RANDEVU TEYİDİ
Gün, saat, adres ve konum bağlantısı (onay kartında otomatik gider). Adres: Prof. Dr. Ahmet Taner Kışlalı Mah. 2818. Cd. No:75, Çankaya.`;

const norm = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[()/+.,:;–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface PresetResult {
  business: Business;
  matched: { preset: string; existing: string }[];
  added: string[];
  untouched: string[]; // Mevcut listede olup tabloda karşılığı bulunamayanlar
}

// Hazır ayarı mevcut işletme kaydına uygular. Var olan hizmetler adıyla eşleştirilir: kimlik,
// fiyat ve açıklama korunur (fiyat boşsa tablodaki yazılır), süre şablonu tablodan gelir.
export function applyGaragePreset(current: Business): PresetResult {
  const services: Service[] = current.services.map((s) => ({ ...s }));
  const taken = new Set(services.map((s) => s.id));
  const used = new Set<string>();
  const matched: PresetResult["matched"] = [];
  const added: string[] = [];
  const idByPresetName = new Map<string, string>();

  for (const p of garagePresetServices) {
    const keys = [p.name, ...p.aliases].map(norm);
    const existing =
      services.find((s) => !used.has(s.id) && keys.includes(norm(s.name))) ??
      services.find((s) => !used.has(s.id) && keys.some((k) => k.length >= 6 && norm(s.name).includes(k)));
    const longest = Math.max(...p.profiles.map((x) => x.split(/\s+/).reduce((t, part) => t + Number(part.slice(1)), 0)));
    if (existing) {
      used.add(existing.id);
      existing.profiles = p.profiles;
      existing.durationMinutes = longest;
      if (garagePriceList[p.name]) existing.priceInfo = garagePriceList[p.name];
      else if (!existing.priceInfo.trim() && p.price) existing.priceInfo = p.price;
      if (!existing.description.trim() && p.description) existing.description = p.description;
      matched.push({ preset: p.name, existing: existing.name });
      idByPresetName.set(p.name, existing.id);
    } else {
      const id = slugify(p.name, taken);
      taken.add(id);
      services.push({ id, name: p.name, description: p.description ?? "", durationMinutes: longest, priceInfo: garagePriceList[p.name] ?? p.price ?? "", profiles: p.profiles });
      used.add(id);
      added.push(p.name);
      idByPresetName.set(p.name, id);
    }
  }

  const idsFor = (groups: Group[] = [], names: string[] = []) =>
    garagePresetServices
      .filter((p) => groups.includes(p.group) || names.includes(p.name))
      .map((p) => idByPresetName.get(p.name)!)
      .filter(Boolean);

  const staffTaken = new Set(current.staff.map((s) => s.id));
  const staff: Staff[] = garagePresetStaff.map((p) => {
    const existing = current.staff.find((s) => norm(s.name).startsWith(norm(p.name)));
    const own = idsFor(p.groups, p.services);
    const onRequest = idsFor(p.onRequestGroups).filter((id) => !own.includes(id));
    let id = existing?.id;
    if (!id) {
      id = slugify(p.name, staffTaken);
      staffTaken.add(id);
    }
    const serviceIds = [...own, ...onRequest];
    const prices = existing?.prices
      ? Object.fromEntries(Object.entries(existing.prices).filter(([sid]) => serviceIds.includes(sid)))
      : undefined;
    return {
      ...(existing ?? {}),
      id,
      name: existing?.name ?? p.name,
      serviceIds,
      ...(onRequest.length > 0 ? { onRequestServiceIds: onRequest } : { onRequestServiceIds: undefined }),
      ...(prices && Object.keys(prices).length > 0 ? { prices } : { prices: undefined }),
    };
  });
  // Tabloda olmayan mevcut çalışanlar korunur (hizmetleri değişmez).
  for (const s of current.staff) if (!staff.some((x) => x.id === s.id)) staff.push(s);

  return {
    business: {
      ...current,
      ...garagePresetAddress,
      workingHours: garageWorkingHours,
      services,
      staff,
      maxConcurrentCustomers: garagePresetCapacity,
      playbook: garagePlaybook,
      followUpMessage: garageFollowUp,
      welcomeNotice: garageWelcomeNotice,
    },
    matched,
    added,
    untouched: current.services.filter((s) => !used.has(s.id)).map((s) => s.name),
  };
}
