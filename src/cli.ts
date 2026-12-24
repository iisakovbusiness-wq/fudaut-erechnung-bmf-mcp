#!/usr/bin/env node
/**
 * cli.ts: Kommandozeilen-Werkzeug UND stdio-MCP-Starter für fudaut-erechnung-bmf-mcp.
 * - Ohne Argumente (oder mit "serve" / "mcp"): startet den MCP-Server auf stdio (kompatibel mit npx in Claude/Cursor/Windsurf).
 * - Mit Unterbefehl (check, check-xmp, check-storno, parse-gaeb): prüft eine oder mehrere Dateien lokal und setzt Exit-Code 0/1/2.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkBmf2026Erechnung } from "./bmf2026.js";
import { checkZugferdPdfa3Xmp } from "./pdfa3Xmp.js";
import { checkShopwareStornoMath } from "./shopwareStorno.js";
import { xmlText } from "./pdfContainer.js";
import { parseGaebXml } from "./gaebParser.js";
import {
  SERVER_NAME,
  SERVER_VERSION,
  formatiereBmfBericht,
  formatiereGaebBericht,
  formatiereStornoBericht,
  formatiereXmpBericht,
  startStdioServer,
  verzeichnisHinweis,
  xmpErgebnis,
} from "./server.js";

const HILFE = `${SERVER_NAME} v${SERVER_VERSION}
Prüft E-Rechnungen (XRechnung, ZUGFeRD, EN 16931), ZUGFeRD-Metadaten im PDF und Shopware-Gutschriften, liest GAEB. Alles lokal.

Verwendung:
  fudaut-erechnung-bmf-mcp                          Startet den MCP-Server über stdio (auch: serve)
  fudaut-erechnung-bmf-mcp check <datei> …          E-Rechnung prüfen, XML oder PDF
  fudaut-erechnung-bmf-mcp check-xmp <datei> …      Metadaten und eingebettetes XML eines ZUGFeRD-PDF prüfen
  fudaut-erechnung-bmf-mcp check-storno <datei> …   Gutschrift oder Rechnungskorrektur nachrechnen
  fudaut-erechnung-bmf-mcp parse-gaeb <datei> …     GAEB X83, X84 oder X86 lesen und nachrechnen
  fudaut-erechnung-bmf-mcp --version | --help

Schalter:
  --json                  Ergebnis als JSON; bei mehreren Dateien eine Liste
  --strict                Auch eine Warnung ergibt Exit 1
  --xml <rechnung.xml>    nur check-xmp: Rechnungsdaten aus dieser Datei statt aus dem PDF
  --netto-cent <n>, --brutto-cent <n>, --zahlbetrag-cent <n>
                          nur check-xmp: erwartete Beträge in Cent

Exit-Codes (bei mehreren Dateien der höchste):
  0  kein Fehler gefunden. Das ist keine amtliche Annahme, denn das Programm kennt nicht jede Regel.
  1  Fehler in der Datei, mit --strict auch Warnungen
  2  Aufruf falsch, Datei fehlt oder ist größer als 20 MB
`;

const MAX_BYTES = 20 * 1024 * 1024;

const BEFEHLE = {
  check: "check",
  "check-bmf": "check",
  check_bmf_2026_erechnung: "check",
  "check-xmp": "xmp",
  check_zugferd_pdfa3_xmp: "xmp",
  "check-storno": "storno",
  check_shopware_storno_math: "storno",
  "parse-gaeb": "gaeb",
  parse_gaeb_xml: "gaeb",
} as const;

interface Aufruf {
  json: boolean;
  xml?: string;
  nettoCent?: number;
  bruttoCent?: number;
  zahlbetragCent?: number;
}

interface Ergebnis {
  ok: boolean;
  warnungAnzahl: number;
  daten: unknown;
  text: string;
  /** Einmal am Ende der Ausgabe, auch bei mehreren Dateien. */
  schluss?: string;
}

function lies(datei: string): Buffer {
  const pfad = path.resolve(process.cwd(), datei);
  if (!fs.existsSync(pfad) || !fs.statSync(pfad).isFile()) throw new Error(`Datei "${datei}" nicht gefunden.`);
  if (fs.statSync(pfad).size > MAX_BYTES) throw new Error(`Datei "${datei}" ist größer als 20 MB und wird nicht geprüft.`);
  return fs.readFileSync(pfad);
}

/** Leere Datei, zum Beispiel ein abgebrochener Export: ein Fehler in der Datei, kein falscher Aufruf. */
const LEER: Ergebnis = {
  ok: false,
  warnungAnzahl: 0,
  daten: { ok: false, fehlerAnzahl: 1, warnungAnzahl: 0, befunde: [{ stufe: "fehler", code: "DATEI_LEER", feld: "Datei", zeile: 1, meldung: "Die Datei ist leer." }] },
  text: "Ergebnis: 1 Fehler, 0 Warnungen\n[FEHLER] DATEI_LEER: Die Datei ist leer.",
};

/** Fehlermeldungen von parseArgs auf Deutsch; eigene Meldungen bleiben, wie sie sind. */
function schalterFehler(err: Error & { code?: string }, befehl: string): string {
  const name = /'(--?[^' ]+)/.exec(err.message)?.[1];
  if (err.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") return `Schalter "${name}" gibt es bei "${befehl}" nicht.`;
  if (err.code !== "ERR_PARSE_ARGS_INVALID_OPTION_VALUE") return err.message;
  if (err.message.includes("does not take")) return `Schalter "${name}" nimmt keinen Wert.`;
  return `Schalter "${name}" braucht einen Wert${err.message.includes("ambiguous") ? `, mit Minuszeichen so: ${name}=-500` : ""}.`;
}

