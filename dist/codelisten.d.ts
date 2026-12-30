/** Welche Fassung der Listen gilt: UBL und CII unterscheiden sich in einigen Codes, ZUGFeRD führt für BASIC und EXTENDED eigene. */
export type Listenfassung = "UBL" | "CII" | "BASIC" | "EXTENDED";
/**
 * Steht der Wert in der Codeliste?
 * @param liste Name aus CODES oder, mit = davor, die erlaubten Werte selbst.
 * @param profil Kennung aus BT-24: Die XRechnung-Erweiterung und die Fassung für saubere Fahrzeuge (CVD) kennen zusätzliche Werte.
 */
export declare function inListe(liste: string, wert: string, fassung: Listenfassung, profil?: string | null): boolean;
export declare function neuSeitZugferd26(liste: string, wert: string): boolean;
