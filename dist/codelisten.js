/** Nachschlagen in den amtlichen Codelisten (amtliche-daten.ts). */
import { CODES, CODES_ABWEICHEND } from "./amtliche-daten.js";
const mengen = new Map();
function gueltig(liste, fassung) {
    const name = `${fassung}.${liste}`, bekannt = mengen.get(name);
    if (bekannt)
        return bekannt;
    const werte = liste.startsWith("=") ? liste.slice(1) : CODES[liste];
    if (werte === undefined)
        throw new Error("Unbekannte Codeliste: " + liste);
    const menge = new Set(werte.split(" "));
    for (const anders of CODES_ABWEICHEND[name]?.split(" ") ?? [])
        if (anders.startsWith("-"))
            menge.delete(anders.slice(1));
        else
            menge.add(anders.slice(1));
    mengen.set(name, menge);
    return menge;
}
/**
 * Steht der Wert in der Codeliste?
 * @param liste Name aus CODES oder, mit = davor, die erlaubten Werte selbst.
 * @param profil Kennung aus BT-24: Die XRechnung-Erweiterung und die Fassung für saubere Fahrzeuge (CVD) kennen zusätzliche Werte.
 */
export function inListe(liste, wert, fassung, profil = null) {
    // Bei Befreiungscodes sieht die KoSIT über Groß- und Kleinschreibung hinweg (BR-CL-22), ZUGFeRD nicht.
    const gross = liste === "befreiung" && (fassung === "UBL" || fassung === "CII");
    return gueltig(liste, fassung).has(gross ? wert.toUpperCase() : wert) || nurImProfil(liste, wert, profil ?? "");
}
/** Codes aus den Listen der EU-Kommission vom 15.11.2026. ZUGFeRD 2.6 (gültig ab 04.01.2027) übernimmt sie, die Prüfkonfiguration vom 31.08.2026 kennt sie noch nicht. Gebraucht nur für die Warnung im Profil EN 16931. */
const NEU_SEIT_15_11_2026 = {
    kennung: "0249 0250 0251", adresse: "9960",
    befreiung: "VATEX-ES-IGIC11 VATEX-ES-IGIC12 VATEX-ES-IGIC13 VATEX-ES-IGIC1TR VATEX-ES-IGIC25 VATEX-ES-IGIC47 VATEX-ES-IGIC90 VATEX-ES-IPSI7 VATEX-ES-IPSI8 VATEX-ES-IVA140BIS VATEX-ES-IVA20 VATEX-ES-IVA21 VATEX-ES-IVA22 VATEX-ES-IVA23/24 VATEX-ES-IVA25 VATEX-ES-N1 VATEX-ES-N2 VATEX-ES-OTROS",
};
export function neuSeitZugferd26(liste, wert) {
    return (NEU_SEIT_15_11_2026[liste] ?? "").split(" ").includes(liste === "befreiung" ? wert.toUpperCase() : wert);
}
function nurImProfil(liste, wert, profil) {
    if (liste === "klassifikation")
        return wert === "CVD" && /:cvd_/i.test(profil);
    if (!/extension:xrechnung/i.test(profil))
        return false;
    return liste === "mime" ? wert === "application/xml" : (liste === "kennung" || liste === "adresse") && /^XR0[1-3]$/.test(wert);
}
