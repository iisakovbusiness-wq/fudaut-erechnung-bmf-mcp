/**
 * PDF-Leser für hybride Rechnungen (ZUGFeRD, Factur-X), ohne Zusatzbibliothek im Browser und in Node.
 * Findet XMP-Metadaten und eingebettete Dateien, auch wenn Dateinamen in UTF-16 stehen, Angaben über Verweise
 * laufen oder Objekte komprimiert im PDF liegen (Object Streams ab PDF 1.5).
 */

import { XmlParseError } from "./xml.js";

const MAX_INFLATED_BYTES = 20 * 1024 * 1024;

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

interface PdfObjekt { nummer: number; stelle: number; wert: PdfWert; stream: Uint8Array | null }
interface PdfName { art: "name"; name: string }
interface PdfVerweis { art: "verweis"; nummer: number }
interface PdfDict { art: "dict"; felder: Map<string, PdfWert> }
type PdfWert = string | number | boolean | null | PdfName | PdfVerweis | PdfDict | PdfWert[];

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

/** Byte-exakte Latin-1-Dekodierung (0x00..0xFF 1:1 zu U+0000..U+00FF, anders als WHATWG TextDecoder('latin1')). */
function bytesToLatin1(bytes: Uint8Array): string {
  const parts: string[] = [];
  const CHUNK = 0x4000;
  for (let i = 0; i < bytes.length; i += CHUNK) parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  return parts.join("");
}

/** Text eines PDF-Strings: UTF-16 oder UTF-8 mit Kennung, sonst UTF-8 ohne Kennung oder Latin-1. */
function pdfText(b: Uint8Array): string {
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return utf8Decoder.decode(b.subarray(3));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return bytesToLatin1(b);
  }
}

const ESCAPES: Readonly<Record<string, number>> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
const NAME = /\/([^\s()<>[\]{}/%\0]*)/y, HEX = /<([0-9A-Fa-f\s]*)>?/y, VERWEIS = /(\d+)\s+\d+\s+R\b/y, ZAHL = /[+-]?(?:\d+\.?\d*|\.\d+)/y, WORT = /[A-Za-z]+/y, OKTAL = /[0-7]{1,3}/y;

/** Liest den PDF-Wert ab einer Stelle. Unlesbare Zeichen werden übersprungen, am Objektende ist immer Schluss: Eine kaputte Stelle macht nicht die ganze Datei unlesbar. */
function lesePdfWert(s: string, ab = 0): { wert: PdfWert; ende: number } {
  let i = ab;
  const amEnde = (): boolean => i >= s.length || s.startsWith("endobj", i);
  const treffer = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = i;
    const m = re.exec(s);
    if (m) i += m[0].length;
    return m;
  };
  const trenner = (): void => {
    for (;;) {
      while (i < s.length && " \t\r\n\f\0".includes(s[i]!)) i++;
      if (s[i] !== "%") return;
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
    }
  };
  const name = (roh: string): string => roh.replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16)));
  const text = (): string => {
    const bytes: number[] = [];
    let offen = 1;
    const schluss = Math.min(s.length, i + 1_000_000);
    for (i++; i < schluss; i++) {
      const z = s[i]!;
      if (z === "\\") {
        i++;
        const oktal = treffer(OKTAL);
        if (oktal) { bytes.push(Number.parseInt(oktal[0], 8) & 255); i--; continue; }
        if (s[i] === "\r" && s[i + 1] === "\n") i++;
        if (s[i] === "\r" || s[i] === "\n" || s[i] === undefined) continue; // Zeilenfortsetzung
        bytes.push(ESCAPES[s[i]!] ?? s.charCodeAt(i));
        continue;
      }
      if (z === "(") offen++;
      if (z === ")" && --offen === 0) { i++; break; }
      bytes.push(s.charCodeAt(i));
    }
    return pdfText(Uint8Array.from(bytes));
  };
  const lies = (tiefe: number): PdfWert => {
    trenner();
    if (tiefe > 100) {
      const schluss = s.indexOf("endobj", i);
      i = schluss < 0 ? s.length : schluss;
      return null;
    }
    if (s.startsWith("<<", i)) {
      i += 2;
      const felder = new Map<string, PdfWert>();
      for (;;) {
        trenner();
        if (amEnde()) break;
        if (s.startsWith(">>", i)) { i += 2; break; }
        const feld = treffer(NAME);
        if (feld) felder.set(name(feld[1]!), lies(tiefe + 1));
        else i++;
      }
      return { art: "dict", felder };
    }
    if (s[i] === "[") {
      i++;
      const liste: PdfWert[] = [];
      for (;;) {
        trenner();
        if (amEnde()) break;
        if (s[i] === "]") { i++; break; }
        const vorher = i;
        liste.push(lies(tiefe + 1));
        if (i === vorher) i++;
      }
      return liste;
    }
    if (s[i] === "(") return text();
    const hex = treffer(HEX);
    if (hex) {
      const ziffern = hex[1]!.replace(/\s+/g, "");
      return pdfText(Uint8Array.from(ziffern.match(/..?/g) ?? [], (p) => Number.parseInt(p.padEnd(2, "0"), 16)));
    }
    const n = treffer(NAME);
    if (n) return { art: "name", name: name(n[1]!) };
    const v = treffer(VERWEIS);
    if (v) return { art: "verweis", nummer: Number(v[1]) };
    const z = treffer(ZAHL);
    if (z) return Number(z[0]);
    const w = treffer(WORT);
    return w ? (w[0] === "true" ? true : w[0] === "false" ? false : null) : null;
  };
  return { wert: lies(0), ende: i };
}

