// Ana sayfadaki pasajın içeriği: örnek dükkânlar, kepengi inik komşular ve paketler.
// İşletmeler örnektir; gerçek müşteri çalışmaları geldikçe değiştirilecek.

export type FontKey = "display" | "ui" | "playfair" | "fredoka" | "manrope" | "newsreader" | "caveat";
export type Fonts = Record<FontKey, string>;

export interface Shop {
  sector: string;
  name: string;
  place: string;
  side: -1 | 1; // -1 sol duvar, 1 sağ duvar
  clock: string;
  bg: string;
  fg: string;
  accent: string;
  glow: string;
  interior: string;
  sign: { bg: string; fg: string; font: FontKey; style: string; size: number; text: string; brightness: number };
  chat: { bg: string; fg: string; in: string; out: string; accent: string; onAccent: string; line: string; font: FontKey };
  msgs: [dir: "in" | "out", text: string, time: string][];
  booked: string;
}

export const shops: Shop[] = [
  {
    sector: "Kuaför",
    name: "Makas & Ayna",
    place: "Nişantaşı",
    side: -1,
    clock: "23:47 · salon kapalı, asistan açık",
    bg: "#0E0E0D",
    fg: "#F2EEE6",
    accent: "#C9A86A",
    glow: "#E0B56E",
    interior: "#2A2118",
    sign: { bg: "#0B0B0B", fg: "#D8BC86", font: "playfair", style: "italic 400", size: 92, text: "Makas & Ayna", brightness: 1.2 },
    chat: { bg: "#161513", fg: "#F2EEE6", in: "#2B2720", out: "#1F1D19", accent: "#C9A86A", onAccent: "#111111", line: "#3A352B", font: "ui" },
    msgs: [
      ["in", "Balyaj ne kadar? Saçım omuz hizasında.", "23:47"],
      ["out", "Omuz hizasında balyaj 9.980 TL'den başlıyor, net fiyat ücretsiz saç analizinde belli olur. Cuma 14:00'te Okan Bey müsait, ayırayım mı?", "23:47"],
      ["in", "Olur, ayırın.", "23:48"],
    ],
    booked: "Cuma 14:00 · Saç analizi · Okan Bey",
  },
  {
    sector: "Tırnak stüdyosu",
    name: "Lal Nail Studio",
    place: "Kadıköy",
    side: 1,
    clock: "00:12 · stüdyo kapalı, asistan açık",
    bg: "#FFD6E7",
    fg: "#6E1030",
    accent: "#D7263D",
    glow: "#FF6FA3",
    interior: "#3A1424",
    sign: { bg: "#FFC2D8", fg: "#B0183A", font: "fredoka", style: "600", size: 96, text: "Lal Nail Studio", brightness: 0.9 },
    chat: { bg: "#FFF1F6", fg: "#5C0F2A", in: "#FFD6E7", out: "#FFFFFF", accent: "#D7263D", onAccent: "#FFFFFF", line: "#F7C3D6", font: "fredoka" },
    msgs: [
      ["in", "Cumartesi kalıcı oje için yer var mı?", "00:12"],
      ["out", "Var! Dila Hanım'da 11:00 ve 15:30 boş. Hangisi size uyar?", "00:12"],
      ["in", "15:30 olsun", "00:13"],
    ],
    booked: "Cumartesi 15:30 · Kalıcı oje · Dila Hanım",
  },
  {
    sector: "Diş kliniği",
    name: "Dt. Elif Kaya",
    place: "Çankaya",
    side: -1,
    clock: "07:05 · klinik kapalı, asistan açık",
    bg: "#F4FAFB",
    fg: "#0D3F47",
    accent: "#1B7F8C",
    glow: "#7FE3EE",
    interior: "#10343A",
    sign: { bg: "#F7FCFD", fg: "#136C78", font: "manrope", style: "700", size: 80, text: "Dt. Elif Kaya · Diş Kliniği", brightness: 0.62 },
    chat: { bg: "#FFFFFF", fg: "#0E3A41", in: "#DDF0F3", out: "#F1F6F7", accent: "#1B7F8C", onAccent: "#FFFFFF", line: "#D7E8EB", font: "manrope" },
    msgs: [
      ["in", "Dişim çok ağrıyor, bugün bakabilir misiniz?", "07:05"],
      ["out", "Geçmiş olsun. Bugün 17:20'de acil muayene için yer var. Ağrı kesici aldıysanız gelince hekimimize söyleyin.", "07:05"],
      ["in", "Tamam, geliyorum.", "07:06"],
    ],
    booked: "Bugün 17:20 · Acil muayene · Dt. Elif Kaya",
  },
  {
    sector: "Psikolog",
    name: "Psk. Deniz Arslan",
    place: "Online ve yüz yüze",
    side: 1,
    clock: "22:30 · ofis kapalı, asistan açık",
    bg: "#E7E6F0",
    fg: "#2E2B52",
    accent: "#5B57A0",
    glow: "#B3ADFF",
    interior: "#22203A",
    sign: { bg: "#2C2A45", fg: "#E7E6F0", font: "newsreader", style: "400", size: 88, text: "Psk. Deniz Arslan", brightness: 1.15 },
    chat: { bg: "#F4F3F9", fg: "#2B2848", in: "#E2E0F0", out: "#FFFFFF", accent: "#5B57A0", onAccent: "#FFFFFF", line: "#DCDAEA", font: "newsreader" },
    msgs: [
      ["in", "İlk kez terapi alacağım, nasıl ilerliyor?", "22:30"],
      ["out", "İlk görüşme 50 dakika; tanışmak ve ihtiyacınızı anlamak için. Mesajlarınızı yalnızca Deniz Hanım görür. Perşembe 19:00 uygun mu?", "22:31"],
      ["in", "Uygun, teşekkürler.", "22:33"],
    ],
    booked: "Perşembe 19:00 · Ön görüşme (online)",
  },
];

export const fillers = ["Saatçi Nedim", "Terzi Hüsnü", "Fotoğrafçı Işık", "Kırtasiye Kalem", "Çiçekçi Lale", "Optik Bakış"];

// Fiyatlar KDV hariç (Aralık 2026 piyasa araştırması: reports/).
export const plans = [
  { name: "Asistan", price: "1.490 TL", unit: "/ay", body: "WhatsApp + Instagram, 6 çalışana kadar. Tek kanal isteyene 990 TL.", foot: "Kurulum 2.490 TL · yıllık ödemede yok", main: false },
  { name: "Klinik", price: "2.490 TL", unit: "/ay", body: "Diş kliniği ve psikolog için: sınırsız çalışan, ayda ~1.000 konuşma, sıkı gizlilik ayarları.", foot: "Kurulum 2.490 TL · yıllık ödemede yok", main: false },
  { name: "Site + asistan", price: "1.990 TL", unit: "/ay", body: "Size özel tasarlanmış site, alan adı ve barındırma dahil.", foot: "Site kurulumu 9.900 TL", main: true },
  { name: "Pro", price: "4.500 TL", unit: "/ay'dan", body: "Fotoğrafa göre fiyat, eski konuşmalardan öğrenen asistan.", foot: "Kurulum işletmeye göre", main: false },
];
