/**
 * Kanonisches EN-16931-Rechnungsmodell für UBL 2.1 (Invoice & CreditNote) und UN/CEFACT CII (CrossIndustryInvoice).
 * Extrahiert alle Geschäftsbegriffe (BT/BG) samt Zeilennummern und Festkomma-Werten.
 */
import { type XmlNode } from "./xml.js";
export type InvoiceSyntax = "UBL_INVOICE" | "UBL_CREDIT_NOTE" | "CII";
export interface AllowanceChargeEntry {
    istZuschlag: boolean;
    /** Fracht und Verpackung aus SpecifiedLogisticsServiceCharge, nur in ZUGFeRD EXTENDED. */
    fracht?: true;
    betragCent: number;
    betragScaled: bigint;
    betragRaw: string;
    basisBetragCent: number | null;
    prozentScaled: bigint | null;
    grund: string | null;
    steuerKategorie: string | null;
    steuersatzScaled: bigint | null;
    zeile: number;
}
export interface InvoiceLineEntry {
    id: string;
    zeile: number;
    name: string | null;
    beschreibung: string | null;
    mengeScaled: bigint | null;
    mengeRaw: string | null;
    einheit: string | null;
    einzelpreisNettoScaled: bigint | null;
    einzelpreisRaw: string | null;
    basismengeScaled: bigint;
    zeilenNettoCent: number | null;
    zeilenNettoScaled: bigint | null;
    zeilenNettoRaw: string | null;
    zeilenNettoZeile: number;
    nachlaesse: AllowanceChargeEntry[];
    zuschlaege: AllowanceChargeEntry[];
    steuerKategorie: string | null;
    steuersatzScaled: bigint | null;
}
export interface TaxSubtotalEntry {
    kategorie: string | null;
    satzScaled: bigint | null;
    satzRaw: string | null;
    basisCent: number | null;
    basisScaled: bigint | null;
    steuerCent: number | null;
    steuerScaled: bigint | null;
    befreiungsgrund: string | null;
    zeile: number;
}
export interface NoteEntry {
    subjectCode: string | null;
    text: string;
    zeile: number;
}
export interface PrecedingInvoiceEntry {
    nummer: string;
    datum: string | null;
    zeile: number;
}
export interface AttachmentEntry {
    id: string | null;
    typcode: string | null;
    beschreibung: string | null;
    dateiname: string | null;
    mimeCode: string | null;
    hatEingebettetesObjekt: boolean;
    decodierteBytes?: number | null;
    base64Gueltig?: boolean | null;
    xmlPfad?: string;
    uri: string | null;
    zeile: number;
}
export interface MonetaryTotals {
    fremd?: {
        summe: number;
        fehler: {
            zeile: number;
            regel: string;
        }[];
    } | null;
    positionenNettoSummeCent: number | null;
    positionenNettoZeile: number;
    nachlaesseSummeCent: number | null;
    nachlaesseZeile: number;
    zuschlaegeSummeCent: number | null;
    zuschlaegeZeile: number;
    steuerbasisSummeCent: number | null;
    steuerbasisZeile: number;
    steuerSummeCent: number | null;
    steuerSummeZeile: number;
    bruttoSummeCent: number | null;
    bruttoZeile: number;
    vorausbezahltCent: number | null;
    vorausbezahltZeile: number;
    rundungsbetragCent: number | null;
    rundungZeile: number;
    zahlbetragCent: number | null;
    zahlbetragZeile: number;
    ungueltigeZahlenfelder: Array<{
        feld: string;
        wert: string;
        zeile: number;
    }>;
}
/**
 * Um wie viele Cent eine Summe von der Rechnung abweichen darf. Nur das Profil ZUGFeRD EXTENDED lässt etwas zu, einen Cent je Posten
 * (BR-FXEXT-CO-10 bis CO-13 und CO-15). In EN 16931 und XRechnung ist alles 0.
 */
