// Pasajdaki dokular: dükkânların web siteleri, tabelalar, kepenk, not kâğıdı, neon, mozaik.
// Hepsi 2D canvas ile çizilir; 3D sahne de düz görünüm de bunları kullanır.
import type { Fonts, Shop } from "./content";

type G = CanvasRenderingContext2D;

function cv(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

// Her çizimde aynı görüntü çıksın diye sabit tohumlu rastgele sayı.
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrap(g: G, text: string, x: number, y: number, max: number, lh: number) {
  let line = "";
  for (const w of text.split(" ")) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > max && line) {
      g.fillText(line, x, y);
      y += lh;
      line = w;
    } else line = t;
  }
  if (line) g.fillText(line, x, y);
}

function spaced(g: G, text: string, x: number, y: number, sp: number) {
  for (const ch of text) {
    g.fillText(ch, x, y);
    x += g.measureText(ch).width + sp;
  }
}

function spacedCenter(g: G, text: string, cx: number, y: number, sp: number) {
  g.textAlign = "left";
  let w = -sp;
  for (const ch of text) w += g.measureText(ch).width + sp;
  spaced(g, text, cx - w / 2, y, sp);
}

function nav(g: G, F: Fonts, items: string[], color: string) {
  g.fillStyle = color;
  g.globalAlpha = 0.72;
  g.font = `500 24px ${F.ui}`;
  let x = 1600 - 80;
  for (const it of [...items].reverse()) {
    x -= g.measureText(it).width;
    g.fillText(it, x, 92);
    x -= 44;
  }
  g.globalAlpha = 1;
}

function blob(g: G, x: number, y: number, r: number, col: string, clear: string) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col);
  gr.addColorStop(1, clear);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/* Dört örnek işletmenin web sitesi (vitrindeki ekranda görünür). */
