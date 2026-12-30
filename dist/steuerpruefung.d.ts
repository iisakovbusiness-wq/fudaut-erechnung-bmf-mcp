/**
 * Umsatzsteuer nach EN 16931: Kategorien, Steuersätze, Aufschlüsselung, Befreiungsgründe und die Kennungen, die eine
 * Kategorie verlangt (Regelgruppen BR-S, BR-Z, BR-E, BR-AE, BR-IC, BR-G, BR-O, BR-AF, BR-AG und BR-B).
 *
 * Das Profil ZUGFeRD EXTENDED (streng = false) rechnet mit eigenen Regeln BR-FXEXT-…: mehrere Zeilen je Kategorie, etwa eine je
 * Befreiungsgrund, ein Cent Spielraum je Posten, „nicht steuerbar“ (O) neben anderen Kategorien und Befreiungsgründe überall.
 */
import type { Melder } from "./aufbau.js";
import type { XmlNode } from "./xml.js";
export declare const regel: (kategorie: string, nr: string) => string;
/** Bei diesen Kategorien bildet jeder Steuersatz eine eigene Zeile der Aufschlüsselung. */
export declare const mitSatz: (kategorie: string) => boolean;
/**
 * Genau ein Euro daneben: Die amtliche Regel lautet „Grundlage - 1 < Summe < Grundlage + 1“ und rechnet die Grenze mit
 * Gleitkommazahlen. 101,10 - 1 ergibt dort 100,09999…, die Rechnung geht dann durch, 1000 - 1 nicht. In UBL vergleicht sie danach auf alle Stellen genau.
 */
export declare function geradeNochErlaubt(betrag: number, soll: number, ubl: boolean): boolean;
/** @param streng false bei ZUGFeRD EXTENDED: Nur dort zählen Versandkosten aus SpecifiedLogisticsServiceCharge als Zuschlag. */
export declare function pruefeSteuer(root: XmlNode, ubl: boolean, streng: boolean, melde: Melder): void;
