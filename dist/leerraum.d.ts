/**
 * Leerraum um Codes, Kennungen und Kalenderdaten. In XML ist er erlaubt, das amtliche Prüfprogramm vergleicht aber
 * Zeichen für Zeichen: „ 130“ ist dort nicht 130. Wo es deshalb immer ablehnt, ist der Befund ein Fehler, sonst eine Warnung.
 */
import type { Melder } from "./aufbau.js";
import { type XmlNode } from "./xml.js";
/**
 * @param zugferd Profil BASIC oder EXTENDED: Dort prüft pflichtangaben.ts den Leerraum schon an jeder Codestelle.
 * @param abgelehnt ob das zuständige Programm die Rechnung deshalb ablehnt; bei der französischen Fassung von EXTENDED ist das nicht gemessen
 * @param szenario ob es die Kennung aus BT-24 kennt, sobald der Leerraum weg ist
 */
export declare function pruefeLeerraum(root: XmlNode, ubl: boolean, xr: boolean, zugferd: boolean, abgelehnt: boolean, szenario: boolean, melde: Melder): void;
