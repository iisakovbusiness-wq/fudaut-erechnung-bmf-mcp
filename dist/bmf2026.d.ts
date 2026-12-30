/**
 * Browser-Prüfer 1: checkBmf2026Erechnung
 * Prüft XRechnung 3.0 und ZUGFeRD 2.6 (UBL 2.1 & UN/CEFACT CII, optional direkt aus PDF/A-3) auf:
 * - EN 16931 Kern-Arithmetik (BT-106, BT-109, BT-110, BT-112, BT-115, BR-CO-10..16, BR-S-08/09)
 * - BMF-Schreiben vom 15.10.2026: Baugewerbe-Abschlags- & Schlussrechnungen (BT-113 Vorauszahlung,
 *   Details in BT-22 oder ausdrücklich referenzierter eingebetteter Anhang), Leistungsbeschreibung (BT-153/BT-154
 *   bzw. referenzierter LV-Anhang in BG-24) sowie Leistungsdatum/-zeitraum (BT-72 / BG-14)
 * - Storno- und Gutschrifts-Typcodes (381 / 384 / 389) samt Bezugsrechnung (BT-25) und Vorzeichenlogik.
 */
import { type NormalizedInvoice } from "./invoiceModel.js";
import { type ExtractedPdfAttachment } from "./pdfContainer.js";
export type ValidationSeverity = "fehler" | "warnung" | "hinweis";
export interface BmfFinding {
    stufe: ValidationSeverity;
    code: string;
    feld: string;
    zeile: number;
    meldung: string;
}
export interface BmfCheckResult {
    ok: boolean;
    quelleTyp: "XML" | "PDF_HYBRID";
    syntax: string | null;
    profilId: string | null;
    rechnungsnummer: string | null;
    ausstellungsdatum: string | null;
    typcode: string | null;
    istBauOderAbschlagKontext: boolean;
    istSchlussrechnung: boolean;
    istKorrekturOderGutschrift: boolean;
    waehrung: string;
    summen: {
        bt106PositionenNettoCent: number | null;
        bt107NachlaesseCent: number;
        bt108ZuschlaegeCent: number;
        bt109SteuerbasisCent: number | null;
        bt110SteuerCent: number | null;
        bt112BruttoCent: number | null;
        bt113VorausbezahltCent: number;
        bt115ZahlbetragCent: number | null;
        zahlbetragDeutsch: string | null;
        zahlbetragIso: string | null;
    };
    positionenAnzahl: number;
    anhaengeAnzahl: number;
    fehlerAnzahl: number;
    warnungAnzahl: number;
    befunde: BmfFinding[];
}
export declare function validateInvoiceAgainstBmf2026(inv: NormalizedInvoice, quelleTyp?: "XML" | "PDF_HYBRID", pdfAnhaenge?: ExtractedPdfAttachment[]): BmfCheckResult;
/** Fehler zuerst, dann Warnungen, dann Hinweise. Innerhalb einer Stufe bleibt die Reihenfolge der Prüfung. */
export declare function nachSchwere<T extends {
    stufe: ValidationSeverity;
}>(befunde: readonly T[]): T[];
/** Die amtlichen Listen sind groß und kommen deshalb nach. Die Prüfseite holt sie vorab, damit sie auch ohne Netz prüfen kann. */
export declare const ladePflichtangaben: () => Promise<typeof import("./pflichtangaben.js")>;
/**
 * Der eine Prüfweg für jede Rechnung, ob als XML oder aus einem PDF: Rechenregeln und BMF-Vorgaben am gelesenen Modell,
 * danach Aufbau und Pflichtangaben am XML-Baum. `modell` ist null, wenn die Datei keine lesbare Rechnung ist.
 * Wer die Bytes übergibt statt eines Textes, bekommt auch falsch kodierte Zeichen gemeldet.
 */
export declare function pruefeRechnungsXml(xml: string | Uint8Array, quelleTyp?: "XML" | "PDF_HYBRID", pdfAnhaenge?: ExtractedPdfAttachment[]): Promise<{
    ergebnis: BmfCheckResult;
    modell: NormalizedInvoice | null;
}>;
/** Browser-Einstiegspunkt für XML (Text oder Bytes) oder hybriden PDF/A-3-Puffer. */
export declare function checkBmf2026Erechnung(input: {
    xml?: string | Uint8Array;
    pdfBytes?: Uint8Array | ArrayBuffer;
}): Promise<BmfCheckResult>;