export interface Spielraum {
    positionen: number;
    nachlaesse: number;
    zuschlaege: number;
    gesamt: number;
}
export interface NormalizedInvoice {
    syntax: InvoiceSyntax;
    wurzelZeile: number;
    profilId: string | null;
    geschaeftsprozessId: string | null;
    rechnungsnummer: string | null;
    ausstellungsdatum: string | null;
    typcode: string | null;
    typcodeZeile: number;
    waehrung: string | null;
    kaeuferreferenz: string | null;
    lieferdatum: string | null;
    abrechnungszeitraumVon: string | null;
    abrechnungszeitraumBis: string | null;
    kopf: {
        /** Ob es die Gruppe mit den Rechnungssummen (BG-22) überhaupt gibt. */
        summen: boolean;
        /** Nur CII: Das Rechnungsdatum trägt format="102", ist aber anders geschrieben. */
        datumFalschGeschrieben: boolean;
        verkaeuferSchemaFehlt: boolean;
        kaeuferSchemaFehlt: boolean;
        verkaeuferAdresse: boolean;
        kaeuferAdresse: boolean;
        zahlung: boolean;
        /** Fehlende Angaben zum Ansprechpartner: alles, weil die Gruppe BG-6 fehlt, oder einzelne Felder (BT-41 bis BT-43) */
        kontaktFehlt: readonly ("gruppe" | "name" | "telefon" | "email")[];
        ungueltigeUblBelege: number[];
    };
    verkaeuferName: string | null;
    verkaeuferUstId: string | null;
    verkaeuferSteuernummer: string | null;
    verkaeuferLand: string | null;
    steuervertreterUstId: string | null;
    /** Ein Feld für die Nummer steht da, ist aber leer: Das zählt für die amtliche Regel, nicht für § 14 UStG. */
    verkaeuferSteuernummerLeer: boolean;
    kaeuferName: string | null;
    kaeuferUstId: string | null;
    notizen: NoteEntry[];
    vorherigeRechnungen: PrecedingInvoiceEntry[];
    anhaenge: AttachmentEntry[];
    dokumentNachlaesse: AllowanceChargeEntry[];
    dokumentZuschlaege: AllowanceChargeEntry[];
    steuerAufschluesselung: TaxSubtotalEntry[];
    positionen: InvoiceLineEntry[];
    summen: MonetaryTotals;
    spielraum: Spielraum;
}
/** BR-CO-16 im Kern, BR-DEX-09 bei der XRechnung-Extension. Keine
 * Teilrechnung aus beschädigten oder nicht lesbaren Fremdforderungen. */
export declare function erwarteterZahlbetrag(s: MonetaryTotals): number | null;
/** ZUGFeRD EXTENDED kennt Angaben über die EN 16931 hinaus, zum Beispiel Versandkosten als eigene Gruppe. „extended-ctc-fr“ ist die französische Fassung: derselbe Aufbau, eigene Zusatzregeln. */
export declare function istExtended(profil: string | null): boolean;
/** ZUGFeRD BASIC kennt weniger Felder als die EN 16931 und hat ein eigenes Schema. */
export declare function istBasic(profil: string | null): boolean;
/**
 * Der Steuerbetrag, den eine Zeile der Aufschlüsselung haben müsste, und um wie viele Cent sie davon abweichen darf, bevor ein Befund erscheint:
 * einer, in EXTENDED beim Regelsteuersatz eine kleinste Geldeinheit je Posten derselben Kategorie und desselben Satzes (BR-FXEXT-S-09b).
 */
export declare function steuerErwartet(inv: NormalizedInvoice, zeile: TaxSubtotalEntry, basisCent: number, satzScaled: bigint): {
    cent: number;
    spielraum: number;
};
/** Gruppen- und Infozeilen in ZUGFeRD EXTENDED gliedern die Rechnung, ihr Betrag zählt nicht mit. Das gilt auch für unbekannte und leere Zeilenarten; ein kleingeschriebenes „detail“ ist nur ein Schreibfehler. */
export declare function istGliederungszeile(position: XmlNode): boolean;
/** Erkennt UBL 2.1 (Invoice / CreditNote) oder UN/CEFACT CII anhand des Wurzelelements und extrahiert das Modell. */
export declare function extractInvoiceModel(root: XmlNode): NormalizedInvoice;
