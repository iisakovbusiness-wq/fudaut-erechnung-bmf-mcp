import { type XmlNode } from "./xml.js";
/** Ein Befund am XML-Baum. `fehlt` nennt das vermisste Kind, damit dieselbe Lücke nicht zweimal gemeldet wird. */
export interface Fundstelle {
    stufe: Stufe;
    code: string;
    feld: string;
    knoten: XmlNode;
    fehlt?: string;
    meldung: string;
}
/** Nimmt einen Befund der Regelprüfung auf. */
export type Stufe = "fehler" | "warnung" | "hinweis";
/** Nach welchem Schema geprüft wird: EN 16931 samt XRechnung oder die Profile BASIC und EXTENDED mit ihrem eigenen. Die französische Fassung von EXTENDED teilt das Schema, nicht die Regeln je Ort. */
export type Bauplan = "norm" | "basic" | "extended" | "extended-fr";
export type Melder = (code: string, feld: string, knoten: XmlNode, meldung: string, stufe?: Stufe) => void;
export declare function gueltigerTag(wert: string): boolean;
/**
 * Jahre mit mehr als vier Stellen oder mit Minus lässt das Schema von UBL zu. In einer Rechnung ist das ein Tippfehler, abgelehnt wird sie deshalb nicht.
 * Ob es den Tag gibt, hängt nur vom Rest des Jahres bei der Teilung durch 400 ab.
 */
export declare function fernesJahr(wert: string): boolean;
/** Tag aus einem CII-Datum im Format 102 (JJJJMMTT) oder einem UBL-Datum, sonst null. */
export declare function tagAus(knoten: XmlNode | undefined): string | null;
/**
 * @param leereVerboten true bei XRechnung (PEPPOL-EN16931-R008), sonst nur eine Warnung.
 */
export declare function pruefeAufbau(root: XmlNode, plan: Bauplan, leereVerboten: boolean): Fundstelle[];
