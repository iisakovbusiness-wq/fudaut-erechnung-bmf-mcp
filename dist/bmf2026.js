/**
 * Browser-Prüfer 1: checkBmf2026Erechnung
 * Prüft XRechnung 3.0 und ZUGFeRD 2.6 (UBL 2.1 & UN/CEFACT CII, optional direkt aus PDF/A-3) auf:
 * - EN 16931 Kern-Arithmetik (BT-106, BT-109, BT-110, BT-112, BT-115, BR-CO-10..16, BR-S-08/09)
 * - BMF-Schreiben vom 15.10.2026: Baugewerbe-Abschlags- & Schlussrechnungen (BT-113 Vorauszahlung,
 *   Details in BT-22 oder ausdrücklich referenzierter eingebetteter Anhang), Leistungsbeschreibung (BT-153/BT-154
 *   bzw. referenzierter LV-Anhang in BG-24) sowie Leistungsdatum/-zeitraum (BT-72 / BG-14)
 * - Storno- und Gutschrifts-Typcodes (381 / 384 / 389) samt Bezugsrechnung (BT-25) und Vorzeichenlogik.
 */
import { fernesJahr } from "./aufbau.js";
import { extractInvoiceModel, erwarteterZahlbetrag, istBasic, istExtended, steuerErwartet } from "./invoiceModel.js";
import { centsAlsDeutsch, centsAlsIso } from "./math.js";
import { findeRechnungsXml, inspectPdfContainer, ohneRechnungsXml, xmlText } from "./pdfContainer.js";
import { zugeordnetePdfDatei } from "./anlagenPruefer.js";
import { XmlParseError, parseXmlDocument } from "./xml.js";
/** 0,5 Prozent in der Schreibweise von math.ts (acht Nachkommastellen) */
const HALBES_PROZENT = BigInt(50_000_000);
const VALID_TYPE_CODES = new Set([
    "326", // Teilrechnung / Partial invoice
    "380", // Handelsrechnung / Commercial invoice
    "381", // Gutschrift (kaufmännisch) / Credit note
    "384", // Rechnungskorrektur / Corrected invoice
    "389", // Selbstfaktura (umsatzsteuerliche Gutschrift § 14 Abs. 2 S. 2 UStG)
    "875", // Teilbauabrechnung / Partial construction invoice
    "876", // Teil-Schlussbauabrechnung / Partial final construction invoice
    "877", // Schlussbauabrechnung / Final construction invoice
]);
const GENERIC_ITEM_NAMES = new Set([
    "beratung",
    "beratungsleistung",
    "beratungsleistungen",
    "dienstleistung",
    "dienstleistungen",
    "bauleistung",
    "bauleistungen",
    "handwerkerleistung",
    "handwerksleistung",
    "montage",
    "arbeiten",
    "lohnarbeiten",
    "pauschale",
    "pauschal",
    "sonstiges",
    "diverse",
    "diverses",
    "laut angebot",
    "lt. angebot",
    "siehe anlage",
    "siehe anhang",
]);
const LV_REFERENCE_PATTERN = /\b(?:lv|leistungsverzeichnis(?:ses)?|gaeb|aufma(?:ss|ß)liste)\b/i;
const SCHLUSSRECHNUNG_PATTERN = /\b(?:schlussrechnung|endrechnung|schlussabrechnung|gesamtabrechnung|final invoice)\b/i;
const ABSCHLAG_PATTERN = /\b(?:abschlagsrechnung|abschlag\s*nr|(?:\d+\.)\s*abschlag|teilrechnung|a-rechnung|anzahlungsrechnung)\b/i;
function gueltigesDatum(wert) {
    if (!wert || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(wert) || wert.startsWith("0000-"))
        return false;
    const ms = Date.parse(wert + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === wert;
}
const ZAHLUNG = /(?:^|[^\p{L}])(?:abschl(?:ag|äge)|abschlags(?:rechnung(?:en)?|zahlung(?:en)?|betrag|summe)|anzahlung(?:en|srechnung(?:en)?)?|vorauszahlung(?:en)?|teilzahlung(?:en)?|teilentgelt(?:e|en)?|prepayment(?:s)?|advance payments?)(?=$|[^\p{L}])/iu;
// Exakter Vergleich ganzer Belegkennungen. Ein Satzpunkt darf folgen,
// innerhalb von A1.5 oder A1.pdf gehört der Punkt noch zur Kennung.
function nenntAnlage(text, wert) {
    if (!wert)
        return false;
    const zeichen = /[\p{L}\p{N}\p{M}]/u;
    const trenner = /[._/+:\-]/u;
    let index = text.indexOf(wert);
    while (index !== -1) {
        const ende = index + wert.length;
        const vorher = text[index - 1] ?? "", danach = text[ende] ?? "";
        const links = zeichen.test(vorher) || (trenner.test(vorher) && zeichen.test(text[index - 2] ?? ""));
        const rechts = zeichen.test(danach) || (trenner.test(danach) && zeichen.test(text[ende + 1] ?? ""));
        if (!links && !rechts)
            return true;
        index = text.indexOf(wert, index + 1);
    }
    return false;
}
function passendReferenziert(inv, kontext) {
    const hint = kontext.toLocaleLowerCase("de");
    return inv.anhaenge.some(a => {
        if (!a.hatEingebettetesObjekt || a.base64Gueltig !== true || !a.decodierteBytes)
            return false;
        if (/xml|gaeb/i.test(a.mimeCode ?? ""))
            return false;
        const werte = [a.id, a.dateiname, a.beschreibung].map(t => t?.trim().toLocaleLowerCase("de") ?? "");
        const genannt = werte.some(w => nenntAnlage(hint, w));
        return genannt && ZAHLUNG.test(werte.join(" ").replaceAll("_", " "));
    });
}
function istKonkreteLeistungsbeschreibung(name, beschreibung) {
    const n = (name ?? "").trim();
    // Den Verweis als eine Einheit behandeln. Der Zusatz nach "laut LV"
    // kann beliebig viele Positionsnummern, Bereiche oder Querverweise enthalten.
    // Nur eine eigenständige Beschreibung vor dem Verweis zählt als Leistung.
    const ohneVerweis = (wert) => {
        const fund = LV_REFERENCE_PATTERN.exec(wert);
        if (!fund)
            return wert.trim();
        const davor = wert.slice(0, fund.index).trim();
        return davor
            .replace(/(?:^|\s)(?:gemäß|gemaess|laut|siehe|vgl\.?|lt\.?|nach|gem\.?|entsprechend|auf\s+basis|aus)\s*(?:(?:beiliegend\S*|beigefügt\S*|anliegend\S*|dem|des|der|das|im|zum|in|unser\S*|ihr\S*)\s*)*$/iu, "")
            .replace(/[\s,./:;#()-]+$/g, "").trim();
    };
    const b = ohneVerweis(beschreibung ?? "");
    if (!n)
        return false;
    const lower = ohneVerweis(n).toLowerCase().replace(/[:.!?,;]+$/g, "").trim();
    if ((!lower || GENERIC_ITEM_NAMES.has(lower)) && b.length < 12) {
        return false;
    }
    if (lower.length < 4 && b.length < 10) {
        return false;
    }
    return true;
}
export function validateInvoiceAgainstBmf2026(inv, quelleTyp = "XML", pdfAnhaenge = []) {
    const befunde = [];
    const waehrung = inv.waehrung ?? "EUR";
    // 0. Ungültige Zahlenformate (z. B. Komma statt Punkt)
    for (const ung of inv.summen.ungueltigeZahlenfelder) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_UNGUELTIGES_ZAHLENFORMAT",
            feld: ung.feld,
            zeile: ung.zeile,
            meldung: `Feld ${ung.feld} enthält keinen gültigen XML-Dezimalwert ("${ung.wert}"). EN 16931 verlangt Ziffern mit Punkt als Dezimaltrennzeichen.`,
        });
    }
    // 1. Pflichtkopfdaten (BT-1, BT-2, BT-3, BT-5, BT-24, Positionen)
    if (!inv.rechnungsnummer) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BT1_FEHLT",
            feld: "BT-1",
            zeile: inv.wurzelZeile,
            meldung: "Rechnungsnummer (BT-1) fehlt (BR-02).",
        });
    }
    // Ein UBL-Datum darf eine Zeitzone tragen. In CII prüft das amtliche Programm nur die Schreibweise, nicht den Kalender.
    const ausgestellt = inv.ausstellungsdatum?.replace(/(?:Z|[+-]\d{2}:\d{2})$/, "") ?? null;
    if (!gueltigesDatum(ausgestellt)) {
        befunde.push({
            stufe: (inv.syntax === "CII" ? /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(ausgestellt ?? "") : fernesJahr(ausgestellt ?? "")) ? "warnung" : "fehler",
            code: "EN16931_BT2_UNGUELTIG",
            feld: "BT-2",
            zeile: inv.wurzelZeile,
            meldung: inv.kopf.datumFalschGeschrieben ? "Ausstellungsdatum (BT-2) ist falsch geschrieben, verlangt ist JJJJMMTT (CII-DT-097)."
                : `Ausstellungsdatum (BT-2) fehlt oder ist kein gültiges Kalenderdatum ("${inv.ausstellungsdatum ?? ""}") (BR-03).`,
        });
    }
    if (!inv.typcode) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BT3_FEHLT",
            feld: "BT-3",
            zeile: inv.typcodeZeile,
            meldung: "Rechnungsart-Code (BT-3) fehlt (BR-04).",
        });
    }
    else if (!VALID_TYPE_CODES.has(inv.typcode)) {
        befunde.push({
            stufe: "warnung",
            code: "BMF_2026_UNUEBLICHER_TYPCODE",
            feld: "BT-3",
            zeile: inv.typcodeZeile,
            meldung: `Rechnungsart-Code "${inv.typcode}" liegt außerhalb der üblichen deutschen EN-16931-Kernmenge (326, 380, 381, 384, 389, 875, 876, 877).`,
        });
    }
    if (!inv.profilId) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BT24_FEHLT",
            feld: "BT-24",
            zeile: inv.wurzelZeile,
            meldung: "Spezifikationskennung (BT-24 CustomizationID / GuidelineID) fehlt (BR-01).",
        });
    }
    if (inv.positionen.length === 0) {
        const nurGruppen = inv.spielraum.positionen > 0; // EXTENDED genügt irgendeine Zeile, auch eine Zwischensumme
        befunde.push({
            stufe: nurGruppen ? "warnung" : "fehler",
            code: "EN16931_BR16_KEINE_POSITIONEN",
            feld: "BG-25",
            zeile: inv.wurzelZeile,
            meldung: nurGruppen ? "Die Rechnung enthält nur Zwischensummen und Infozeilen, keine Rechnungsposition (BG-25)." : "Die Rechnung enthält keine Rechnungspositionen (BG-25, Regel BR-16).",
        });
    }
    // EN 16931 BR-06/07 und UBL-SR-43. Für die XRechnung 3.x kommen
    // die deutschen Pflichtgruppen und die beiden elektronischen Adressen hinzu.
    // Auszug aus der KoSIT-Konfiguration 3.0.2 vom 31.08.2026, kein Vollvalidator.
    if (!inv.verkaeuferName)
        befunde.push({
            stufe: "fehler", code: "EN16931_BR06_VERKAEUFER", feld: "BT-27", zeile: inv.wurzelZeile,
            meldung: "Der vollständige Name des Verkäufers fehlt. Prüfen Sie den Firmennamen im Rechnungsprogramm (BR-06).",
        });
    if (!inv.kaeuferName)
        befunde.push({
            stufe: "fehler", code: "EN16931_BR07_KAEUFER", feld: "BT-44", zeile: inv.wurzelZeile,
            meldung: "Der vollständige Name des Käufers fehlt. Prüfen Sie die Stammdaten des Rechnungsempfängers (BR-07).",
        });
    if (inv.kopf.verkaeuferSchemaFehlt)
        befunde.push({
            stufe: "fehler", code: "EN16931_BR62_SCHEMA", feld: "BT-34", zeile: inv.wurzelZeile,
            meldung: "Bei der elektronischen Adresse des Verkäufers fehlt das Kennungsschema (BR-62).",
        });
    if (inv.kopf.kaeuferSchemaFehlt)
        befunde.push({
            stufe: "fehler", code: "EN16931_BR63_SCHEMA", feld: "BT-49", zeile: inv.wurzelZeile,
            meldung: "Bei der elektronischen Adresse des Käufers fehlt das Kennungsschema (BR-63).",
        });
    for (const zeile of inv.kopf.ungueltigeUblBelege)
        befunde.push({
            stufe: "fehler", code: "UBL_SR43_BELEG", feld: "BG-24", zeile,
            meldung: "Prüfen Sie Dokumenttyp und ID-Schema der Referenz. Bei einer gewöhnlichen UBL-Anlage entfallen beide Angaben (UBL-SR-43).",
        });
    const xr = /(?:^|:)xrechnung_3\.\d+(?:\.\d+)?(?:$|#)/i.test(inv.profilId ?? "");
    if (xr) {
        if (inv.geschaeftsprozessId === null)
            befunde.push({
                stufe: "fehler", code: "XR_BT23_PROZESS", feld: "BT-23", zeile: inv.wurzelZeile,
                meldung: "Die Kennung für den Geschäftsprozess fehlt. Prüfen Sie die Profileinstellungen des Exports.",
            });
        if (!inv.kopf.verkaeuferAdresse)
            befunde.push({
                stufe: "fehler", code: "XR_BT34_ADRESSE", feld: "BT-34", zeile: inv.wurzelZeile,
                meldung: "Die elektronische Adresse des Verkäufers fehlt. Hinterlegen Sie die Adresse mit dem zugehörigen Kennungsschema.",
            });
        if (!inv.kopf.kaeuferAdresse)
            befunde.push({
                stufe: "fehler", code: "XR_BT49_ADRESSE", feld: "BT-49", zeile: inv.wurzelZeile,
                meldung: "Die elektronische Adresse des Käufers fehlt. Hinterlegen Sie die Adresse mit dem zugehörigen Kennungsschema.",
            });
        if (!inv.kopf.zahlung)
            befunde.push({
                stufe: "fehler", code: "XR_BG16_ZAHLUNG", feld: "BG-16", zeile: inv.wurzelZeile,
                meldung: "Ergänzen Sie die Zahlungsanweisungen mit dem Code für die vereinbarte Zahlungsart.",
            });
        if (inv.kopf.kontaktFehlt.length)
            befunde.push({
                stufe: "fehler", code: "XR_BG6_KONTAKT", feld: "BG-6", zeile: inv.wurzelZeile,
                meldung: inv.kopf.kontaktFehlt.includes("gruppe") ? "Der Ansprechpartner des Verkäufers fehlt. Die XRechnung verlangt Name oder Abteilung, Telefon und E-Mail (BR-DE-2)."
                    : `Beim Ansprechpartner des Verkäufers fehlt: ${inv.kopf.kontaktFehlt.map((was) => ({ gruppe: "alles (BR-DE-2)", name: "Name oder Abteilung (BR-DE-5)", telefon: "Telefonnummer (BR-DE-6)", email: "E-Mail-Adresse (BR-DE-7)" })[was]).join(", ")}.`,
            });
    }
    // § 14 UStG gilt für steuerbare Umsätze eines Leistenden in Deutschland; ein Steuervertreter nennt seine eigene USt-IdNr. (BT-63).
    const nichtSteuerbar = inv.steuerAufschluesselung.length > 0 && inv.steuerAufschluesselung.every((s) => s.kategorie === "O");
    if (!inv.verkaeuferUstId && !inv.verkaeuferSteuernummer && !inv.steuervertreterUstId && !nichtSteuerbar && (inv.verkaeuferLand ?? "DE") === "DE") {
        befunde.push({
            // Die Regeln der EN 16931 fragen nur, ob ein Feld dafür da ist; erst die XRechnung verlangt einen Inhalt (BR-DE-16).
            stufe: inv.verkaeuferSteuernummerLeer && !xr ? "warnung" : "fehler",
            code: "USTG_STEUERNUMMER_FEHLT",
            feld: "BT-31/BT-32",
            zeile: inv.wurzelZeile,
            meldung: "Weder USt-IdNr. (BT-31) noch Steuernummer (BT-32) des Leistenden angegeben (§ 14 Abs. 4 Nr. 2 UStG).",
        });
    }
    // Leistungsdatum / Leistungszeitraum (§ 14 Abs. 4 Nr. 6 UStG / BR-DE-16)
    if (!inv.lieferdatum && !inv.abrechnungszeitraumVon && !inv.abrechnungszeitraumBis) {
        befunde.push({
            stufe: "warnung",
            code: "BMF_2026_LEISTUNGSDATUM_FEHLT",
            feld: "BT-72/BG-14",
            zeile: inv.wurzelZeile,
            meldung: "Weder Liefer-/Leistungsdatum (BT-72) noch Abrechnungszeitraum (BT-73/BT-74) im strukturierten Kopfteil angegeben (§ 14 Abs. 4 Nr. 6 UStG).",
        });
    }
    // 2. EN 16931 Kern-Arithmetik (BT-106, BT-109, BT-110, BT-112, BT-115)
    const s = inv.summen;
    const bt107 = s.nachlaesseSummeCent ?? 0;
    const bt108 = s.zuschlaegeSummeCent ?? 0;
    const bt113 = s.vorausbezahltCent ?? 0;
    const extended = istExtended(inv.profilId), spielraum = inv.spielraum;
    const weicht = (a, b, cent) => Math.abs(a - b) > cent;
    /**
     * Der Spielraum von EXTENDED, ein Cent je Posten, ist an der Grenze ungenau: Die amtliche Regel bildet die Summen als Gleitkommazahl und vergleicht sie dann auf alle Stellen.
     * Aus 1163,40 wird dort 1163,4000000000000909…, ein Cent weniger im Rechnungskopf ist damit schon zu viel. toFixed(60) nennt genau diesen Wert.
     */
    const genau = (cent) => BigInt((cent / 100).toFixed(60).replace(".", "")), CENT = BigInt(10) ** BigInt(58);
    const weichtSumme = (kopf, plus, minus, cent) => {
        const summe = (betraege) => betraege.reduce((a, b) => a + b, 0), abstand = Math.abs(kopf - summe(plus) + summe(minus));
        if (!cent || abstand !== cent)
            return abstand > cent;
        const genauer = BigInt(kopf) * CENT - plus.reduce((a, b) => a + genau(b), BigInt(0)) + minus.reduce((a, b) => a + genau(b), BigInt(0));
        return (genauer < BigInt(0) ? -genauer : genauer) > BigInt(cent) * CENT;
    };
    /** Das Profil EXTENDED führt dieselben Rechnungen unter eigener Nummer. */
    const regel = (norm) => (extended ? `${norm}, im Profil EXTENDED BR-FXEXT-${norm.slice(3)}` : norm);
    if (!inv.kopf.summen) {
        befunde.push({ stufe: "fehler", code: "EN16931_SUMMEN_FEHLEN", feld: "BG-22", zeile: inv.wurzelZeile, meldung: `Die Gruppe mit den Rechnungssummen (BG-22) fehlt ganz${inv.syntax === "CII" ? " (BR-CO-15)" : ""}.` });
    }
    if (inv.kopf.summen && s.positionenNettoSummeCent === null) {
        befunde.push({ stufe: "fehler", code: "EN16931_BT106_FEHLT", feld: "BT-106", zeile: inv.wurzelZeile, meldung: "Summe der Positionsnettobeträge (BT-106) fehlt (BR-12)." });
    }
    if (inv.kopf.summen && s.steuerbasisSummeCent === null) {
        befunde.push({ stufe: "fehler", code: "EN16931_BT109_FEHLT", feld: "BT-109", zeile: inv.wurzelZeile, meldung: "Gesamtbetrag ohne Umsatzsteuer (BT-109) fehlt (BR-13)." });
    }
    if (inv.kopf.summen && s.bruttoSummeCent === null) {
        befunde.push({ stufe: "fehler", code: "EN16931_BT112_FEHLT", feld: "BT-112", zeile: inv.wurzelZeile, meldung: "Gesamtbetrag mit Umsatzsteuer (BT-112) fehlt (BR-14)." });
    }
    if (inv.kopf.summen && s.zahlbetragCent === null) {
        befunde.push({ stufe: "fehler", code: "EN16931_BT115_FEHLT", feld: "BT-115", zeile: inv.wurzelZeile, meldung: "Fälliger Zahlbetrag (BT-115) fehlt (BR-15)." });
    }
    // BR-CO-10: Summe der BT-131 == BT-106
    const berechneteBt106 = inv.positionen.reduce((acc, p) => acc + (p.zeilenNettoCent ?? 0), 0);
    if (s.positionenNettoSummeCent !== null && weichtSumme(s.positionenNettoSummeCent, [berechneteBt106], [], spielraum.positionen)) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BR_CO_10_BT106_SUMME",
            feld: "BT-106",
            zeile: s.positionenNettoZeile,
            meldung: `BT-106 (${centsAlsDeutsch(s.positionenNettoSummeCent, waehrung)}) weicht von der Summe der Positionsnettobeträge BT-131 (${centsAlsDeutsch(berechneteBt106, waehrung)}) ab (${regel("BR-CO-10")}).`,
        });
    }
    // Dokumentnachlässe / Zuschläge Vorzeichen & Summe (BR-CO-11 / BR-CO-12)
    const umgekehrt = (s.bruttoSummeCent ?? s.steuerbasisSummeCent ?? 0) < 0; // Korrektur: Jeder Betrag ist umgedreht
    for (const dn of inv.dokumentNachlaesse) {
        if (dn.betragCent < 0 && !umgekehrt) {
            befunde.push({
                stufe: "warnung",
                code: "VORZEICHEN_RABATT_NEGATIV",
                feld: "BG-20",
                zeile: dn.zeile,
                meldung: `Dokumenten-Nachlass (BG-20) hat negativen Betrag (${centsAlsDeutsch(dn.betragCent, waehrung)}). Weil Nachlässe abgezogen werden, erhöht ein negativer Nachlass die Rechnung.`,
            });
        }
    }
    if (bt107 < 0 && !umgekehrt) {
        befunde.push({
            stufe: "warnung",
            code: "VORZEICHEN_BT107_NEGATIV",
            feld: "BT-107",
            zeile: s.nachlaesseZeile,
            meldung: `Summe der Nachlässe BT-107 ist negativ (${centsAlsDeutsch(bt107, waehrung)}); doppelte Negation erhöht die Steuerbasis statt sie zu mindern.`,
        });
    }
    // Die Summe fehlt zusammen mit den Einzelbeträgen oder stimmt mit ihnen überein, etwas Drittes lässt die Norm nicht zu.
    const summeBg20 = inv.dokumentNachlaesse.reduce((a, x) => a + x.betragCent, 0);
    if (s.nachlaesseSummeCent === null ? inv.kopf.summen && inv.dokumentNachlaesse.length > 0 : weichtSumme(s.nachlaesseSummeCent, [summeBg20], [], spielraum.nachlaesse)) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BR_CO_11_BT107_SUMME",
            feld: "BT-107",
            zeile: s.nachlaesseSummeCent === null ? inv.dokumentNachlaesse[0].zeile : s.nachlaesseZeile,
            meldung: s.nachlaesseSummeCent === null
                ? `Die Rechnung enthält Nachlässe über ${centsAlsDeutsch(summeBg20, waehrung)}, ihre Summe fehlt in BT-107 (${regel("BR-CO-11")}).`
                : `BT-107 (${centsAlsDeutsch(s.nachlaesseSummeCent, waehrung)}) stimmt nicht mit der Summe der BG-20-Nachlässe (${centsAlsDeutsch(summeBg20, waehrung)}) überein (${regel("BR-CO-11")}).`,
        });
    }
    const summeBg21 = inv.dokumentZuschlaege.reduce((a, x) => a + x.betragCent, 0), fracht = inv.dokumentZuschlaege.reduce((a, x) => a + (x.fracht ? x.betragCent : 0), 0);
    // Steht nur Fracht in der Rechnung, darf ihre Summe in EXTENDED fehlen.
    if (s.zuschlaegeSummeCent === null ? inv.kopf.summen && inv.dokumentZuschlaege.some((z) => !z.fracht) : weichtSumme(s.zuschlaegeSummeCent, [summeBg21 - fracht, fracht], [], spielraum.zuschlaege)) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BR_CO_12_BT108_SUMME",
            feld: "BT-108",
            zeile: s.zuschlaegeSummeCent === null ? inv.dokumentZuschlaege[0].zeile : s.zuschlaegeZeile,
            meldung: s.zuschlaegeSummeCent === null
                ? `Die Rechnung enthält Zuschläge über ${centsAlsDeutsch(summeBg21, waehrung)}, ihre Summe fehlt in BT-108 (${regel("BR-CO-12")}).`
                : `BT-108 (${centsAlsDeutsch(s.zuschlaegeSummeCent, waehrung)}) stimmt nicht mit der Summe der BG-21-Zuschläge (${centsAlsDeutsch(summeBg21, waehrung)}) überein (${regel("BR-CO-12")}).`,
        });
    }
    // BR-CO-13: BT-109 == BT-106 - BT-107 + BT-108
    if (s.positionenNettoSummeCent !== null && s.steuerbasisSummeCent !== null) {
        // EXTENDED rechnet mit den einzelnen Beträgen statt mit ihren Summen.
        const erwartetBt109 = extended ? berechneteBt106 - summeBg20 + summeBg21 : s.positionenNettoSummeCent - bt107 + bt108;
        if (extended ? weichtSumme(s.steuerbasisSummeCent, [berechneteBt106, summeBg21 - fracht, fracht], [summeBg20], spielraum.gesamt) : weicht(erwartetBt109, s.steuerbasisSummeCent, spielraum.gesamt)) {
            befunde.push({
                stufe: "fehler",
                code: "EN16931_BR_CO_13_BT109_ARITHMETIK",
                feld: "BT-109",
                zeile: s.steuerbasisZeile,
                meldung: `BT-109 (${centsAlsDeutsch(s.steuerbasisSummeCent, waehrung)}) entspricht nicht ${extended ? "den Positionen minus Nachlässen plus Zuschlägen" : "BT-106 minus BT-107 plus BT-108"}: ${centsAlsDeutsch(erwartetBt109, waehrung)} (${regel("BR-CO-13")}).`,
            });
        }
    }
    // BR-CO-14 & Steuerkategorien: Summe BT-117 == BT-110 sowie BT-117 == round(BT-116 * Satz)
    const summeBt117 = inv.steuerAufschluesselung.reduce((a, t) => a + (t.steuerCent ?? 0), 0);
    const bt110 = s.steuerSummeCent ?? 0;
    if (s.steuerSummeCent !== null && inv.steuerAufschluesselung.length > 0 && summeBt117 !== s.steuerSummeCent) {
        befunde.push({
            stufe: "fehler",
            code: "EN16931_BR_CO_14_BT110_STEUERSUMME",
            feld: "BT-110",
            zeile: s.steuerSummeZeile,
            meldung: `Steuergesamtbetrag BT-110 (${centsAlsDeutsch(s.steuerSummeCent, waehrung)}) weicht von der Summe der Steuerteilbeträge BT-117 (${centsAlsDeutsch(summeBt117, waehrung)}) ab (BR-CO-14).`,
        });
    }
    for (const st of inv.steuerAufschluesselung) {
        if (st.basisCent !== null && st.steuerCent !== null && st.satzScaled !== null) {
            const { cent: erwartetSteuer, spielraum: erlaubt } = steuerErwartet(inv, st, st.basisCent, st.satzScaled);
            const diff = Math.abs(erwartetSteuer - st.steuerCent), ohneVorzeichen = Math.abs((st.satzScaled < BigInt(0) ? -1 : 1) * Math.abs(erwartetSteuer) - Math.abs(st.steuerCent));
            // BR-CO-17 lässt Abweichungen unter einem Euro zu und vergleicht ohne Vorzeichen. In CII geht dort auch genau ein Euro durch, nur bei S fällt er auf (BR-S-09), und bei IGIC und IPSI rechnet nur ZUGFeRD BASIC nach.
            const cii = inv.syntax === "CII", kanaren = st.kategorie === "L" || st.kategorie === "M", genauEiner = cii && ohneVorzeichen === 100;
            const nachgerechnet = !extended && !(cii && kanaren && !istBasic(inv.profilId));
            // BR-CO-17 rundet den Satz auf ganze Prozent. Wird er dabei 0, muss auch der Steuerbetrag gerundet 0 sein, selbst wenn er richtig gerechnet ist.
            const nullsatz = st.satzScaled >= -HALBES_PROZENT && st.satzScaled < HALBES_PROZENT, zuKlein = nachgerechnet && nullsatz && (st.steuerCent < -50 || st.steuerCent >= 50);
            const nummer = cii && kanaren && !istBasic(inv.profilId) ? (st.kategorie === "L" ? (extended ? "BR-IG-09" : "BR-AF-09") : extended ? "BR-IP-09" : "BR-AG-09") : st.kategorie === "S" && (genauEiner || (nullsatz && !zuKlein)) ? "BR-S-09" : "BR-CO-17";
            // EXTENDED ist beim Regelsteuersatz strenger: ein Cent je Posten der Gruppe, mindestens einer. Bei den übrigen Kategorien rechnet es nicht nach.
            const streng = extended && st.kategorie === "S";
            if (diff > erlaubt || zuKlein) {
                befunde.push({
                    stufe: streng || zuKlein || (nachgerechnet && !(cii && kanaren && nullsatz) && ohneVorzeichen >= 100 && !(genauEiner && st.kategorie !== "S")) ? "fehler" : "warnung",
                    code: "EN16931_STEUERBETRAG_RECHENFEHLER",
                    feld: "BT-117",
                    zeile: st.zeile,
                    meldung: diff <= erlaubt ? `Der Steuersatz liegt unter 0,5 %. Das Prüfprogramm rundet ihn auf 0 und lehnt den Steuerbetrag BT-117 (${centsAlsDeutsch(st.steuerCent, waehrung)}) deshalb ab (BR-CO-17).` : `Steuerbetrag BT-117 (${centsAlsDeutsch(st.steuerCent, waehrung)}) weicht um ${centsAlsDeutsch(diff, waehrung)} vom rechnerischen Steuerbetrag (${centsAlsDeutsch(erwartetSteuer, waehrung)}) auf Basis ${centsAlsDeutsch(st.basisCent, waehrung)} ab (${streng ? "BR-S-09, im Profil EXTENDED BR-FXEXT-S-09b" : nummer}).`,
                });
            }
        }
    }
    // BR-CO-15: BT-112 == BT-109 + BT-110
    if (s.steuerbasisSummeCent !== null && s.bruttoSummeCent !== null) {
        const erwartetBt112 = s.steuerbasisSummeCent + bt110;
        if (weicht(erwartetBt112, s.bruttoSummeCent, s.steuerSummeCent === null ? 0 : spielraum.gesamt)) {
            befunde.push({
                // In CII lässt das amtliche Programm auch Brutto gleich Netto durchgehen, selbst wenn eine Steuer ausgewiesen ist.
                stufe: inv.syntax === "CII" && !extended && s.bruttoSummeCent === s.steuerbasisSummeCent ? "warnung" : "fehler",
                code: "EN16931_BR_CO_15_BT112_BRUTTO",
                feld: "BT-112",
                zeile: s.bruttoZeile,
                meldung: `Bruttogesamtbetrag BT-112 (${centsAlsDeutsch(s.bruttoSummeCent, waehrung)}) entspricht nicht BT-109 plus BT-110: ${centsAlsDeutsch(erwartetBt112, waehrung)} (${regel("BR-CO-15")}).`,
            });
        }
    }
    for (const f of s.fremd?.fehler ?? [])
        befunde.push({
            stufe: "fehler", code: "XR_DEX09_ANGABEN", feld: "BG-DEX-09", zeile: f.zeile,
            meldung: `Prüfen Sie Art, Beschreibung und Betrag der Fremdforderung. Verwenden Sie die Rechnungswährung und höchstens zwei Nachkommastellen (${f.regel}).`,
        });
    const erwartetBt115 = erwarteterZahlbetrag(s);
    if (erwartetBt115 !== null && s.zahlbetragCent !== null && erwartetBt115 !== s.zahlbetragCent) {
        const dex = Boolean(s.fremd) && !extended;
        const erweiterung = s.fremd ? ((extended ? " plus Beträge für Dritte " : " plus Fremdforderungen ") + centsAlsDeutsch(s.fremd.summe, waehrung)) : "";
        befunde.push({
            stufe: "fehler",
            code: dex ? "XR_DEX09_ZAHLBETRAG" : "EN16931_BR_CO_16_BT115_ZAHLBETRAG",
            feld: "BT-115",
            zeile: s.zahlbetragZeile,
            meldung: `Der Zahlbetrag BT-115 stimmt nicht. Bruttobetrag minus Zahlungen plus Rundung${erweiterung} ergibt ${centsAlsDeutsch(erwartetBt115, waehrung)}${dex ? "" : ` (${regel("BR-CO-16")})`}.`,
        });
    }
    // 3. BMF-Schreiben 15.10.2026: Baugewerbe-Abschlagsrechnungen & Schlussrechnungen (BT-113, BT-22, BT-25, BG-24)
    const alleNotizenText = inv.notizen.map((n) => n.text).join("\n");
    const allePosText = inv.positionen.map((p) => `${p.name ?? ""} ${p.beschreibung ?? ""}`).join("\n");
    const volltextKontext = `${alleNotizenText}\n${allePosText}`;
    const istSchlussrechnung = inv.typcode === "877" ||
        inv.typcode === "876" ||
        SCHLUSSRECHNUNG_PATTERN.test(volltextKontext) ||
        bt113 > 0;
    const istBauOderAbschlagKontext = istSchlussrechnung ||
        inv.typcode === "326" ||
        inv.typcode === "875" ||
        ABSCHLAG_PATTERN.test(volltextKontext) ||
        LV_REFERENCE_PATTERN.test(volltextKontext);
    // Der technische Treffer belegt nur, dass Daten eingebettet sind. Ob eine Anlage die jeweilige
    // Leistung tatsächlich aufschlüsselt, muss ein Mensch anhand ihres Inhalts prüfen.
    const hatLesbarenKandidaten = inv.anhaenge.some(a => {
        const lokal = a.hatEingebettetesObjekt && a.base64Gueltig !== false && (a.decodierteBytes ?? 0) > 0;
        const pdf = lokal ? undefined : zugeordnetePdfDatei(a, pdfAnhaenge);
        if (!lokal && !pdf)
            return false;
        // Eine maschinenlesbare Zusatzdatei allein belegt keine menschenlesbare Aufstellung.
        const mime = (lokal ? a.mimeCode : pdf?.mimeType)?.toLowerCase() ?? "";
        return !/xml|gaeb/.test(mime) && !/\.(?:xml|[xdp]8\d)$/i.test(pdf?.dateiname ?? a.dateiname ?? "");
    });
    // Prüfe Minuspositionen bei der Verrechnung von Abschlägen.
    const zahlungsbezug = passendReferenziert(inv, volltextKontext);
    const negativeAbschlagPositionen = inv.positionen.filter((p) => (p.zeilenNettoCent ?? 0) < 0 && ZAHLUNG.test(`${p.name ?? ""} ${p.beschreibung ?? ""}`));
    if (negativeAbschlagPositionen.length > 0 && bt113 === 0) {
        const erste = negativeAbschlagPositionen[0];
        befunde.push({
            stufe: zahlungsbezug ? "hinweis" : "warnung",
            code: "BMF_2026_BT113_FEHLT_BEI_ABSCHLAGSABZUG",
            feld: "BT-113",
            zeile: erste.zeile,
            meldung: `Position "${erste.id}" erfasst einen möglichen Abschlag als Minusbetrag (${centsAlsDeutsch(erste.zeilenNettoCent ?? 0, waehrung)}). Prüfen Sie die Endrechnung. Das BMF akzeptiert bis zum 30.06.2030 die Summe in BT-113 mit Details in BT-22 oder die Absetzung in einem geeigneten eingebetteten Anhang mit ausdrücklichem Verweis im XML.`,
        });
    }
    // Bei Endrechnungen kann eine ausdrücklich referenzierte Anlage die Aufstellung enthalten.
    if ((["876", "877"].includes(inv.typcode ?? "") || SCHLUSSRECHNUNG_PATTERN.test(alleNotizenText)) &&
        bt113 === 0 &&
        negativeAbschlagPositionen.length === 0 &&
        ZAHLUNG.test(volltextKontext)) {
        befunde.push({
            stufe: zahlungsbezug ? "hinweis" : "warnung",
            code: "BMF_2026_BT113_FEHLT",
            feld: "BT-113",
            zeile: s.zahlbetragZeile,
            meldung: "Die Schlussrechnung erwähnt Abschläge. Prüfen Sie die erhaltenen Zahlungen und deren Absetzung in BT-113 oder einer ausdrücklich genannten, eingebetteten Aufstellung.",
        });
    }
    // BMF 15.10.2026 Rn. 3 und 4. BT-25 allein belegt keine Details zu bereits erhaltenen Beträgen.
    // Nur bei einem Anhaltspunkt für eine Endrechnung fragen. BT-113 ist auch für andere Zahlungen zulässig.
    if (bt113 > 0 && (["876", "877"].includes(inv.typcode ?? "") || SCHLUSSRECHNUNG_PATTERN.test(volltextKontext))) {
        // Datum, Betrag oder Vorrechnungsnummer für sich belegen keine Einzelaufstellung.
        // Auch beim Treffer bleibt die Vollständigkeit eine inhaltliche Frage.
        const moeglicheAufstellung = inv.notizen.some(n => {
            const ohneDaten = n.text.replace(/\b\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\b/g, " ");
            return ZAHLUNG.test(ohneDaten)
                && /(?:^|[^\d.,])\d+(?:[.,]\d{3})*[.,]\d{2}(?![\d.,])/u.test(ohneDaten);
        });
        const kandidat = moeglicheAufstellung || zahlungsbezug;
        befunde.push({
            stufe: kandidat ? "hinweis" : "warnung",
            code: kandidat ? "BMF_2026_ABSCHLAG_AUFSTELLUNG_PRUEFEN" : "BMF_2026_ABSCHLAG_AUFSTELLUNG_FEHLT",
            feld: "BT-22/BG-24",
            zeile: s.vorausbezahltZeile,
            meldung: `BT-113 enthält ${centsAlsDeutsch(bt113, waehrung)}. ${kandidat ? "Die Vollständigkeit der Einzelangaben ist noch zu prüfen." : "Der Prüfer erkennt dazu keine Aufstellung."} Prüfen Sie die Details in BT-22 oder die Absetzung in einem geeigneten eingebetteten Anhang mit ausdrücklichem Verweis im XML.`,
        });
    }
    // BMF 15.10.2026, Rn. 14: Die inhaltliche Eignung eines Anhangs ist maschinell nicht belegt.
    for (const pos of inv.positionen) {
        const kombiText = `${pos.name ?? ""} ${pos.beschreibung ?? ""}`;
        const verweistAufLv = LV_REFERENCE_PATTERN.test(kombiText);
        const pauschal = !istKonkreteLeistungsbeschreibung(pos.name, pos.beschreibung);
        if (verweistAufLv) {
            befunde.push({
                // Ein Verstoß gegen das BMF-Schreiben ist kein Fehler der Datei: Sie bleibt eine E-Rechnung (Rn. 22 und 23), das amtliche Programm prüft ihn nicht.
                stufe: hatLesbarenKandidaten || !pauschal ? "hinweis" : "warnung",
                code: hatLesbarenKandidaten ? "BMF_2026_LV_AUFSCHLUESSELUNG_PRUEFEN" : "BMF_2026_BG24_LV_ANHANG_FEHLT",
                feld: "BG-24",
                zeile: pos.zeile,
                meldung: `Position "${pos.id}" enthält einen möglichen Verweis auf ein Leistungsverzeichnis. ${hatLesbarenKandidaten ? "Bitte prüfen Sie den Inhalt der Anlage." : "Der Prüfer erkennt keine geeignete eingebettete Aufstellung."} Bei Bauleistungen mit bloßen Gewerksummen muss das XML eindeutig auf die eingebettete, menschenlesbare Aufschlüsselung nach dem Leistungsverzeichnis verweisen.`,
            });
        }
        if (pauschal && !hatLesbarenKandidaten) {
            befunde.push({
                stufe: "warnung", // Ob die Beschreibung genügt, entscheidet der Leser, nicht das Programm.
                code: "BMF_2026_LEISTUNGSBESCHREIBUNG_PAUSCHAL",
                feld: "BT-153",
                zeile: pos.zeile,
                meldung: `Prüfen Sie die kurze Leistungsbeschreibung in Position "${pos.id}" ("${(pos.name ?? "").trim()}"). Ergänzen Sie bei Bedarf die konkrete Leistung im strukturierten Teil der Rechnung.`,
            });
        }
        if (extended && pos.einzelpreisNettoScaled !== null && pos.einzelpreisNettoScaled < BigInt(0)) {
            befunde.push({
                stufe: "hinweis",
                code: "EXTENDED_PREIS_NEGATIV",
                feld: "BT-146",
                zeile: pos.zeile,
                meldung: `Position "${pos.id}" hat einen negativen Netto-Einzelpreis (${pos.einzelpreisRaw}). Das Profil EXTENDED lässt das zu, EN 16931 und XRechnung lehnen es ab (BR-27).`,
            });
        }
        else if (pos.einzelpreisNettoScaled !== null && pos.einzelpreisNettoScaled < BigInt(0)) {
            befunde.push({
                stufe: "fehler",
                code: "EN16931_BR27_NETTOPREIS_NEGATIV",
                feld: "BT-146",
                zeile: pos.zeile,
                meldung: `Position "${pos.id}" hat einen negativen Netto-Einzelpreis (${pos.einzelpreisRaw}). Nach EN 16931 Regel BR-27 darf BT-146 niemals negativ sein.`,
            });
        }
    }
    // 5. Storno- und Gutschrifts-Logik (381 / 384 / 389 vs. 380 mit negativem Gesamtbetrag)
    const istKorrekturOderGutschrift = inv.typcode === "381" || inv.typcode === "384" || inv.typcode === "389" || inv.syntax === "UBL_CREDIT_NOTE" || (s.bruttoSummeCent ?? 0) < 0;
    if ((inv.typcode === "381" || inv.typcode === "384") && inv.vorherigeRechnungen.length === 0) {
        befunde.push({
            stufe: "warnung",
            code: "BMF_2026_STORNO_BEZUGSRECHNUNG_FEHLT",
            feld: "BT-25",
            zeile: inv.typcodeZeile,
            meldung: `Korrekturrechnung / Gutschrift (Typcode ${inv.typcode}) enthält keine Referenz auf die ursprüngliche Rechnung in BT-25 (Preceding Invoice Reference, BMF 15.10.2026).`,
        });
    }
    // Eine negative Menge kann bei Typ 380 eine Gutschrift abbilden (Peppol BIS 5.6.2).
    if (inv.typcode === "389" && /storno|korrektur|gutschrift\s+zu\s+rechnung/i.test(volltextKontext)) {
        befunde.push({
            stufe: "warnung",
            code: "BMF_2026_TYPCODE_389_VERWECHSLUNG",
            feld: "BT-3",
            zeile: inv.typcodeZeile,
            meldung: "Typcode 389 bezeichnet die umsatzsteuerliche Gutschrift (Abrechnung durch den Leistungsempfänger nach § 14 Abs. 2 S. 2 UStG), nicht die kaufmännische Rechnungskorrektur/Storno (381 oder 384).",
        });
    }
    const fehlerAnzahl = befunde.filter((b) => b.stufe === "fehler").length;
    const warnungAnzahl = befunde.filter((b) => b.stufe === "warnung").length;
    return {
        ok: fehlerAnzahl === 0,
        quelleTyp,
        syntax: inv.syntax,
        profilId: inv.profilId,
        rechnungsnummer: inv.rechnungsnummer,
        ausstellungsdatum: inv.ausstellungsdatum,
        typcode: inv.typcode,
        istBauOderAbschlagKontext,
        istSchlussrechnung,
        istKorrekturOderGutschrift,
        waehrung,
        summen: {
            bt106PositionenNettoCent: s.positionenNettoSummeCent,
            bt107NachlaesseCent: bt107,
            bt108ZuschlaegeCent: bt108,
            bt109SteuerbasisCent: s.steuerbasisSummeCent,
            bt110SteuerCent: s.steuerSummeCent,
            bt112BruttoCent: s.bruttoSummeCent,
            bt113VorausbezahltCent: bt113,
            bt115ZahlbetragCent: s.zahlbetragCent,
            zahlbetragDeutsch: s.zahlbetragCent !== null ? centsAlsDeutsch(s.zahlbetragCent, waehrung) : null,
            zahlbetragIso: s.zahlbetragCent !== null ? centsAlsIso(s.zahlbetragCent) : null,
        },
        positionenAnzahl: inv.positionen.length,
        anhaengeAnzahl: inv.anhaenge.length,
        fehlerAnzahl,
        warnungAnzahl,
        befunde,
    };
}
/** Fehler zuerst, dann Warnungen, dann Hinweise. Innerhalb einer Stufe bleibt die Reihenfolge der Prüfung. */
export function nachSchwere(befunde) {
    const rang = { fehler: 0, warnung: 1, hinweis: 2 };
    return [...befunde].sort((a, b) => rang[a.stufe] - rang[b.stufe]);
}
/** Die amtlichen Listen sind groß und kommen deshalb nach. Die Prüfseite holt sie vorab, damit sie auch ohne Netz prüfen kann. */
export const ladePflichtangaben = () => import("./pflichtangaben.js");
/** Ergänzt die Prüfung am XML-Baum: Aufbau, Pflichtangaben, Codelisten und Steueraufschlüsselung. */
async function mitPflichtangaben(ergebnis, root) {
    const { pruefePflichtangaben } = await ladePflichtangaben();
    const befunde = nachSchwere([...ergebnis.befunde, ...pruefePflichtangaben(root, ergebnis.profilId, new Map(ergebnis.befunde.map((b) => [b.code, b.stufe])))]);
    const zaehle = (stufe) => befunde.filter((b) => b.stufe === stufe).length;
    return { ...ergebnis, ok: zaehle("fehler") === 0, fehlerAnzahl: zaehle("fehler"), warnungAnzahl: zaehle("warnung"), befunde };
}
function emptyBmfError(quelleTyp, code, feld, zeile, meldung) {
    return {
        ok: false,
        quelleTyp,
        syntax: null,
        profilId: null,
        rechnungsnummer: null,
        ausstellungsdatum: null,
        typcode: null,
        istBauOderAbschlagKontext: false,
        istSchlussrechnung: false,
        istKorrekturOderGutschrift: false,
        waehrung: "EUR",
        summen: {
            bt106PositionenNettoCent: null,
            bt107NachlaesseCent: 0,
            bt108ZuschlaegeCent: 0,
            bt109SteuerbasisCent: null,
            bt110SteuerCent: null,
            bt112BruttoCent: null,
            bt113VorausbezahltCent: 0,
            bt115ZahlbetragCent: null,
            zahlbetragDeutsch: null,
            zahlbetragIso: null,
        },
        positionenAnzahl: 0,
        anhaengeAnzahl: 0,
        fehlerAnzahl: 1,
        warnungAnzahl: 0,
        befunde: [{ stufe: "fehler", code, feld, zeile, meldung }],
    };
}
/**
 * Der eine Prüfweg für jede Rechnung, ob als XML oder aus einem PDF: Rechenregeln und BMF-Vorgaben am gelesenen Modell,
 * danach Aufbau und Pflichtangaben am XML-Baum. `modell` ist null, wenn die Datei keine lesbare Rechnung ist.
 * Wer die Bytes übergibt statt eines Textes, bekommt auch falsch kodierte Zeichen gemeldet.
 */