/** Ganze Cent aus einem Schalterwert; alles andere ist ein falscher Aufruf. */
function cent(schalter: string, wert: string | undefined): number | undefined {
  if (wert === undefined) return undefined;
  if (!/^-?\d+$/.test(wert)) throw new Error(`--${schalter} braucht einen ganzen Betrag in Cent, nicht "${wert}".`);
  return Number(wert);
}

async function pruefe(art: (typeof BEFEHLE)[keyof typeof BEFEHLE], datei: string, aufruf: Aufruf): Promise<Ergebnis> {
  const bytes = lies(datei);
  if (!bytes.some((b) => b > 0x20)) return LEER;
  const istPdf = bytes.subarray(0, 5).toString("latin1") === "%PDF-" || /\.pdf$/i.test(datei);
  if (art === "check") {
    const r = await checkBmf2026Erechnung(istPdf ? { pdfBytes: bytes } : { xml: bytes });
    return { ...r, daten: r, text: formatiereBmfBericht(r), schluss: verzeichnisHinweis(r.befunde) };
  }
  if (art === "xmp") {
    const r = await checkZugferdPdfa3Xmp({
      ...(istPdf ? { pdfBytes: bytes } : { xmpXml: xmlText(bytes) }),
      embeddedXml: aufruf.xml !== undefined ? xmlText(lies(aufruf.xml)) : undefined,
      erwartetNettoCent: aufruf.nettoCent,
      erwartetBruttoCent: aufruf.bruttoCent,
      erwartetZahlbetragCent: aufruf.zahlbetragCent,
    });
    return { ...r, daten: xmpErgebnis(r), text: formatiereXmpBericht(r) };
  }
  if (art === "storno") {
    const r = checkShopwareStornoMath(xmlText(bytes));
    return { ...r, daten: r, text: formatiereStornoBericht(r) };
  }
  const r = parseGaebXml(xmlText(bytes), path.basename(datei));
  return { ...r, daten: r, text: formatiereGaebBericht(r) };
}

export async function runCli(argv: string[]): Promise<number> {
  const [befehl, ...rest] = argv;
  if (befehl === undefined || befehl === "serve" || befehl === "mcp") {
    startStdioServer();
    return 0;
  }
  if (befehl === "help" || argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(HILFE);
    return 0;
  }
  if (befehl === "--version" || befehl === "-v") {
    process.stdout.write(`${SERVER_VERSION}\n`);
    return 0;
  }

  const falsch = (grund: string): number => {
    process.stderr.write(`Fehler: ${grund} Hilfe mit --help.\n`);
    return 2;
  };
  if (!Object.hasOwn(BEFEHLE, befehl)) return falsch(`Unbekannter Befehl "${befehl}".`);
  const art = BEFEHLE[befehl as keyof typeof BEFEHLE];

  let dateien: string[], streng: boolean, aufruf: Aufruf;
  try {
    const wert = { type: "string" } as const, schalter = { type: "boolean", default: false } as const;
    const nurXmp: Record<string, typeof wert> = art === "xmp" ? { xml: wert, "netto-cent": wert, "brutto-cent": wert, "zahlbetrag-cent": wert } : {};
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { json: schalter, strict: schalter, ...nurXmp } });
    const angabe = values as Record<string, string | boolean | undefined>;
    dateien = positionals;
    streng = angabe.strict === true;
    aufruf = {
      json: angabe.json === true,
      xml: angabe.xml as string | undefined,
      nettoCent: cent("netto-cent", angabe["netto-cent"] as string | undefined),
      bruttoCent: cent("brutto-cent", angabe["brutto-cent"] as string | undefined),
      zahlbetragCent: cent("zahlbetrag-cent", angabe["zahlbetrag-cent"] as string | undefined),
    };
  } catch (err) {
    return falsch(schalterFehler(err as Error, befehl));
  }
  if (dateien.length === 0) return falsch(`Dateipfad fehlt für "${befehl}".`);

  let ende = 0, schluss = "";
  const liste: unknown[] = [];
  for (const datei of dateien) {
    try {
      const r = await pruefe(art, datei, aufruf);
      if (!r.ok || (streng && r.warnungAnzahl > 0)) ende = Math.max(ende, 1);
      if (aufruf.json) liste.push(dateien.length > 1 ? { datei, ...(r.daten as object) } : r.daten);
      else process.stdout.write(`${dateien.length > 1 ? `== ${datei}\n` : ""}${r.text}\n`);
      schluss ||= r.schluss ?? "";
    } catch (err) {
      ende = 2;
      process.stderr.write(`Fehler: ${(err as Error).message}\n`);
      if (aufruf.json && dateien.length > 1) liste.push({ datei, nichtGeprueft: (err as Error).message });
    }
  }
  if (schluss && !aufruf.json) process.stdout.write(`${schluss}\n`);
  if (aufruf.json && liste.length > 0) process.stdout.write(`${JSON.stringify(dateien.length > 1 ? liste : liste[0], null, 2)}\n`);
  return ende;
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(thisFile)) {
  const code = await runCli(process.argv.slice(2));
  if (process.argv.slice(2).length > 0 && process.argv[2] !== "serve" && process.argv[2] !== "mcp") {
    process.exitCode = code;
  }
}
