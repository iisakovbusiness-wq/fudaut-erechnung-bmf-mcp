/**
 * PDF-Leser für hybride Rechnungen (ZUGFeRD, Factur-X), ohne Zusatzbibliothek im Browser und in Node.
 * Findet XMP-Metadaten und eingebettete Dateien, auch wenn Dateinamen in UTF-16 stehen, Angaben über Verweise
 * laufen oder Objekte komprimiert im PDF liegen (Object Streams ab PDF 1.5).
 */
export interface ExtractedPdfAttachment {
    dateiname: string;
    afRelationship: string | null;
    mimeType: string | null;
    inhaltUtf8: string;
    /** Die Datei, wie sie im PDF steckt. */
    roh: Uint8Array;
    bytes: number;
}
export interface PdfInspectionResult {
    istPdf: boolean;
    pdfVersion: string | null;
    hatGtsPdfa1: boolean;
    hatAfArray: boolean;
    xmpXml: string | null;
    anhaenge: ExtractedPdfAttachment[];
    /** Eingebettete Dateien, die da sind, deren Inhalt sich aber nicht lesen lässt */
    unlesbareDateien: string[];
    geschuetzt: boolean;
    /** Der Schluss fehlt, zum Beispiel nach einem abgebrochenen Download, oder die eingetragenen Dateien sind nicht da */
    unvollstaendig: boolean;
    warnungen: string[];
}
export declare function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array;
/**
 * Text einer XML-Datei in der Kodierung, die Kennung, erstes Zeichen oder XML-Kopf nennen.
 * @param streng Bricht ab, wenn Bytes nicht zur Kodierung passen, so wie jedes Prüfprogramm. Sonst steht dort ein Ersatzzeichen.
 */
export declare function xmlText(bytes: Uint8Array, streng?: boolean): string;
export declare const RECHNUNGSNAMEN: readonly string[];
/** Das Rechnungs-XML unter den Anlagen: zuerst nach dem Inhalt, dann nach dem Namen. */
export declare function findeRechnungsXml(anhaenge: readonly ExtractedPdfAttachment[]): ExtractedPdfAttachment | undefined;
/** Inspiziert einen PDF-Puffer asynchron auf PDF/A-3-Merkmale, XMP-Metadaten und eingebettete XML-Rechnungen. */
export declare function inspectPdfContainer(input: Uint8Array | ArrayBuffer): Promise<PdfInspectionResult>;
/** Warum ein PDF keine Rechnungsdaten liefert: geschützt, unvollständig, Rechnungsdatei unlesbar oder keine darin. Nur im letzten Fall steht fest, dass es keine E-Rechnung ist. */
export declare function ohneRechnungsXml(pdf: PdfInspectionResult): {
    code: string;
    feld: string;
    meldung: string;
};