const istArt = <A extends "name" | "verweis" | "dict">(w: PdfWert | undefined, art: A): w is Extract<PdfWert, { art: A }> =>
  typeof w === "object" && w !== null && !Array.isArray(w) && w.art === art;
const feld = (w: PdfWert | undefined, name: string): PdfWert | undefined => (istArt(w, "dict") ? w.felder.get(name) : undefined);
const namen = (w: PdfWert | undefined): string[] => (Array.isArray(w) ? w : [w]).flatMap((x) => (istArt(x, "name") ? [x.name] : []));

async function decompressWithWebStream(bytes: Uint8Array, format: "deflate" | "deflate-raw"): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream wird in dieser Laufzeitumgebung nicht unterstützt.");
  }
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  const writePromise = (async () => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await writer.write(copy);
    await writer.close();
  })().catch(() => {
    // Fehler wird über den Reader bzw. das Entpacken selbst gemeldet
  });

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_INFLATED_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error("Entpackter PDF-Stream überschreitet das Limit von 20 MB.");
        }
        chunks.push(value);
      }
    }
  } finally {
    await writePromise;
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function decodeStream(objekt: PdfObjekt, warnungen: string[]): Promise<Uint8Array | null> {
  let bytes = objekt.stream;
  for (const filter of namen(feld(objekt.wert, "Filter"))) {
    if (!bytes) break;
    if (filter !== "FlateDecode" && filter !== "Fl") {
      warnungen.push(`PDF-Objekt ${objekt.nummer} ist mit ${filter} gepackt. Dieses Verfahren liest der Prüfer nicht.`);
      return null;
    }
    try {
      bytes = await decompressWithWebStream(bytes, "deflate");
    } catch {
      try {
        bytes = await decompressWithWebStream(bytes, "deflate-raw");
      } catch (err) {
        // Manche Programme markieren unkomprimiertes XML fälschlich mit /FlateDecode
        if (utf8Decoder.decode(bytes.subarray(0, 256)).trimStart().startsWith("<")) return bytes;
        warnungen.push(`Stream in PDF-Objekt ${objekt.nummer} konnte trotz /FlateDecode nicht entpackt werden: ${(err as Error).message}`);
        return null;
      }
    }
  }
  return bytes;
}

interface PdfInhalt { objekte: Map<number, PdfObjekt>; katalog: PdfWert; verschluesselt: boolean }

/**
 * Alle Objekte der Datei, auch die komprimierten. Bei mehreren Fassungen gilt die jüngste, also die weiter hinten im PDF.
 * Streams werden als Ganzes übersprungen: Eine PDF als Anlage trägt eigene Objekte mit denselben Nummern.
 */
async function leseObjekte(pdfBytes: Uint8Array, latin1: string, warnungen: string[]): Promise<PdfInhalt> {
  const objekte = new Map<number, PdfObjekt>();
  const wurzeln: Array<{ stelle: number; nummer: number }> = [];
  let verschluesselt = false;
  const schluss = (w: PdfWert, stelle: number): void => {
    const wurzel = feld(w, "Root");
    if (istArt(wurzel, "verweis")) wurzeln.push({ stelle, nummer: wurzel.nummer });
    if (feld(w, "Encrypt") !== undefined) verschluesselt = true;
  };

  // Steht die Länge eines Streams als eigenes Objekt dahinter, gibt es die Nummer womöglich mehrfach; es gilt die, hinter der endstream steht.
  const laengen = new Map<number, number[]>();
  for (const m of latin1.matchAll(/\b(\d{1,10})\s{1,20}\d{1,5}\s{1,20}obj\s{1,20}(\d{1,10})\s{1,20}endobj/g)) laengen.set(Number(m[1]), [...(laengen.get(Number(m[1])) ?? []), Number(m[2])]);
  const streamEnde = (ab: number, laenge: PdfWert | undefined): number => {
    for (const n of typeof laenge === "number" ? [laenge] : istArt(laenge, "verweis") ? laengen.get(laenge.nummer) ?? [] : []) {
      if (/^\s{0,4}endstream/.test(latin1.slice(ab + n, ab + n + 16))) return ab + n;
    }
    let ende = latin1.indexOf("endstream", ab);
    if (ende < 0) return latin1.length;
    if (pdfBytes[ende - 1] === 0x0a) ende--;
    if (pdfBytes[ende - 1] === 0x0d) ende--;
    return Math.max(ab, ende);
  };

  const OBJ = /\b(\d{1,10})\s{1,20}\d{1,5}\s{1,20}obj\b/g, STREAM = /\s*stream(?:\r\n|\n|\r)/y;
  let frei = 0;
  const trailer = (bis: number): void => {
    for (let t = latin1.indexOf("trailer", frei); t >= 0 && t < bis; t = latin1.indexOf("trailer", t + 7)) schluss(lesePdfWert(latin1, t + 7).wert, t);
  };
  for (let m = OBJ.exec(latin1); m; m = OBJ.exec(latin1)) {
    trailer(m.index);
    const { wert, ende } = lesePdfWert(latin1, OBJ.lastIndex);
    STREAM.lastIndex = ende;
    const ab = istArt(wert, "dict") && STREAM.test(latin1) ? STREAM.lastIndex : -1;
    frei = ab < 0 ? ende : streamEnde(ab, feld(wert, "Length"));
    objekte.set(Number(m[1]), { nummer: Number(m[1]), stelle: m.index, wert, stream: ab < 0 ? null : pdfBytes.subarray(ab, frei) });
    if (namen(feld(wert, "Type"))[0] === "XRef") schluss(wert, m.index);
    OBJ.lastIndex = Math.max(frei, OBJ.lastIndex);
  }
  trailer(latin1.length);

  for (const sammel of [...objekte.values()]) {
    if (!sammel.stream || namen(feld(sammel.wert, "Type"))[0] !== "ObjStm") continue;
    const entpackt = await decodeStream(sammel, warnungen);
    const erstes = feld(sammel.wert, "First"), anzahl = feld(sammel.wert, "N");
    if (!entpackt || typeof erstes !== "number" || typeof anzahl !== "number") continue;
    const text = bytesToLatin1(entpackt);
    const kopf = text.slice(0, erstes).trim().split(/\s+/).map(Number);
    for (let k = 0; k + 1 < kopf.length && k < 2 * anzahl; k += 2) {
      const nummer = kopf[k]!;
      if ((objekte.get(nummer)?.stelle ?? -1) > sammel.stelle) continue;
      objekte.set(nummer, { nummer, stelle: sammel.stelle, wert: lesePdfWert(text, erstes + kopf[k + 1]!).wert, stream: null });
    }
  }

  const istKatalog = (w: PdfWert | undefined): boolean => namen(feld(w, "Type"))[0] === "Catalog";
  const eingetragen = wurzeln.sort((a, b) => b.stelle - a.stelle).map((w) => objekte.get(w.nummer)?.wert).find(istKatalog);
  return { objekte, katalog: eingetragen ?? [...objekte.values()].map((o) => o.wert).filter(istKatalog).pop() ?? null, verschluesselt };
}

/**
 * Text einer XML-Datei in der Kodierung, die Kennung, erstes Zeichen oder XML-Kopf nennen.
 * @param streng Bricht ab, wenn Bytes nicht zur Kodierung passen, so wie jedes Prüfprogramm. Sonst steht dort ein Ersatzzeichen.
 */
export function xmlText(bytes: Uint8Array, streng = false): string {
  const [a, b] = bytes;
  const breit = (a === 0xff && b === 0xfe) || (a === 0x3c && b === 0) ? "utf-16le" : (a === 0xfe && b === 0xff) || (a === 0 && b === 0x3c) ? "utf-16be" : null;
  const kopf = /^[^<]{0,3}<\?xml[^>]{0,200}?encoding\s*=\s*["']([^"'<>]{1,60})["']/.exec(bytesToLatin1(bytes.subarray(0, 300)))?.[1];
  const kodierung = breit ?? (a === 0xef ? "utf-8" : kopf ?? "utf-8");
  let decoder = utf8Decoder;
  try {
    decoder = new TextDecoder(kodierung, { fatal: streng });
  } catch {
    if (streng) throw new XmlParseError("XML_ZEICHENSATZ", `Der XML-Kopf nennt die Zeichenkodierung „${kodierung}“, die kein Prüfprogramm kennt. Üblich ist UTF-8.`, 1);
  }
  try {
    return decoder.decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new XmlParseError("XML_ZEICHENSATZ", `Die Datei enthält Zeichen, die nicht zu ihrer Kodierung ${kodierung.toUpperCase()} passen, oft einen Umlaut aus einem alten Exportprogramm. Prüfprogramme können sie nicht lesen.`, 1);
  }
}

export const RECHNUNGSNAMEN: readonly string[] = ["factur-x.xml", "zugferd-invoice.xml", "xrechnung.xml", "ZUGFeRD-invoice.xml"];
const RECHNUNG = /<(?:[\w.-]+:)?(?:CrossIndustryInvoice|CrossIndustryDocument|Invoice|CreditNote)[\s>]/;

/** Das Rechnungs-XML unter den Anlagen: zuerst nach dem Inhalt, dann nach dem Namen. */
export function findeRechnungsXml(anhaenge: readonly ExtractedPdfAttachment[]): ExtractedPdfAttachment | undefined {
  const rechnungen = anhaenge.filter((a) => RECHNUNG.test(a.inhaltUtf8.slice(0, 60_000)));
  const amNamen = (liste: readonly ExtractedPdfAttachment[]): ExtractedPdfAttachment | undefined => liste.find((a) => RECHNUNGSNAMEN.includes(a.dateiname));
  return amNamen(rechnungen) ?? rechnungen[0] ?? amNamen(anhaenge) ?? anhaenge.find((a) => /\.xml$/i.test(a.dateiname));
}

/** Inspiziert einen PDF-Puffer asynchron auf PDF/A-3-Merkmale, XMP-Metadaten und eingebettete XML-Rechnungen. */
export async function inspectPdfContainer(input: Uint8Array | ArrayBuffer): Promise<PdfInspectionResult> {
  const pdfBytes = toUint8Array(input);
  const warnungen: string[] = [];
  // Manche Programme setzen Bytes vor die Kennung; Anzeigeprogramme akzeptieren sie in den ersten 1.024 Bytes.
  const verMatch = /%PDF-(\d+\.\d+)/.exec(bytesToLatin1(pdfBytes.subarray(0, 1024)));
  if (!verMatch) {
    return { istPdf: false, pdfVersion: null, hatGtsPdfa1: false, hatAfArray: false, xmpXml: null, anhaenge: [], unlesbareDateien: [], geschuetzt: false, unvollstaendig: false, warnungen: ["Kein gültiger %PDF-Header am Dateianfang gefunden."] };
  }

  const latin1 = bytesToLatin1(pdfBytes);
  const { objekte, katalog, verschluesselt } = await leseObjekte(pdfBytes, latin1, warnungen);

  /** Löst Verweise auf; ein Verweis im Kreis ergibt null. */
  const aufloesen = (w: PdfWert | undefined): PdfWert => {
    for (let k = 0; k < 20 && istArt(w, "verweis"); k++) w = objekte.get(w.nummer)?.wert;
    return w === undefined || istArt(w, "verweis") ? null : w;
  };

  // 1. XMP-Metadaten: zuerst die des Dokuments, sonst der erste XMP-Stream
  const metadaten = feld(katalog, "Metadata");
  const dokumentXmp = istArt(metadaten, "verweis") ? objekte.get(metadaten.nummer) : undefined;
  let xmpXml: string | null = null;
  for (const o of [...(dokumentXmp ? [dokumentXmp] : []), ...objekte.values()]) {
    if (!o.stream || (o !== dokumentXmp && namen(feld(o.wert, "Type"))[0] !== "Metadata")) continue;
    const text = xmlText((await decodeStream(o, warnungen)) ?? new Uint8Array());
    if (text.includes("xmpmeta") || text.includes("rdf:RDF")) { xmpXml = text; break; }
  }

  // 2. Eingebettete Dateien: zuerst die im Dokument eingetragenen, sonst jede Dateiangabe im PDF
  const angaben: PdfDict[] = [];
  let zielFehlt = false;
  const folge = (w: PdfWert | undefined): PdfWert => {
    const wert = aufloesen(w);
    if (wert === null && istArt(w, "verweis")) zielFehlt = true;
    return wert;
  };
  const sammle = (w: PdfWert | undefined, tiefe = 0): void => {
    const wert = folge(w);
    if (tiefe > 40) return;
    if (Array.isArray(wert)) wert.forEach((x) => sammle(x, tiefe + 1));
    else if (istArt(wert, "dict")) {
      if (wert.felder.has("EF")) { if (!angaben.includes(wert)) angaben.push(wert); }
      else for (const zweig of ["Names", "Kids", "EmbeddedFiles"]) if (wert.felder.has(zweig)) sammle(wert.felder.get(zweig), tiefe + 1);
    }
  };
  sammle(feld(katalog, "AF"));
  sammle(feld(folge(feld(katalog, "Names")), "EmbeddedFiles"));
  if (angaben.length === 0) {
    const alle = (w: PdfWert, tiefe: number): void => {
      if (tiefe > 40) return;
      if (Array.isArray(w)) w.forEach((x) => alle(x, tiefe + 1));
      else if (istArt(w, "dict")) {
        if (w.felder.has("EF")) angaben.push(w);
        w.felder.forEach((x) => alle(x, tiefe + 1));
      }
    };
    for (const o of objekte.values()) alle(o.wert, 0);
  }

  const anhaenge: ExtractedPdfAttachment[] = [];
  const unlesbareDateien: string[] = [];
  const gesehen = new Set<number>();
  for (const angabe of angaben) {
    const dateien = aufloesen(angabe.felder.get("EF"));
    const ziel = ["UF", "F", "Unix", "Mac", "DOS"].map((k) => feld(dateien, k)).find((w) => istArt(w, "verweis"));
    if (!istArt(ziel, "verweis") || gesehen.has(ziel.nummer)) continue;
    gesehen.add(ziel.nummer);
    const dateiname = [angabe.felder.get("UF"), angabe.felder.get("F")].map(aufloesen).find((n): n is string => typeof n === "string" && n.trim() !== "") ?? `Anlage ${ziel.nummer}`;
    const datei = objekte.get(ziel.nummer);
    if (!datei?.stream) {
      warnungen.push(`Eingebettete Datei "${dateiname}" verweist auf fehlendes Stream-Objekt ${ziel.nummer}.`);
      unlesbareDateien.push(dateiname);
      continue;
    }
    const inhalt = await decodeStream(datei, warnungen);
    // Ein Schutz verschlüsselt auch den Inhalt: Was dann nicht wie XML beginnt, ist nicht gelesen.
    if (!inhalt || (verschluesselt && /\.xml$/i.test(dateiname) && !xmlText(inhalt).trimStart().startsWith("<"))) {
      unlesbareDateien.push(dateiname);
      continue;
    }
    const art = aufloesen(angabe.felder.get("AFRelationship")), typ = feld(datei.wert, "Subtype");
    anhaenge.push({
      dateiname,
      afRelationship: istArt(art, "name") ? art.name : null,
      mimeType: istArt(typ, "name") ? typ.name : null,
      inhaltUtf8: xmlText(inhalt),
      roh: inhalt,
      bytes: inhalt.byteLength,
    });
  }

  const ausgabe = aufloesen(feld(katalog, "OutputIntents")), intents = Array.isArray(ausgabe) ? ausgabe : [];
  return {
    istPdf: true,
    pdfVersion: verMatch[1]!,
    hatGtsPdfa1: intents.some((w) => namen(feld(aufloesen(w), "S"))[0] === "GTS_PDFA1"),
    hatAfArray: Array.isArray(aufloesen(feld(katalog, "AF"))),
    xmpXml,
    anhaenge,
    unlesbareDateien,
    geschuetzt: verschluesselt,
    unvollstaendig: katalog === null || !latin1.slice(-2048).includes("%%EOF") || (zielFehlt && angaben.length === 0),
    // Was sich in einem geschützten PDF nicht entpacken lässt, ist kein eigener Mangel.
    warnungen: verschluesselt ? [] : warnungen,
  };
}

/** Warum ein PDF keine Rechnungsdaten liefert: geschützt, unvollständig, Rechnungsdatei unlesbar oder keine darin. Nur im letzten Fall steht fest, dass es keine E-Rechnung ist. */
export function ohneRechnungsXml(pdf: PdfInspectionResult): { code: string; feld: string; meldung: string } {
  const unlesbar = pdf.unlesbareDateien.find((name) => /\.xml$/i.test(name));
  if (pdf.geschuetzt) return { code: "PDFA3_GESCHUETZT", feld: "PDF/Encrypt", meldung: "Das PDF ist geschützt. Ob Rechnungsdaten darin stecken, lässt sich deshalb nicht prüfen. Speichern Sie es ohne Schutz; PDF/A-3 lässt keine Verschlüsselung zu." };
  if (pdf.unvollstaendig) return { code: "PDFA3_UNVOLLSTAENDIG", feld: "PDF", meldung: "Das PDF ist unvollständig oder beschädigt. Ob Rechnungsdaten darin stecken, lässt sich deshalb nicht prüfen. Laden Sie es noch einmal herunter oder fordern Sie es neu an." };
  if (unlesbar) return { code: "PDFA3_XML_UNLESBAR", feld: "PDF/EmbeddedFiles", meldung: `Im PDF steckt die Datei „${unlesbar}“, ihr Inhalt lässt sich aber nicht lesen. Erzeugen Sie die Rechnung neu.` };
  return { code: "PDFA3_EMBEDDED_XML_FEHLT", feld: "PDF/EmbeddedFiles", meldung: "Im PDF steckt keine Rechnungsdatei (factur-x.xml, xrechnung.xml oder zugferd-invoice.xml). Ein gewöhnliches PDF gilt umsatzsteuerlich nicht als E-Rechnung." };
}
