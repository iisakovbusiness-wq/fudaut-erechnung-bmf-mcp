/**
 * Umsatzsteuer nach EN 16931: Kategorien, Steuersätze, Aufschlüsselung, Befreiungsgründe und die Kennungen, die eine
 * Kategorie verlangt (Regelgruppen BR-S, BR-Z, BR-E, BR-AE, BR-IC, BR-G, BR-O, BR-AF, BR-AG und BR-B).
 */
import type { Melder } from "./aufbau.js";
import type { XmlNode } from "./xml.js";
/** @param streng false bei ZUGFeRD EXTENDED: Nur dort zählen Versandkosten aus SpecifiedLogisticsServiceCharge als Zuschlag. */
export declare function pruefeSteuer(root: XmlNode, ubl: boolean, streng: boolean, melde: Melder): void;
