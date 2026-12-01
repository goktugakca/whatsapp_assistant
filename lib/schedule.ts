import type { Service } from "./business";

// Hizmet süre şablonları ve randevuların "uzman dolu" dilimleri.
//
// Şablon, uzmanın meşgul (D) ve boşta (A: müşteri bekliyor, ör. boya etki süresi) olduğu
// aralıkları sırayla yazar: "D30 A30 D30" = 90 dakikalık ziyaret, ortadaki 30 dakikada uzman
// başka müşteriye bakabilir. Bir hizmetin birden fazla şablonu olabilir (kısa ve uzun profil);
// ilki en kısa, sonuncusu en uzun profildir. Şablonu olmayan hizmet baştan sona D sayılır.

export type Segment = { busy: boolean; minutes: number };
export type Interval = { start: string; end: string }; // ISO

const SEGMENT_RE = /^([DA])(\d{1,3})$/;

// "D20 A15 D25" → segmentler; geçersizse undefined. D ile başlayıp D ile bitmeli.
export function parsePattern(pattern: string): Segment[] | undefined {
  const parts = pattern.trim().toUpperCase().split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  const segments: Segment[] = [];
  for (const part of parts) {
    const m = SEGMENT_RE.exec(part);
    if (!m || Number(m[2]) <= 0) return undefined;
    const seg = { busy: m[1] === "D", minutes: Number(m[2]) };
    const last = segments.at(-1);
    if (last && last.busy === seg.busy) last.minutes += seg.minutes;
    else segments.push(seg);
  }
  if (!segments[0].busy || !segments.at(-1)!.busy) return undefined;
  return segments;
}

export function formatPattern(segments: Segment[]): string {
  return segments.map((s) => `${s.busy ? "D" : "A"}${s.minutes}`).join(" ");
}

export const totalMinutes = (segments: Segment[]) => segments.reduce((sum, s) => sum + s.minutes, 0);

export interface Profile {
  index: number;
  minutes: number;
  segments: Segment[];
}

// Hizmetin süre seçenekleri; şablonu yoksa tek seçenek: süresi boyunca dolu.
export function serviceProfiles(service: Pick<Service, "durationMinutes" | "profiles">): Profile[] {
  const parsed = (service.profiles ?? []).map(parsePattern).filter((p): p is Segment[] => !!p);
  const list = parsed.length > 0 ? parsed : [[{ busy: true, minutes: service.durationMinutes }]];
  return list.map((segments, index) => ({ index, minutes: totalMinutes(segments), segments }));
}

// İstenen profil; verilmemiş ya da geçersizse en uzun (belirsizlikte üst süre ayrılır).
export function pickProfile(service: Pick<Service, "durationMinutes" | "profiles">, index?: number): Profile {
  const profiles = serviceProfiles(service);
  return (index !== undefined && profiles[index]) || profiles.at(-1)!;
}

// Ana hizmetin şablonu + sonuna eklenen ek hizmetler (model fönü, kesim…). Ek hizmetin
// süresi o hizmetin en uzun profilinden alınır ve uzmanın dolu olduğu süre olarak eklenir.
export function planSegments(main: Profile, extras: Profile[] = []): Segment[] {
  const out = main.segments.map((s) => ({ ...s }));
  for (const extra of extras) {
    for (const seg of extra.segments) {
      const last = out.at(-1)!;
      if (last.busy === seg.busy) last.minutes += seg.minutes;
      else out.push({ ...seg });
    }
  }
  return out;
}

// Başlangıç anından itibaren dolu dilimler (ISO aralıklar).
export function busyIntervals(startMs: number, segments: Segment[]): Interval[] {
  const out: Interval[] = [];
  let t = startMs;
  for (const seg of segments) {
    const end = t + seg.minutes * 60_000;
    if (seg.busy) out.push({ start: new Date(t).toISOString(), end: new Date(end).toISOString() });
    t = end;
  }
  return out;
}

// Takvimde var olan bir randevunun özeti (Appointment ile uyumlu).
export interface Booked {
  id?: string;
  start: string;
  end: string;
  staffId?: string;
  busy?: Interval[]; // Yoksa baştan sona dolu
}

export const RESOURCE_NONE = "_";

const ms = (iso: string) => Date.parse(iso);

export function busyOf(b: Booked): [number, number][] {
  return (b.busy && b.busy.length > 0 ? b.busy : [{ start: b.start, end: b.end }]).map((i) => [ms(i.start), ms(i.end)]);
}

// Yeni randevu sığar mı? (1) Aynı uzmanın dolu dilimleri çakışmamalı; (2) salondaki müşteri
// sayısı (bekleyenler dahil) hiçbir anda üst sınırı aşmamalı.
export function fits(params: {
  existing: Booked[];
  staffId?: string;
  startMs: number;
  endMs: number;
  busy: [number, number][];
  maxConcurrent?: number;
}): boolean {
  const resource = params.staffId ?? RESOURCE_NONE;
  const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
  for (const other of params.existing) {
    if ((other.staffId ?? RESOURCE_NONE) !== resource) continue;
    const theirs = busyOf(other);
    if (params.busy.some((mine) => theirs.some((t) => overlaps(mine, t)))) return false;
  }
  if (params.maxConcurrent && params.maxConcurrent > 0) {
    // Yeni randevunun süresi içinde aynı anda salonda olan en fazla müşteri sayısı.
    const events: [number, number][] = [];
    for (const other of params.existing) {
      const s = Math.max(ms(other.start), params.startMs);
      const e = Math.min(ms(other.end), params.endMs);
      if (s < e) events.push([s, 1], [e, -1]);
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // aynı anda biten önce düşer
    let current = 0;
    for (const [, delta] of events) {
      current += delta;
      if (current + 1 > params.maxConcurrent) return false;
    }
  }
  return true;
}