export function drawSite(s: Shop, i: number, F: Fonts): HTMLCanvasElement {
  const [c, g] = cv(1600, 1000);
  const rnd = seeded(7 + i * 31);
  g.fillStyle = s.bg;
  g.fillRect(0, 0, 1600, 1000);

  if (i === 0) {
    for (let k = 0; k < 220; k++) {
      const x0 = 820 + rnd() * 260;
      const sway = 260 + rnd() * 260;
      const grd = g.createLinearGradient(0, 0, 0, 1000);
      grd.addColorStop(0, "rgba(201,168,106,0)");
      grd.addColorStop(0.4, `rgba(${(200 + rnd() * 40) | 0},${(150 + rnd() * 40) | 0},${(90 + rnd() * 30) | 0},${0.25 + rnd() * 0.45})`);
      grd.addColorStop(1, "rgba(120,80,40,0.05)");
      g.strokeStyle = grd;
      g.lineWidth = 0.8 + rnd() * 2.4;
      g.beginPath();
      g.moveTo(x0, -40);
      g.bezierCurveTo(x0 + sway, 260 + rnd() * 120, x0 - sway * 0.3, 620 + rnd() * 120, x0 + 420 + rnd() * 200, 1040);
      g.stroke();
    }
    const fade = g.createLinearGradient(760, 0, 1100, 0);
    fade.addColorStop(0, s.bg);
    fade.addColorStop(1, "rgba(14,14,13,0)");
    g.fillStyle = fade;
    g.fillRect(760, 0, 340, 1000);
    g.fillStyle = s.fg;
    g.font = `italic 400 34px ${F.playfair}`;
    g.fillText("Makas & Ayna", 80, 92);
    nav(g, F, ["Hizmetler", "Fiyatlar", "Ekip", "İletişim"], s.fg);
    g.strokeStyle = "rgba(201,168,106,0.5)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(80, 130);
    g.lineTo(1520, 130);
    g.stroke();
    g.fillStyle = s.accent;
    g.font = `600 20px ${F.ui}`;
    spaced(g, "KUAFÖR · NİŞANTAŞI · 2016", 80, 250, 5);
    g.fillStyle = s.fg;
    g.font = `700 132px ${F.playfair}`;
    g.fillText("Kesim.", 72, 400);
    g.fillText("Renk.", 72, 530);
    g.fillStyle = s.accent;
    g.font = `italic 400 132px ${F.playfair}`;
    g.fillText("Cesaret.", 72, 660);
    g.fillStyle = "rgba(242,238,230,0.78)";
    g.font = `400 28px ${F.ui}`;
    wrap(g, "Saçınızı dinleyerek kesiyoruz. Renkte cesur, bakımda titiz bir ekip.", 80, 740, 620, 40);
    g.fillStyle = s.fg;
    g.font = `600 28px ${F.ui}`;
    g.fillText("Randevu al  →", 80, 862);
    g.fillStyle = s.accent;
    g.fillRect(80, 876, 196, 2);
    g.strokeStyle = "rgba(201,168,106,0.35)";
    g.beginPath();
    g.moveTo(0, 930);
    g.lineTo(1600, 930);
    g.stroke();
    g.fillStyle = "rgba(242,238,230,0.6)";
    g.font = `500 22px ${F.ui}`;
    g.fillText("Kesim 4.000 TL'den     ·     Balyaj 9.980 TL'den     ·     Renk düzeltme ücretsiz analizle     ·     Pzt–Cmt 10:00–20:00", 80, 972);
  }

  if (i === 1) {
    blob(g, 1220, 420, 520, "rgba(255,150,190,0.55)", "rgba(255,214,231,0)");
    blob(g, 1450, 820, 300, "rgba(215,38,61,0.25)", "rgba(255,214,231,0)");
    ["#B5122E", "#E0457B", "#F7A1C4", "#6B2D5C", "#FFF4F8"].forEach((col, k) => {
      g.save();
      g.translate(1190, 960);
      g.rotate(-0.62 + k * 0.31);
      g.translate(0, -470);
      g.shadowColor = "rgba(110,16,48,0.35)";
      g.shadowBlur = 30;
      g.shadowOffsetY = 14;
      g.fillStyle = col;
      rr(g, -62, -170, 124, 300, 62);
      g.fill();
      g.shadowColor = "transparent";
      const hl = g.createLinearGradient(-60, 0, 60, 0);
      hl.addColorStop(0, "rgba(255,255,255,0)");
      hl.addColorStop(0.35, "rgba(255,255,255,0.55)");
      hl.addColorStop(0.5, "rgba(255,255,255,0)");
      g.fillStyle = hl;
      rr(g, -40, -150, 40, 220, 20);
      g.fill();
      g.restore();
    });
    for (let k = 0; k < 18; k++) {
      const x = 900 + rnd() * 640;
      const y = 160 + rnd() * 700;
      const r = 3 + rnd() * 6;
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.beginPath();
      g.moveTo(x, y - r * 2);
      g.lineTo(x + r * 0.5, y - r * 0.5);
      g.lineTo(x + r * 2, y);
      g.lineTo(x + r * 0.5, y + r * 0.5);
      g.lineTo(x, y + r * 2);
      g.lineTo(x - r * 0.5, y + r * 0.5);
      g.lineTo(x - r * 2, y);
      g.lineTo(x - r * 0.5, y - r * 0.5);
      g.fill();
    }
    g.fillStyle = s.fg;
    g.font = `600 34px ${F.fredoka}`;
    g.fillText("Lal Nail Studio", 80, 92);
    nav(g, F, ["Renkler", "Fiyatlar", "Galeri", "Bize ulaşın"], s.fg);
    g.fillStyle = s.accent;
    g.font = `600 20px ${F.fredoka}`;
    spaced(g, "TIRNAK STÜDYOSU · KADIKÖY", 80, 250, 4);
    g.fillStyle = s.fg;
    g.font = `600 118px ${F.fredoka}`;
    g.fillText("Rengini seç,", 72, 390);
    g.fillText("gerisini", 72, 510);
    g.fillStyle = s.accent;
    g.fillText("bize bırak.", 72, 630);
    g.fillStyle = "rgba(110,16,48,0.78)";
    g.font = `500 28px ${F.fredoka}`;
    wrap(g, "Kalıcı oje, protez tırnak ve nail art. Her renk bir kere denenir, sonra sizin olur.", 80, 712, 640, 40);
    g.fillStyle = s.accent;
    rr(g, 80, 800, 236, 72, 36);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.font = `600 28px ${F.fredoka}`;
    g.fillText("Randevu al", 122, 846);
    ["Bordo", "Pudra", "Mürdüm", "Süt beyaz"].forEach((n, k) => {
      const x = 360 + k * 130;
      g.fillStyle = ["#B5122E", "#F7A1C4", "#6B2D5C", "#FFF4F8"][k];
      g.beginPath();
      g.arc(x + 16, 836, 16, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(110,16,48,0.25)";
      g.stroke();
      g.fillStyle = s.fg;
      g.font = `500 18px ${F.fredoka}`;
      g.fillText(n, x + 40, 843);
    });
  }

  if (i === 2) {
    for (let k = 0; k < 9; k++) {
      g.strokeStyle = `rgba(27,127,140,${0.06 + k * 0.025})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(1220, 520, 120 + k * 46, 0, Math.PI * 2);
      g.stroke();
    }
    blob(g, 1220, 520, 330, "rgba(127,227,238,0.55)", "rgba(244,250,251,0)");
    g.shadowColor = "rgba(13,63,71,0.18)";
    g.shadowBlur = 50;
    g.shadowOffsetY = 20;
    g.fillStyle = "#FFFFFF";
    rr(g, 1010, 360, 420, 330, 22);
    g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = s.fg;
    g.font = `700 28px ${F.manrope}`;
    g.fillText("Bugün boş saatler", 1046, 420);
    g.fillStyle = "rgba(13,63,71,0.6)";
    g.font = `500 20px ${F.manrope}`;
    g.fillText("Perşembe · 4 Aralık", 1046, 454);
    ["10:40", "14:00", "17:20"].forEach((t, k) => {
      const x = 1046 + k * 122;
      g.fillStyle = k === 2 ? s.accent : "#E6F3F5";
      rr(g, x, 486, 106, 54, 14);
      g.fill();
      g.fillStyle = k === 2 ? "#FFFFFF" : s.fg;
      g.font = `700 24px ${F.manrope}`;
      g.fillText(t, x + 20, 522);
    });
    g.fillStyle = "rgba(13,63,71,0.7)";
    g.font = `500 20px ${F.manrope}`;
    g.fillText("Muayene yaklaşık 20 dakika sürer.", 1046, 610);
    g.fillText("Acil hastaya aynı gün randevu.", 1046, 642);
    g.fillStyle = s.fg;
    g.font = `700 32px ${F.manrope}`;
    g.fillText("Dt. Elif Kaya", 80, 92);
    nav(g, F, ["Tedaviler", "Fiyatlar", "Klinik", "Ulaşım"], s.fg);
    g.fillStyle = s.accent;
    g.font = `700 20px ${F.manrope}`;
    spaced(g, "DİŞ KLİNİĞİ · ÇANKAYA", 80, 250, 4);
    g.fillStyle = s.fg;
    g.font = `700 104px ${F.manrope}`;
    g.fillText("Korkmadan", 72, 380);
    g.fillText("gelin.", 72, 494);
    g.fillStyle = s.accent;
    g.fillText("Önce konuşalım.", 72, 608);
    g.fillStyle = "rgba(13,63,71,0.78)";
    g.font = `500 28px ${F.manrope}`;
    wrap(g, "Genel diş, implant ve çocuk diş hekimliği. Her tedaviden önce planı birlikte konuşuruz.", 80, 690, 680, 40);
    g.fillStyle = s.accent;
    rr(g, 80, 790, 270, 72, 14);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.font = `700 26px ${F.manrope}`;
    g.fillText("Muayene randevusu", 108, 835);
    g.fillStyle = "rgba(13,63,71,0.65)";
    g.font = `500 22px ${F.manrope}`;
    g.fillText("Pzt–Cmt 09:00–19:00   ·   Tunalı Hilmi Cad. 88", 80, 940);
  }

  if (i === 3) {
    const clear = "rgba(231,230,240,0)";
    blob(g, 1180, 380, 420, "rgba(179,173,255,0.6)", clear);
    blob(g, 1400, 640, 360, "rgba(255,190,170,0.45)", clear);
    blob(g, 1060, 760, 300, "rgba(140,200,255,0.35)", clear);
    g.strokeStyle = "rgba(46,43,82,0.25)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(1240, 520, 250, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(46,43,82,0.7)";
    g.font = `italic 400 34px ${F.newsreader}`;
    wrap(g, "“Değişim, anlaşıldığını hissettiğinde başlar.”", 1060, 510, 380, 44);
    g.fillStyle = s.fg;
    g.font = `400 34px ${F.newsreader}`;
    g.fillText("Psk. Deniz Arslan", 80, 92);
    nav(g, F, ["Yaklaşım", "Seanslar", "Ücretler", "İletişim"], s.fg);
    g.fillStyle = s.accent;
    g.font = `600 20px ${F.ui}`;
    spaced(g, "PSİKOLOJİK DANIŞMANLIK", 80, 250, 4);
    g.fillStyle = s.fg;
    g.font = `400 112px ${F.newsreader}`;
    g.fillText("Acele yok.", 72, 390);
    g.font = `italic 400 112px ${F.newsreader}`;
    g.fillText("Hazır olduğunuzda", 72, 510);
    g.font = `400 112px ${F.newsreader}`;
    g.fillText("yazın.", 72, 630);
    g.fillStyle = "rgba(46,43,82,0.78)";
    g.font = `400 30px ${F.newsreader}`;
    wrap(g, "Bireysel ve çift terapisi. Online ve Moda'daki ofiste yüz yüze.", 80, 712, 640, 42);
    g.fillStyle = s.fg;
    g.font = `italic 400 32px ${F.newsreader}`;
    g.fillText("Ön görüşme için yazın  →", 80, 840);
    g.fillRect(80, 856, 330, 1.5);
    g.fillStyle = "rgba(46,43,82,0.6)";
    g.font = `500 21px ${F.ui}`;
    g.fillText("İlk görüşme 50 dakika   ·   Mesajlarınızı yalnızca terapistiniz görür", 80, 940);
  }
  return c;
}

export function drawSign(
  sg: { bg: string; fg: string; font: keyof Fonts; style: string; size: number; text: string },
  F: Fonts,
): HTMLCanvasElement {
  const [c, g] = cv(1600, 200);
  g.fillStyle = sg.bg;
  g.fillRect(0, 0, 1600, 200);
  g.fillStyle = sg.fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = sg.size;
  g.font = `${sg.style} ${size}px ${F[sg.font]}`;
  while (g.measureText(sg.text).width > 1480 && size > 30) {
    size -= 4;
    g.font = `${sg.style} ${size}px ${F[sg.font]}`;
  }
  g.fillText(sg.text, 800, 106);
  return c;
}

export function drawFillerSign(text: string, F: Fonts): HTMLCanvasElement {
  const [c, g] = cv(1600, 200);
  const gr = g.createLinearGradient(0, 0, 0, 200);
  gr.addColorStop(0, "#2A2C31");
  gr.addColorStop(1, "#1B1D21");
  g.fillStyle = gr;
  g.fillRect(0, 0, 1600, 200);
  g.fillStyle = "#C9C2B2";
  g.font = `600 70px ${F.ui}`;
  g.textBaseline = "middle";
  spacedCenter(g, text.toLocaleUpperCase("tr"), 800, 106, 10);
  return c;
}

export function drawShutter(): HTMLCanvasElement {
  const [c, g] = cv(1024, 1024);
  const rnd = seeded(11);
  for (let y = 0; y < 1024; y += 32) {
    const gr = g.createLinearGradient(0, y, 0, y + 32);
    gr.addColorStop(0, "#2B2F37");
    gr.addColorStop(0.18, "#7B818D");
    gr.addColorStop(0.45, "#4A4F59");
    gr.addColorStop(0.8, "#30343C");
    gr.addColorStop(1, "#16181D");
    g.fillStyle = gr;
    g.fillRect(0, y, 1024, 32);
  }
  for (let k = 0; k < 90; k++) {
    g.fillStyle = `rgba(20,16,12,${0.05 + rnd() * 0.1})`;
    g.fillRect(rnd() * 1024, rnd() * 300, 2 + rnd() * 10, 300 + rnd() * 700);
  }
  for (let k = 0; k < 40; k++) {
    g.fillStyle = `rgba(150,120,90,${0.04 + rnd() * 0.06})`;
    g.beginPath();
    g.arc(rnd() * 1024, rnd() * 1024, 20 + rnd() * 90, 0, Math.PI * 2);
    g.fill();
  }
  const bot = g.createLinearGradient(0, 700, 0, 1024);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(1, "rgba(10,8,6,0.45)");
  g.fillStyle = bot;
  g.fillRect(0, 700, 1024, 324);
  return c;
}

export function drawNote(F: Fonts): HTMLCanvasElement {
  const [c, g] = cv(600, 440);
  g.fillStyle = "#EDE6D3";
  g.fillRect(0, 0, 600, 440);
  g.fillStyle = "rgba(120,100,70,0.08)";
  for (let k = 0; k < 30; k++) g.fillRect(0, 40 + k * 14, 600, 1);
  g.fillStyle = "rgba(230,225,210,0.75)";
  g.save();
  g.translate(300, 8);
  g.rotate(-0.04);
  g.fillRect(-90, -14, 180, 34);
  g.restore();
  g.fillStyle = "#1E2A55";
  g.font = `600 64px ${F.caveat}`;
  g.fillText("Kapalıyız.", 52, 130);
  g.font = `600 50px ${F.caveat}`;
  g.fillText("Mesaj atın, cevapsız", 52, 220);
  g.fillText("kalmaz. Söz.", 52, 290);
  g.fillStyle = "#C8402A";
  g.font = `600 46px ${F.caveat}`;
  g.fillText("— Karşıla", 320, 380);
  return c;
}

export function drawNeon(text: string, F: Fonts): HTMLCanvasElement {
  const [c, g] = cv(2048, 512);
  g.font = `800 300px ${F.display}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.shadowColor = "#FF6B3D";
  g.shadowBlur = 60;
  g.strokeStyle = "rgba(255,107,61,0.9)";
  g.lineWidth = 26;
  g.strokeText(text, 1024, 260);
  g.shadowBlur = 20;
  g.strokeStyle = "#FF9B78";
  g.lineWidth = 12;
  g.strokeText(text, 1024, 260);
  g.shadowBlur = 0;
  g.strokeStyle = "#FFE8DC";
  g.lineWidth = 4;
  g.strokeText(text, 1024, 260);
  return c;
}

export function drawOpen(F: Fonts): HTMLCanvasElement {
  const [c, g] = cv(512, 240);
  g.fillStyle = "#0B0B0D";
  rr(g, 8, 8, 496, 224, 26);
  g.fill();
  g.strokeStyle = "#5BD68A";
  g.lineWidth = 6;
  g.shadowColor = "#5BD68A";
  g.shadowBlur = 18;
  rr(g, 26, 26, 460, 188, 18);
  g.stroke();
  g.fillStyle = "#BFF5D2";
  g.font = `800 120px ${F.display}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("AÇIK", 256, 126);
  return c;
}

export function drawTerrazzo(): HTMLCanvasElement {
  const [c, g] = cv(1024, 1024);
  const rnd = seeded(23);
  g.fillStyle = "#2E2A26";
  g.fillRect(0, 0, 1024, 1024);
  const cols = ["#CFC6B6", "#8E8272", "#5B5048", "#B49F82", "#6D787B", "#E2DACB", "#3D3733"];
  for (let k = 0; k < 3400; k++) {
    const x = rnd() * 1024;
    const y = rnd() * 1024;
    const r = 1 + Math.pow(rnd(), 3) * 7;
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    g.globalAlpha = 0.55 + rnd() * 0.4;
    g.beginPath();
    const n = 5 + ((rnd() * 3) | 0);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const r2 = r * (0.6 + rnd() * 0.6);
      if (j) g.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
      else g.moveTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
    }
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = "rgba(205,190,160,0.35)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 1024, 1024);
  return c;
}

export function drawEmptyBack(): HTMLCanvasElement {
  const [c, g] = cv(1600, 1000);
  g.fillStyle = "#16120F";
  g.fillRect(0, 0, 1600, 1000);
  g.setLineDash([26, 18]);
  g.strokeStyle = "#FF6B3D";
  g.lineWidth = 6;
  g.strokeRect(70, 70, 1460, 860);
  return c;
}
