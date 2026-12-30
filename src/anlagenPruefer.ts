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

export type AnlagenStatus =
  | "eingebettet"
  | "einbettung_ungueltig"
  | "nur_verweis_ohne_einbettung"
  | "keine_anlage_bau_kontext"
  | "keine_anlage"
  | "reines_pdf_ohne_xml";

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

/** Nach EN 16931 / XRechnung BR-CL-24 standardmäßig zugelassene MIME-Codes für BG-24-Binäranhänge. */
const EN16931_ALLOWED_MIME_CODES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
]);

const RECHNUNGS_XML_NAMEN = new Set([
  "factur-x.xml",
  "zugferd-invoice.xml",
  "xrechnung.xml",
]);

const BAU_ANLAGEN_KONTEXT_RE =
  /\b(?:aufma(?:\u0073\u0073|ß)|stundennachweis|stundenzettel|regiebericht|rapportzettel|leistungsverzeichnis|abnahmeprotokoll|bautagebuch|wiegeschein|lieferschein|gaeb|schlussrechnung|abschlagsrechnung|teilrechnung|anlage|anhang|nachweis)\b/i;

export function formatiereGroesseDe(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "nicht eingebettet";
  if (bytes < 1024) return `${bytes.toLocaleString("de-DE")}\u00A0Bytes`;
  if (bytes < 1024 * 1024) {
    const kb = (bytes / 1024).toFixed(1).replace(".", ",");
    return `${kb}\u00A0KB (${bytes.toLocaleString("de-DE")}\u00A0Bytes)`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(2).replace(".", ",");
  return `${mb}\u00A0MB (${bytes.toLocaleString("de-DE")}\u00A0Bytes)`;
}

export function formatiereGroesseEn(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "not embedded";
  if (bytes < 1024) return `${bytes.toLocaleString("en-US")}\u00A0bytes`;
  if (bytes < 1024 * 1024) {
    const kb = (bytes / 1024).toFixed(1);
    return `${kb}\u00A0KB (${bytes.toLocaleString("en-US")}\u00A0bytes)`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  return `${mb}\u00A0MB (${bytes.toLocaleString("en-US")}\u00A0bytes)`;
}

function istRechnungsXmlAnhang(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return RECHNUNGS_XML_NAMEN.has(lower);
}

/** Die bloße ID eines Dokuments ist noch kein eingebetteter Anhang.
 * Bei Hybridrechnungen müssen PDF-Datei und XML-Verweis zusammenpassen.
 * Eine externe URL ist auch bei gleichem Dateinamen kein lokaler Verweis. */
export function zugeordnetePdfDatei(a: AttachmentEntry, anhaenge: ExtractedPdfAttachment[]) {
  const name = (a.dateiname || a.uri || a.id || "").trim();
  if (!name || /[\\/]|^[a-z][a-z0-9+.-]*:/i.test(name)) return undefined;
  const treffer = anhaenge.filter(p =>
    p.bytes > 0 && !istRechnungsXmlAnhang(p.dateiname) && p.dateiname.toLowerCase() === name.toLowerCase(),
  );
  return treffer.length === 1 ? treffer[0] : undefined;
}

export function checkAnlagenEinbettung(input: {
  dokumentArt: "ERECHNUNG_XML" | "ZUGFERD_PDF" | "GAEB_LV" | "XMP_METADATEN" | "UNBEKANNT";
  invoice: NormalizedInvoice | null;
  pdfAnhaenge?: ExtractedPdfAttachment[] | null;
  hatEingebettetesRechnungsXmlImPdf?: boolean;
}): AnlagenEinbettungBericht {
  if (input.dokumentArt !== "ERECHNUNG_XML" && input.dokumentArt !== "ZUGFERD_PDF") {
    return {
      anwendbar: false,
      status: "keine_anlage",
      istBauHandwerkIndustrieKontext: false,
      eingebetteteAnzahl: 0,
      nurVerweisAnzahl: 0,
      anzahlUngueltig: 0,
      gesamtBytesEingebettet: 0,
      anlagen: [],
      befunde: [],
    };
  }

  // Fall 1: Hochgeladenes PDF enthält überhaupt kein eingebettetes Rechnungs-XML (reines PDF / PDF-Anhang)
  if (input.dokumentArt === "ZUGFERD_PDF" && !input.hatEingebettetesRechnungsXmlImPdf) {
    return {
      anwendbar: true,
      status: "reines_pdf_ohne_xml",
      istBauHandwerkIndustrieKontext: false,
      eingebetteteAnzahl: 0,
      nurVerweisAnzahl: 0,
      anzahlUngueltig: 0,
      gesamtBytesEingebettet: 0,
      anlagen: [],
      befunde: [],
    };
  }

  const inv = input.invoice;
  const anlagen: GepruefteAnlage[] = [];
  const befunde: AnlagenFinding[] = [];
  const pdfZusatzDateien = (input.pdfAnhaenge ?? []).filter((a) => !istRechnungsXmlAnhang(a.dateiname));
  const verbrauchtePdfNamen = new Set<string>();

  const notizenText = inv ? inv.notizen.map((n) => n.text).join("\n") : "";
  const posText = inv ? inv.positionen.map((p) => `${p.name ?? ""} ${p.beschreibung ?? ""}`).join("\n") : "";
  const volltext = `${notizenText}\n${posText}`;

  const istBauHandwerkIndustrieKontext = Boolean(
    inv &&
      (inv.typcode === "326" ||
        inv.typcode === "875" ||
        inv.typcode === "876" ||
        inv.typcode === "877" ||
        (inv.summen.vorausbezahltCent ?? 0) > 0 ||
        BAU_ANLAGEN_KONTEXT_RE.test(volltext)),
  );

  if (inv) {
    for (const a of inv.anhaenge) {
      const quellePfad =
        a.xmlPfad ??
        (inv.syntax === "CII"
          ? "ram:AdditionalReferencedDocument"
          : "cac:AdditionalDocumentReference");

      // Prüfe, ob eine im XML ohne Base64 referenzierte Datei im hybriden PDF/A-3 als /Filespec eingebettet liegt
      const zugeordnet = a.base64Gueltig !== false && pdfZusatzDateien.length
        ? zugeordnetePdfDatei(a, pdfZusatzDateien)
        : undefined;
      if (zugeordnet) {
        verbrauchtePdfNamen.add(zugeordnet.dateiname);
      }
      // Steckt die Datei schon im XML, ist die gleiche im PDF nur die Kopie zum Öffnen.
      const passenderPdfAnhang = a.hatEingebettetesObjekt ? undefined : zugeordnet;

      const istEingebettet = (a.hatEingebettetesObjekt && a.base64Gueltig !== false) || Boolean(passenderPdfAnhang);
      const groesseBytes = a.hatEingebettetesObjekt
        ? (a.decodierteBytes ?? null)
        : passenderPdfAnhang
          ? passenderPdfAnhang.bytes
          : null;
      const rawMime = (a.mimeCode ?? passenderPdfAnhang?.mimeType ?? "").trim();
      const mimeLower = rawMime.toLowerCase();
      const mimeKonform = mimeLower.length > 0 && EN16931_ALLOWED_MIME_CODES.has(mimeLower);
      const dateiname =
        a.dateiname?.trim() ||
        passenderPdfAnhang?.dateiname ||
        a.id?.trim() ||
        (a.uri ? a.uri.trim() : "ohne-dateiname");

      anlagen.push({
        dateiname,
        mimeType: rawMime || "fehlt",
        mimeKonformEn16931: mimeKonform,
        groesseBytes,
        groesseDe: formatiereGroesseDe(groesseBytes),
        groesseEn: formatiereGroesseEn(groesseBytes),
        istEingebettet,
        einbettungUngueltig: a.base64Gueltig === false,
        quellePfad: passenderPdfAnhang ? `${quellePfad} + PDF/A-3 /Filespec` : quellePfad,
        kennung: a.id,
        beschreibung: a.beschreibung,
        externerVerweis: a.uri,
        zeile: a.zeile,
      });

      if (a.base64Gueltig === false) {
        befunde.push({
          stufe: a.hatEingebettetesObjekt ? "fehler" : "warnung", // eine leere Anlage lehnt die amtliche Prüfung nur bei XRechnung ab
          code: "BMF_2026_BG24_BASE64_UNGUELTIG",
          feld: "BG-24 / BT-125",
          zeile: a.zeile,
          meldung: `Eingebettetes Binärobjekt in ${quellePfad} ("${dateiname}") ist leer oder enthält kein gültiges Base64.`,
        });
      } else if (a.hatEingebettetesObjekt) {
        if (!a.dateiname || !a.dateiname.trim()) {
          befunde.push({
            // Die amtliche Regel verlangt nur in UBL, dass das Attribut da ist (UBL-DT-07).
            stufe: input.invoice?.syntax === "CII" || a.dateiname !== null ? "warnung" : "fehler",
            code: "EN16931_BT125_DATEINAME_FEHLT",
            feld: "BT-125 (@filename)",
            zeile: a.zeile,
            meldung: `Eingebettete Anlage in ${quellePfad} nennt keinen Dateinamen, Attribut filename (EN 16931 BT-125).`,
          });
        }
        if (!rawMime) {
          befunde.push({
            // Wie beim Dateinamen: In CII nimmt das amtliche Programm die Anlage auch ohne das Attribut an, in UBL nicht (UBL-DT-06).
            stufe: input.invoice?.syntax === "CII" ? "warnung" : "fehler",
            code: "EN16931_BT125_MIMECODE_FEHLT",
            feld: "BT-125 (@mimeCode)",
            zeile: a.zeile,
            meldung: `Eingebettete Anlage "${dateiname}" besitzt kein Pflichtattribut mimeCode (EN 16931 BT-125 / BR-CL-24).`,
          });
        } else if (!mimeKonform) {
          befunde.push({
            stufe: "warnung",
            code: "EN16931_BR_CL_24_MIMECODE",
            feld: "BT-125 (@mimeCode)",
            zeile: a.zeile,
            meldung: `Anlage "${dateiname}" nutzt mimeCode "${rawMime}". Strenge XRechnung-Prüfer akzeptieren in BT-125 standardmäßig PDF, PNG, JPEG, CSV, XLSX und ODS (BR-CL-24).`,
          });
        }
      } else if (!passenderPdfAnhang) {
        befunde.push({
          stufe: "hinweis",
          code: "BMF_2026_BG24_NUR_VERWEIS_OHNE_DATEI",
          feld: "BG-24 / BT-124",
          zeile: a.zeile,
          meldung: `Für "${dateiname}" findet sich unter ${quellePfad} nur ein Verweis. Prüfen Sie, ob die Leistung im strukturierten Teil ausreichend beschrieben ist. Sind bei Bauleistungen nur Gewerksummen im XML angegeben, muss dort eindeutig auf die eingebettete, menschenlesbare Aufschlüsselung nach dem Leistungsverzeichnis verwiesen werden.`,
        });
      }
    }
  }

  // Nicht im XML referenzierte zusätzliche Dateien im PDF/A-3-Container ergänzen
  for (const pdfExtra of pdfZusatzDateien) {
    if (verbrauchtePdfNamen.has(pdfExtra.dateiname)) continue;
    const rawMime = (pdfExtra.mimeType ?? "").trim();
    const mimeKonform = rawMime.length > 0 && EN16931_ALLOWED_MIME_CODES.has(rawMime.toLowerCase());
    anlagen.push({
      dateiname: pdfExtra.dateiname,
      mimeType: rawMime || "unbekannt",
      mimeKonformEn16931: mimeKonform,
      groesseBytes: pdfExtra.bytes,
      groesseDe: formatiereGroesseDe(pdfExtra.bytes),
      groesseEn: formatiereGroesseEn(pdfExtra.bytes),
      istEingebettet: pdfExtra.bytes > 0,
      einbettungUngueltig: pdfExtra.bytes <= 0,
      quellePfad: "PDF/A-3 /Filespec (ohne BG-24-Verweis im XML)",
      kennung: null,
      beschreibung: pdfExtra.afRelationship ? `AFRelationship /${pdfExtra.afRelationship}` : null,
      externerVerweis: null,
      zeile: 1,
    });
    befunde.push({
      stufe: pdfExtra.bytes > 0 ? "warnung" : "fehler",
      code: pdfExtra.bytes > 0 ? "BMF_2026_PDF_ANLAGE_OHNE_BG24_VERWEIS" : "BMF_2026_PDF_ANLAGE_LEER",
      feld: "BG-24 / PDF-EmbeddedFiles",
      zeile: 1,
      meldung: pdfExtra.bytes <= 0
        ? `Zusatzdatei "${pdfExtra.dateiname}" im PDF ist leer.`
        : `Zusatzdatei "${pdfExtra.dateiname}" liegt im PDF. Ein Verweis unter BG-24 wurde im Rechnungs-XML nicht erkannt. Prüfen Sie, ob die Datei für die Leistungsbeschreibung erforderlich ist.`,
    });
  }

  const eingebetteteAnzahl = anlagen.filter((x) => x.istEingebettet).length;
  const anzahlUngueltig = anlagen.filter(x => x.einbettungUngueltig).length;
  const nurVerweisAnzahl = anlagen.length - eingebetteteAnzahl - anzahlUngueltig;
  const gesamtBytesEingebettet = anlagen.reduce(
    (sum, x) => sum + (x.istEingebettet && x.groesseBytes ? x.groesseBytes : 0),
    0,
  );

  let status: AnlagenStatus;
  if (anzahlUngueltig > 0) {
    status = "einbettung_ungueltig";
  } else if (nurVerweisAnzahl > 0) {
    status = "nur_verweis_ohne_einbettung";
  } else if (eingebetteteAnzahl > 0) {
    status = "eingebettet";
  } else if (istBauHandwerkIndustrieKontext) {
    status = "keine_anlage_bau_kontext";
  } else {
    status = "keine_anlage";
  }

  return {
    anwendbar: true,
    status,
    istBauHandwerkIndustrieKontext,
    eingebetteteAnzahl,
    nurVerweisAnzahl,
    anzahlUngueltig,
    gesamtBytesEingebettet,
    anlagen,
    befunde,
  };
}
