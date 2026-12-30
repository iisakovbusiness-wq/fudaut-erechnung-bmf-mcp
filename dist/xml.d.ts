/**
 * Deterministischer, XXE-sicherer XML-Baum-Parser für Browser und Node ohne externe Abhängigkeiten.
 * Bewahrt Zeilennummern, Namensräume (xmlns) und Reihenfolge für UBL 2.1, UN/CEFACT CII, Adobe XMP und GAEB DA XML.
 */
export interface XmlAttribute {
    name: string;
    prefix: string;
    localName: string;
    ns: string;
    value: string;
}
export interface XmlNode {
    name: string;
    prefix: string;
    localName: string;
    ns: string;
    attrs: Record<string, string>;
    attrList: XmlAttribute[];
    children: XmlNode[];
    text: string;
    /** Der ungekürzte Text, nur wenn Leerraum am Rand stand: Das amtliche Programm zählt ihn bei Nachkommastellen und Skonto mit. Auch ein Feld, in dem nur Leerraum steht, trägt ihn. */
    roh?: string;
    line: number;
}
export declare class XmlParseError extends Error {
    readonly line: number;
    readonly code: string;
    constructor(code: string, message: string, line: number);
}
export declare const MAX_XML_BYTES: number;
/** Ohne Leerraum am Rand, so wie XML ihn kennt: Leerzeichen, Tabulator, Zeilenumbruch. trim() nähme auch das geschützte Leerzeichen weg, das zum Wert gehört. */
export declare function ohneRand(text: string): string;
/** Löst Zeichenverweise auf. Ein „&“, das keiner ist, macht die Datei ungültig; stehen lassen hieße, sie für lesbar zu erklären. */
export declare function decodeXmlEntities(input: string, line?: number): string;
/**
 * Parst ein XML-Dokument in den Wurzelknoten und hält sich dabei an XML 1.0 mit Namensräumen: Was ein Prüfprogramm nicht
 * lesen kann, wird auch hier abgelehnt. DOCTYPE und eigene Entitäten bleiben gesperrt (XXE, Billion Laughs).
 */
export declare function parseXmlDocument(rawInput: string): XmlNode;
/** Erstes direktes Kind mit passendem localName. */
export declare function childByLocal(node: XmlNode | null | undefined, localName: string): XmlNode | undefined;
/** Alle direkten Kinder mit passendem localName. */
export declare function childrenByLocal(node: XmlNode | null | undefined, localName: string): XmlNode[];
/** Pfad aus mehreren localNames nacheinander auflösen. */
export declare function pathByLocal(node: XmlNode | null | undefined, ...localNames: string[]): XmlNode | undefined;
/** Textinhalt entlang eines localName-Pfads (oder null). */
export declare function textAtPath(node: XmlNode | null | undefined, ...localNames: string[]): string | null;
/** Alle Nachfahren mit passendem localName in Dokumentreihenfolge. */
export declare function descendantsByLocal(node: XmlNode | null | undefined, localName: string): XmlNode[];
/** Sammelt gesamten sichtbaren Text eines Teilbaums (z. B. für HTML-artige GAEB-Langtexte). */
export declare function collectPlainText(node: XmlNode | null | undefined): string;
/** Attributwert anhand localName (optional gefiltert nach Namespace-URI). */
export declare function attrByLocal(node: XmlNode | null | undefined, localName: string, nsUri?: string): string | null;
