// Ana sayfadaki yazılar: Karşıla'nın kendi sesi (Bricolage + Familjen) ve örnek dükkânların
// her birinin kendi yazısı. Canvas çizimleri gerçek aile adını ister; o yüzden style.fontFamily de verilir.
import { Bricolage_Grotesque, Caveat, Familjen_Grotesk, Fredoka, Manrope, Newsreader, Playfair_Display } from "next/font/google";
import type { Fonts } from "./content";

const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--pj-display" });
const ui = Familjen_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--pj-ui" });
const playfair = Playfair_Display({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], variable: "--pj-playfair" });
const fredoka = Fredoka({ subsets: ["latin", "latin-ext"], variable: "--pj-fredoka" });
const manrope = Manrope({ subsets: ["latin", "latin-ext"], variable: "--pj-manrope" });
const newsreader = Newsreader({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], variable: "--pj-newsreader" });
const caveat = Caveat({ subsets: ["latin", "latin-ext"], variable: "--pj-caveat" });

const all = { display, ui, playfair, fredoka, manrope, newsreader, caveat };

export const pasajFonts: Fonts = Object.fromEntries(Object.entries(all).map(([k, f]) => [k, f.style.fontFamily])) as Fonts;
export const pasajFontVars = Object.values(all)
  .map((f) => f.variable)
  .join(" ");
