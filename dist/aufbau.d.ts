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
export type Melder = (code: string, feld: string, knoten: XmlNode, meldung: string, stufe?: Stufe) => void;
export declare function gueltigerTag(wert: string): boolean;
/** Tag aus einem CII-Datum im Format 102 (JJJJMMTT) oder einem UBL-Datum, sonst null. */
export declare function tagAus(knoten: XmlNode | undefined): string | null;
/**
 * @param streng false bei ZUGFeRD EXTENDED: Das Profil erlaubt Elemente über den Standard hinaus, dort zählen nur Pflichtelemente.
 * @param leereVerboten true bei XRechnung (PEPPOL-EN16931-R008), sonst nur eine Warnung.
 */
export declare function pruefeAufbau(root: XmlNode, streng: boolean, leereVerboten: boolean): Fundstelle[];
