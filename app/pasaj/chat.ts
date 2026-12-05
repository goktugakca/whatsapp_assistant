// Vitrin önündeki sohbet kartı: o işletmenin renkleri ve yazısıyla, Karşıla'nın cevabı.
import type { Shop } from "./content";

// Kartı verilen kutuya kurar; adım adım gösterilecek parçaları sırayla döndürür:
// [müşteri, "yazıyor", asistan, müşteri, takvim onayı]
export function buildChat(el: HTMLElement, s: Shop, full: boolean): HTMLElement[] {
  const ch = s.chat;
  el.style.setProperty("--chat-in", ch.in);
  el.style.setProperty("--chat-out", ch.out);
  el.style.setProperty("--chat-accent", ch.accent);
  el.style.setProperty("--chat-on-accent", ch.onAccent);
  el.style.setProperty("--chat-line", ch.line);
  el.style.background = ch.bg;
  el.style.color = ch.fg;
  el.style.fontFamily = `var(--pj-${ch.font})`;
  el.replaceChildren();

  const head = document.createElement("div");
  head.className = "pj-chat-head";
  const avatar = document.createElement("i");
  avatar.textContent = s.name.replace(/^(Dt\.|Psk\.)\s*/, "").charAt(0);
  const who = document.createElement("div");
  const name = document.createElement("b");
  name.textContent = s.name;
  const status = document.createElement("span");
  status.textContent = "Karşıla cevaplıyor · işletme kapalı";
  who.append(name, status);
  head.append(avatar, who);
  el.appendChild(head);

  const parts: HTMLElement[] = [];
  s.msgs.forEach(([dir, text, t], k) => {
    if (k === 1 && !full) {
      const ty = document.createElement("div");
      ty.className = "pj-typing";
      ty.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));
      ty.hidden = true;
      el.appendChild(ty);
      parts.push(ty);
    }
    const m = document.createElement("div");
    m.className = `pj-msg ${dir}${full ? "" : " off"}`;
    m.textContent = text;
    const tm = document.createElement("time");
    tm.textContent = t;
    m.appendChild(tm);
    el.appendChild(m);
    parts.push(m);
  });

  const b = document.createElement("div");
  b.className = "pj-booked";
  b.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const label = document.createElement("span");
  label.textContent = `Takvime eklendi · ${s.booked}`;
  b.appendChild(label);
  if (!full) b.style.opacity = "0";
  el.appendChild(b);
  parts.push(b);
  return parts;
}
