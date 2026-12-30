/**
 * Pflichtangaben und Regeln einer E-Rechnung nach EN 16931 und XRechnung 3.0, für UBL und CII gleich geprüft.
 *
 *   amtliche-daten.ts    Schemata und Codelisten, aus der KoSIT-Prüfkonfiguration erzeugt
 *   aufbau.ts            Aufbau gegen das Schema: fehlende, unbekannte, vertauschte und leere Elemente, Formate, Attribute
 *   pflicht-regeln.ts    Tabelle: was vorhanden sein muss oder fehlen muss, welche Codes gelten, was nur einmal stehen darf
 *   steuerpruefung.ts    Steuerkategorien, Steuersätze, Aufschlüsselung, Befreiungsgründe
 *   minusnull.ts         Beträge und Steuersätze von null mit Minuszeichen (-0.00)
 *   zusammenhang.ts      Kennung, Währungen, Zeiträume, Preise, Nachkommastellen, Zahlung, Skonto, Anlagen
 *   leerraum.ts          Leerraum um Codes und Kennungen, den das amtliche Programm mitvergleicht
 *
 * Maßstab ist der amtliche Prüfer der KoSIT. Dessen Zusatzregeln für saubere Fahrzeuge (CVD) sind nicht enthalten.
 */
import { type Stufe } from "./aufbau.js";
import type { XmlNode } from "./xml.js";
export interface Pflichtbefund {
    stufe: Stufe;
    code: string;
    feld: string;
    zeile: number;
    meldung: string;
}
/**
 * Prüft Aufbau, Pflichtangaben, Codelisten und Steueraufschlüsselung.
 * @param profil Kennung aus BT-24; XRechnung schaltet die deutschen Zusatzregeln ein, die ZUGFeRD-Profile MINIMUM und BASIC WL haben keine Positionen und gelten hier nicht als Rechnung nach EN 16931.
 * @param gemeldet Codes samt Stufe, die der Aufrufer schon gemeldet hat; dieselbe Lücke erscheint nur einmal.
 */
export declare function pruefePflichtangaben(root: XmlNode, profil: string | null, gemeldet?: ReadonlyMap<string, string>): Pflichtbefund[];
