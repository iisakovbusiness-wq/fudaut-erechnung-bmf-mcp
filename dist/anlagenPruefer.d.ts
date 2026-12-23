/**
 * Deterministischer, 100 % clientseitiger Anlagen-Einbettungs-Prüfer für Bau, Handwerk und Industrie
 * (EN 16931 BG-24, BMF-Schreiben vom 15.10.2026, § 14 UStG, § 27 Abs. 38 UStG).
 *
 * Prüft ohne Server-Upload direkt im Browser:
 * 1. Eingebettete Binäranlagen in XRechnung / ZUGFeRD-XML (CII: ram:AdditionalReferencedDocument /
 *    ram:AdditionalDocumentReference + ram:AttachmentBinaryObject; UBL: cac:AdditionalDocumentReference +
 *    cbc:EmbeddedDocumentBinaryObject) inklusive Dateiname, MIME-Typ und exakter Byte-Größe.
 * 2. Zusätzliche eingebettete Belegdateien im PDF/A-3-Container (/Filespec neben factur-x.xml).
 * 3. Lückenfälle: BG-24-Verweis ohne eingebettete Datei (nur externer Link oder leeres Binärobjekt),
 *    fehlende Anlage bei Aufmaß-, Stundennachweis-, LV- oder Schlussrechnungskontext sowie reine
 *    PDF-Rechnungen ohne strukturierten XML-Datensatz.
 */
import { type ValidationSeverity } from "./bmf2026.js";
import { type AttachmentEntry, type NormalizedInvoice } from "./invoiceModel.js";
import { type ExtractedPdfAttachment } from "./pdfContainer.js";
export type AnlagenStatus = "eingebettet" | "einbettung_ungueltig" | "nur_verweis_ohne_einbettung" | "keine_anlage_bau_kontext" | "keine_anlage" | "reines_pdf_ohne_xml";
export interface GepruefteAnlage {
    dateiname: string;
    mimeType: string;
    mimeKonformEn16931: boolean;
    groesseBytes: number | null;
    groesseDe: string;
    groesseEn: string;
    istEingebettet: boolean;
    einbettungUngueltig: boolean;
    quellePfad: string;
    kennung: string | null;
    beschreibung: string | null;
    externerVerweis: string | null;
    zeile: number;
}
export interface AnlagenFinding {
    stufe: ValidationSeverity;
    code: string;
    feld: string;
    zeile: number;
    meldung: string;
}
export interface AnlagenEinbettungBericht {
    anwendbar: boolean;
    status: AnlagenStatus;
    istBauHandwerkIndustrieKontext: boolean;
    eingebetteteAnzahl: number;
    nurVerweisAnzahl: number;
    anzahlUngueltig: number;
    gesamtBytesEingebettet: number;
    anlagen: GepruefteAnlage[];
    befunde: AnlagenFinding[];
}
export declare function formatiereGroesseDe(bytes: number | null): string;
export declare function formatiereGroesseEn(bytes: number | null): string;
/** Die bloße ID eines Dokuments ist noch kein eingebetteter Anhang.
 * Bei Hybridrechnungen müssen PDF-Datei und XML-Verweis zusammenpassen.
 * Eine externe URL ist auch bei gleichem Dateinamen kein lokaler Verweis. */
export declare function zugeordnetePdfDatei(a: AttachmentEntry, anhaenge: ExtractedPdfAttachment[]): ExtractedPdfAttachment | undefined;
export declare function checkAnlagenEinbettung(input: {
    dokumentArt: "ERECHNUNG_XML" | "ZUGFERD_PDF" | "GAEB_LV" | "XMP_METADATEN" | "UNBEKANNT";
    invoice: NormalizedInvoice | null;
    pdfAnhaenge?: ExtractedPdfAttachment[] | null;
    hatEingebettetesRechnungsXmlImPdf?: boolean;
}): AnlagenEinbettungBericht;
