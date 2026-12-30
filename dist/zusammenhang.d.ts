/**
 * Zusammenhänge zwischen Angaben, die sich nicht als „Element fehlt“ schreiben lassen: Kennung, Währungen, Zeiträume,
 * Preise, Nachkommastellen, Einmal-Angaben, Zahlung, Skonto und Anlagen.
 */
import { type Melder } from "./aufbau.js";
import { type XmlNode } from "./xml.js";
/** Französische Fassung von EXTENDED: derselbe Aufbau, aber eigene Zusatzregeln, auch für Steuernummern und Sprache. */
export declare const FRANKREICH: RegExp;
/** @param streng false bei ZUGFeRD EXTENDED: Dort dürfen sich Angaben wiederholen, die in der Norm nur einmal stehen. */
export declare function pruefeZusammenhang(root: XmlNode, ubl: boolean, xr: boolean, streng: boolean, profil: string, melde: Melder): void;
export declare function ibanGueltig(wert: string): boolean;
