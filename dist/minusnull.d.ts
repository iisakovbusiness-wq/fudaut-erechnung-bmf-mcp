/**
 * Die Null mit Minuszeichen, etwa „-0.00“. Sie entsteht, wenn ein Programm bei einem Betrag von null das Vorzeichen dreht.
 *
 * Wandelt eine amtliche Regel den Wert nicht ausdrücklich in eine Dezimalzahl um, rechnet das Prüfprogramm mit Gleitkommazahlen.
 * Dort ist -0 kleiner als 0 und ungleich 0: Die Rechnung fällt durch, obwohl jede Summe stimmt. Zwei Arten von Regeln:
 *   Vergleich mit 0 (= 0, >= 0)   „-0“ ohne Punkt gilt noch als 0, „-0.0“ und „-0.00“ nicht
 *   Vergleich mit einer Summe     Das Vorzeichen der Null muss auf beiden Seiten gleich sein, auch „-0“ fällt auf
 */
import type { Melder } from "./aufbau.js";
import type { Listenfassung } from "./codelisten.js";
import type { XmlNode } from "./xml.js";
export declare const minusNull: (wert: string | null | undefined) => boolean;
export declare function pruefeMinusNull(root: XmlNode, fassung: Listenfassung, melde: Melder): void;
