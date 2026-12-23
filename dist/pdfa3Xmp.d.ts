/**
 * Browser-Prüfer 2: checkZugferdPdfa3Xmp
 * Prüft ZUGFeRD- und Factur-X-PDFs oder ihre XMP-Metadaten:
 * - PDF/A-3 Identifikation (pdfaid:part = 3, pdfaid:conformance = A/B/U)
 * - PDF/A-3 Extension Schema Deklaration (pdfaExtension:schemas für Factur-X / ZUGFeRD Namensraum
 *   inkl. aller 4 Pflichtfelder DocumentFileName, DocumentType, Version, ConformanceLevel)
 * - Gesetzte und zum Namensraum passende Versionsangabe fx:Version / zf:Version (bei JTL-Wawi unter Ticket WAWI-86919 geführt)
 * - Vorhandenes eingebettetes Rechnungs-XML (factur-x.xml / zugferd-invoice.xml / xrechnung.xml)
 * - Abgleich zwischen XMP-Angaben, eingebettetem XML und optionalen Referenzsummen.
 */
import { type ValidationSeverity } from "./bmf2026.js";
export interface XmpFinding {
    stufe: ValidationSeverity;
    code: string;
    feld: string;
    zeile: number;
    meldung: string;
}
export interface Pdfa3XmpCheckResult {
    ok: boolean;
    wawi86919Betroffen: boolean;
    eingabeTyp: "PDF" | "XMP_XML";
    pdfa: {
        part: string | null;
        conformance: string | null;
        hatGtsPdfa1: boolean | null;
        hatAfArray: boolean | null;
    };
    zugferdXmp: {
        erkanntesSchemaUri: string | null;
        documentType: string | null;
        documentFileName: string | null;
        version: string | null;
        conformanceLevel: string | null;
        extensionSchemaDeklariert: boolean;
        deklarierteProperties: string[];
    };
    eingebettetesXml: {
        vorhanden: boolean;
        dateinamenImPdf: string[];
        rechnungsnummer: string | null;
        typcode: string | null;
        waehrung: string | null;
        nettoCent: number | null;
        bruttoCent: number | null;
        zahlbetragCent: number | null;
        xmlInhalt?: string | null;
    };
    fehlerAnzahl: number;
    warnungAnzahl: number;
    befunde: XmpFinding[];
}
export interface CheckZugferdXmpInput {
    pdfBytes?: Uint8Array | ArrayBuffer;
    xmpXml?: string;
    embeddedXml?: string;
    erwartetNettoCent?: number;
    erwartetBruttoCent?: number;
    erwartetZahlbetragCent?: number;
}
export declare function checkZugferdPdfa3Xmp(input: CheckZugferdXmpInput): Promise<Pdfa3XmpCheckResult>;
