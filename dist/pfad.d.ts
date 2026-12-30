/**
 * Kleine Pfadsprache für die Regeltabelle in pflichtangaben.ts, bewusst nah an XPath:
 *   A/B/C          Kinder nach Namen, der Namensraum spielt keine Rolle
 *   //A/B          A in beliebiger Tiefe
 *   A/@x           Attribut
 *   .[B=X]         der Ausgangspunkt selbst, wenn die Bedingung gilt
 *   A[B/C=X,Y]     nur A, bei denen B/C einen der Werte hat; != verneint, ohne Wert zählt das Vorhandensein, ! davor das Fehlen.
 *                  Bei Elementen zählen Leerraum am Rand und Groß- oder Kleinschreibung nicht, ein Attribut muss Zeichen für Zeichen stimmen
 *   A[B==X]        wie A[B=X], aber Zeichen für Zeichen, auch bei Elementen
 *   A[B?]          wie A[B], ein leeres B zählt mit
 *   A | B          beide Wege
 */
import { type XmlNode } from "./xml.js";
/** wert ist ohne Leerraum am Rand, roh genau so, wie es in der Datei steht. */
export interface Treffer {
    knoten: XmlNode;
    wert: string;
    roh: string;
    attribut?: true;
}
/** Ein Treffer zählt als belegt, wenn er Text oder Unterelemente trägt. Ein leeres Element ist keine Angabe. */
export declare function belegt(t: Treffer): boolean;
/** Alle Treffer des Pfads ab `start`; der leere Pfad liefert `start` selbst. */
export declare function suche(start: XmlNode, pfad: string): Treffer[];
export declare function hat(start: XmlNode, pfad: string): boolean;
export declare function erster(start: XmlNode, pfad: string): string | null;
