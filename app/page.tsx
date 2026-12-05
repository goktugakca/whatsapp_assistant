import type { Metadata } from "next";
import { verticals } from "@/lib/verticals";
import { pasajFonts, pasajFontVars } from "./pasaj/fonts";
import { Pasaj } from "./pasaj/pasaj";

// Tanıtım sayfası: gece kapanmış bir pasaj; yalnız Karşıla kullanan dükkânların vitrini yanıyor.
// Sahne ve içerik app/pasaj/ altında; başvuru formu sayfanın sonunda.

export const metadata: Metadata = {
  title: "Karşıla: Siz kapalıyken müşteri karşılayan site ve asistan",
  description:
    "Kuaför, tırnak stüdyosu, diş kliniği ve psikologlara kendine benzeyen bir web sitesi ve WhatsApp, Instagram ve siteden gelen mesajlara cevap verip randevu alan yapay zekâ asistanı.",
};

const businessTypes = Object.values(verticals).map((v) => v.label);

export default function Home() {
  return <Pasaj fonts={pasajFonts} fontVars={pasajFontVars} businessTypes={businessTypes} />;
}
