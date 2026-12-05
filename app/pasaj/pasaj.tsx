"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WaitlistForm } from "../waitlist-form";
import { plans, shops, type Fonts, type Shop } from "./content";
import { drawSite } from "./drawings";
import "./pasaj.css";

// Ana sayfa: gece kapanmış bir pasaj. Masaüstünde 3D sahne (scene.ts, ayrı paket olarak sonradan
// yüklenir); telefonda, hareket azaltma açıksa ya da WebGL yoksa aynı hikâye düz sayfa olarak.

type Mode = "pending" | "scene" | "flat";

const fontChecks = (F: Fonts) => [
  `700 40px ${F.playfair}`,
  `italic 400 40px ${F.playfair}`,
  `600 40px ${F.fredoka}`,
  `500 40px ${F.fredoka}`,
  `700 40px ${F.manrope}`,
  `500 40px ${F.manrope}`,
  `400 40px ${F.newsreader}`,
  `italic 400 40px ${F.newsreader}`,
  `800 40px ${F.display}`,
  `600 40px ${F.ui}`,
  `500 40px ${F.ui}`,
  `600 40px ${F.caveat}`,
];

// Telefonda hafif 3D; belleği ya da işlemcisi zayıf cihazda düz sayfa. Safari belleği
// bildirmez, o yüzden bilinmiyorsa yeterli sayılır.
function weakDevice() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory !== undefined && nav.deviceMemory < 4) || (navigator.hardwareConcurrency || 4) < 4;
}

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function Pasaj({ fonts, fontVars, businessTypes }: { fonts: Fonts; fontVars: string; businessTypes: string[] }) {
  const [mode, setMode] = useState<Mode>("pending");
  const [lite, setLite] = useState(false);
  const progressBar = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const labelSector = useRef<HTMLElement>(null);
  const labelName = useRef<HTMLElement>(null);
  const labelPlace = useRef<HTMLElement>(null);
  const labelClock = useRef<HTMLSpanElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const finale = useRef<HTMLElement>(null);
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    const narrow = window.matchMedia("(max-width: 820px)").matches;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const liteMode = narrow || window.matchMedia("(pointer: coarse)").matches;
    if (still || !hasWebGL() || (liteMode && weakDevice())) {
      Promise.resolve().then(() => {
        if (!cancelled) setMode("flat");
      });
      return () => {
        cancelled = true;
      };
    }
    const ready = Promise.all(fontChecks(fonts).map((f) => document.fonts.load(f).catch(() => null)));
    Promise.race([ready, new Promise((r) => setTimeout(r, 3000))])
      .then(() => import("./scene"))
      .then(({ startPasaj }) => {
        if (cancelled) return;
        stop = startPasaj(
          {
            canvas: canvas.current!,
            track: track.current!,
            hero: hero.current!,
            stage: stage.current!,
            label: label.current!,
            labelSector: labelSector.current!,
            labelName: labelName.current!,
            labelPlace: labelPlace.current!,
            labelClock: labelClock.current!,
            chat: chat.current!,
            finale: finale.current!,
            rail: rail.current!,
            progressBar: progressBar.current!,
          },
          fonts,
          { lite: liteMode },
        );
        setLite(liteMode);
        setMode("scene");
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setMode("flat");
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [fonts]);

  const heroText = (
    <>
      <h1>
        Pasaj kapandı. Bazı dükkânlar hâlâ <em>müşteri karşılıyor.</em>
      </h1>
      <p>
        Karşıla işletmenize kendine benzeyen bir web sitesi kurar. Siz kapalıyken gelen her mesaja sizin adınıza cevap
        verir, randevuyu takviminize yazar.
      </p>
    </>
  );

  const plansBlock = (
    <>
      <div className="pj-plans">
        {plans.map((p) => (
          <div key={p.name} className={p.main ? "pj-plan pj-plan-main" : "pj-plan"}>
            <b>{p.name}</b>
            <span>
              {p.price}
              <i>{p.unit}</i>
            </span>
            <small>{p.body}</small>
            <small>{p.foot}</small>
          </div>
        ))}
      </div>
      <span className="pj-note">Fiyatlara KDV dahil değildir. 14 gün ücretsiz deneyin; yıllık ödemede 2 ay bizden.</span>
    </>
  );

  const finaleBody = (
    <>
      <h2>Sıradaki dükkân sizinki.</h2>
      <p>
        Tanışmaya gelir, fotoğraf çeker, sizi dinleriz. İki taslak gösteririz, birini seçersiniz. Site ve asistan aynı gün
        açılır.
      </p>
      {/* Telefonda paketler finalin üstüne sığmaz; aşağıda ayrı bölümde durur. */}
      {!lite && plansBlock}
      <div className="pj-actions">
        <Link className="pj-cta" href="/demo">
          Asistanla yazışın
        </Link>
        <a className="pj-cta-line" href={lite ? "#paketler" : "#pilot"}>
          {lite ? "Paketler" : "Bize ulaşın"}
        </a>
      </div>
      <span className="pj-note">Pasajdaki işletmeler örnektir.</span>
    </>
  );

  return (
    <div className={`pj ${fontVars}`} data-mode={mode} data-lite={lite ? "" : undefined}>
      <header className="pj-top">
        <Link className="pj-mark" href="/">
          karşıla
        </Link>
        <nav>
          <Link href="/giris">Giriş</Link>
          <Link className="pj-top-cta" href="/demo">
            Asistanla yazışın
          </Link>
        </nav>
      </header>

      {mode !== "flat" && (
        <>
          <canvas ref={canvas} className="pj-scene" aria-hidden="true" />
          <section ref={hero} className="pj-hero">
            <div className="pj-hero-title">{heroText}</div>
            <span className="pj-hint">Kaydırın, kepenk açılsın</span>
          </section>
          <div ref={stage} className="pj-stage">
            <div ref={label} className="pj-label is-hidden">
              <small ref={labelSector} />
              <strong ref={labelName} />
              <em ref={labelPlace} />
              <span ref={labelClock} className="pj-clock" />
            </div>
            <div ref={chat} className="pj-chat is-hidden" aria-live="polite" />
          </div>
          <section ref={finale} className="pj-finale is-hidden">
            {finaleBody}
          </section>
          <nav ref={rail} className="pj-rail" aria-label="Pasajda git" />
          <div className="pj-progress" aria-hidden="true">
            <div ref={progressBar} />
          </div>
          <div ref={track} className="pj-track" />
          {lite && (
            <section id="paketler" className="pj-plans-sec">
              <h2>Paketler</h2>
              {plansBlock}
            </section>
          )}
        </>
      )}

      {mode === "flat" && (
        <main className="pj-flat">
          <section className="pj-f-hero">{heroText}</section>
          {shops.map((s, i) => (
            <FlatShop key={s.name} shop={s} index={i} fonts={fonts} />
          ))}
          <section className="pj-f-end">{finaleBody}</section>
        </main>
      )}

      <section id="pilot" className="pj-pilot">
        <div className="pj-pilot-in">
          <div className="pj-pilot-text">
            <h2>Dükkânınızı birlikte kuralım.</h2>
            <p>
              Bilgilerinizi bırakın, sizi arayalım. Tanışmaya gelir, hizmet, fiyat ve çalışan bilgilerinizi biz gireriz.
            </p>
          </div>
          <div className="pj-pilot-card">
            <WaitlistForm businessTypes={businessTypes} />
          </div>
        </div>
        <footer className="pj-foot">
          <span>Karşıla bağımsız bir üründür. WhatsApp ve Instagram, Meta Platforms, Inc.&apos;in markalarıdır.</span>
          <Link href="/gizlilik">Gizlilik politikası</Link>
        </footer>
      </section>
    </div>
  );
}

function FlatShop({ shop, index, fonts }: { shop: Shop; index: number; fonts: Fonts }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    let cancelled = false;
    Promise.race([Promise.all(fontChecks(fonts).map((f) => document.fonts.load(f).catch(() => null))), new Promise((r) => setTimeout(r, 3000))]).then(() => {
      if (cancelled) return;
      const c = drawSite(shop, index, fonts);
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", `${shop.name} için örnek web sitesi`);
      el.replaceChildren(c);
    });
    return () => {
      cancelled = true;
    };
  }, [shop, index, fonts]);

  const ch = shop.chat;
  const style = {
    "--chat-in": ch.in,
    "--chat-out": ch.out,
    "--chat-accent": ch.accent,
    "--chat-on-accent": ch.onAccent,
    "--chat-line": ch.line,
    background: ch.bg,
    color: ch.fg,
    fontFamily: `var(--pj-${ch.font})`,
  } as React.CSSProperties;

  return (
    <section className="pj-f-shop" style={{ "--glow": shop.glow } as React.CSSProperties}>
      <div className="pj-label">
        <small>
          {shop.sector} · {shop.place}
        </small>
        <strong>{shop.name}</strong>
        <span className="pj-clock">{shop.clock}</span>
      </div>
      <div ref={holder} className="pj-f-site" style={{ background: shop.bg }} />
      <div className="pj-chat" style={style}>
        <div className="pj-chat-head">
          <i>{shop.name.replace(/^(Dt\.|Psk\.)\s*/, "").charAt(0)}</i>
          <div>
            <b>{shop.name}</b>
            <span>Karşıla cevaplıyor · işletme kapalı</span>
          </div>
        </div>
        {shop.msgs.map(([dir, text, time]) => (
          <div key={text} className={`pj-msg ${dir}`}>
            {text}
            <time>{time}</time>
          </div>
        ))}
        <div className="pj-booked">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span>Takvime eklendi · {shop.booked}</span>
        </div>
      </div>
    </section>
  );
}
