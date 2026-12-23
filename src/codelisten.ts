/** Nachschlagen in den amtlichen Codelisten (amtliche-daten.ts). */
import { CODES } from "./amtliche-daten.js";

const mengen = new Map<string, ReadonlySet<string>>();

/**
 * Steht der Wert in der Codeliste?
 * @param liste Name aus CODES oder, mit = davor, die erlaubten Werte selbst.
 * @param profil Kennung aus BT-24: Die XRechnung-Erweiterung und die Fassung für saubere Fahrzeuge (CVD) kennen zusätzliche Werte.
 */
export function inListe(liste: string, wert: string, profil: string | null = null): boolean {
  let menge = mengen.get(liste);
  if (!menge) {
    const werte = liste.startsWith("=") ? liste.slice(1) : CODES[liste];
    if (werte === undefined) throw new Error("Unbekannte Codeliste: " + liste);
    mengen.set(liste, (menge = new Set(werte.split(" "))));
  }
  // Bei Befreiungscodes zählt Groß- und Kleinschreibung amtlich nicht (BR-CL-22)
  return menge.has(liste === "befreiung" ? wert.toUpperCase() : wert) || nurImProfil(liste, wert, profil ?? "");
}

function nurImProfil(liste: string, wert: string, profil: string): boolean {
  if (liste === "klassifikation") return wert === "CVD" && /:cvd_/i.test(profil);
  if (!/extension:xrechnung/i.test(profil)) return false;
  return liste === "mime" ? wert === "application/xml" : (liste === "kennung" || liste === "adresse") && /^XR0[1-3]$/.test(wert);
}
