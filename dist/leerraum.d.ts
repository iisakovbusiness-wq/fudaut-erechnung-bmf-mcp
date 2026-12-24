/**
 * Leerraum um Codes, Kennungen und Kalenderdaten. In XML ist er erlaubt, das amtliche Prüfprogramm vergleicht aber
 * Zeichen für Zeichen: „ 130“ ist dort nicht 130. Wo es deshalb immer ablehnt, ist der Befund ein Fehler, sonst eine Warnung.
 */
import type { Melder } from "./aufbau.js";
import { type XmlNode } from "./xml.js";
/** @param szenario ob das amtliche Programm die Kennung aus BT-24 kennt, sobald der Leerraum weg ist */
export declare function pruefeLeerraum(root: XmlNode, ubl: boolean, xr: boolean, streng: boolean, szenario: boolean, melde: Melder): void;