export async function pruefeRechnungsXml(xml, quelleTyp = "XML", pdfAnhaenge = []) {
    let root;
    let modell;
    try {
        root = parseXmlDocument(typeof xml === "string" ? xml : xmlText(xml, true));
        modell = extractInvoiceModel(root);
    }
    catch (err) {
        const line = err instanceof XmlParseError ? err.line : 1;
        const code = err instanceof XmlParseError ? err.code : "XML_STRUKTUR_FEHLER";
        return { ergebnis: emptyBmfError(quelleTyp, code, "XML", line, err.message), modell: null };
    }
    return { ergebnis: await mitPflichtangaben(validateInvoiceAgainstBmf2026(modell, quelleTyp, pdfAnhaenge), root), modell };
}
/** Browser-Einstiegspunkt für XML (Text oder Bytes) oder hybriden PDF/A-3-Puffer. */
export async function checkBmf2026Erechnung(input) {
    let xmlContent = input.xml;
    let quelleTyp = "XML";
    let pdfAnhaenge = [];
    if (!xmlContent && input.pdfBytes) {
        quelleTyp = "PDF_HYBRID";
        const pdfInfo = await inspectPdfContainer(input.pdfBytes);
        if (!pdfInfo.istPdf) {
            return emptyBmfError(quelleTyp, "PDF_KEIN_GUELTIGES_DOKUMENT", "PDF", 1, "Die übergebene PDF-Datei besitzt keinen gültigen %PDF-Header.");
        }
        pdfAnhaenge = pdfInfo.anhaenge;
        const rechnungsAnhang = findeRechnungsXml(pdfInfo.anhaenge);
        if (!rechnungsAnhang) {
            const { code, feld, meldung } = ohneRechnungsXml(pdfInfo);
            return emptyBmfError(quelleTyp, code, feld, 1, meldung);
        }
        xmlContent = rechnungsAnhang.roh;
    }
    if (!xmlContent || !(typeof xmlContent === "string" ? xmlContent.trim() : xmlContent.length)) {
        throw new Error("Weder XML-Inhalt noch hybride PDF-Datei zum Prüfen übergeben.");
    }
    return (await pruefeRechnungsXml(xmlContent, quelleTyp, pdfAnhaenge)).ergebnis;
}
