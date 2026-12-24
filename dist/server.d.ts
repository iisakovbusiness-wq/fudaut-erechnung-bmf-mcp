#!/usr/bin/env node
/**
 * server.ts: lokaler MCP-Server über stdio für E-Rechnungen, ZUGFeRD-Metadaten, Shopware-Gutschriften und GAEB-Dateien.
 *
 * Sicherheitsgrenzen im Serverprozess:
 *   1. Strikte Ordnergrenze (ERECHNUNG_ORDNER, Standard: Arbeitsverzeichnis). Alle Dateipfade werden samt realpathSync
 *      gegen diesen Wurzelordner geprüft; "..", Pfade außerhalb sowie symbolische Verknüpfungen/Junctions nach außen
 *      werden abgewiesen. Dateien über 20 MB werden nicht gelesen.
 *   2. Rein lesender Betrieb (readOnlyHint: true auf allen vier Werkzeugen, 0 Schreibzugriffe, 0 Netzwerkaufrufe).
 *   3. Datensparsames Protokoll auf stderr (Zeitpunkt, Werkzeug, Quelle, Kurzstatus; niemals Inhalte der Rechnung).
 */
import { McpServer } from "@modelcontextprotocol/server";
import { BmfCheckResult } from "./bmf2026.js";
import { Pdfa3XmpCheckResult } from "./pdfa3Xmp.js";
import { ShopwareStornoCheckResult } from "./shopwareStorno.js";
import { GaebParseResult } from "./gaebParser.js";
export declare const SERVER_NAME = "fudaut-erechnung-bmf-mcp";
export declare const SERVER_VERSION = "2.1.0";
/** Löst einen relativen Pfad sicher innerhalb von basisOrdner auf; weist Ausbrüche und Symlinks/Junctions nach außen ab. */
export declare function sichereDateiImOrdner(basisReal: string, pfadEingabe: string): {
    vollPfad: string;
    relativ: string;
    bytes: Buffer;
};
type Befund = BmfCheckResult["befunde"][number];
/** Schlusszeile mit dem Verzeichnis der Regeln, wenn ein Fehler auf einer amtlichen Regel beruht. */
export declare function verzeichnisHinweis(befunde: Befund[]): string;
export declare function formatiereBmfBericht(r: BmfCheckResult): string;
/** Ergebnis ohne den Rohtext der Rechnung: Den braucht nur, wer die Prüfungen im selben Programm verkettet. */
export declare function xmpErgebnis(r: Pdfa3XmpCheckResult): Record<string, unknown>;
export declare function formatiereXmpBericht(r: Pdfa3XmpCheckResult): string;
export declare function formatiereStornoBericht(r: ShopwareStornoCheckResult): string;
export declare function formatiereGaebBericht(r: GaebParseResult): string;
export declare function createErechnungMcpServer(customRootDir?: string): McpServer;
export declare function startStdioServer(customRootDir?: string): void;
export {};
