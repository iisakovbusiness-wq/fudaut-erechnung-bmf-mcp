/**
 * Steht der Wert in der Codeliste?
 * @param liste Name aus CODES oder, mit = davor, die erlaubten Werte selbst.
 * @param profil Kennung aus BT-24: Die XRechnung-Erweiterung und die Fassung für saubere Fahrzeuge (CVD) kennen zusätzliche Werte.
 */
export declare function inListe(liste: string, wert: string, profil?: string | null): boolean;
