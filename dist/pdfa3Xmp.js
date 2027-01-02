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
import { erwarteterZahlbetrag, extractInvoiceModel } from "./invoiceModel.js";
import { centsAlsDeutsch } from "./math.js";
import { RECHNUNGSNAMEN, findeRechnungsXml, inspectPdfContainer, ohneRechnungsXml } from "./pdfContainer.js";
import { XmlParseError, descendantsByLocal, parseXmlDocument } from "./xml.js";
const PDFAID_NS = "http://www.aiim.org/pdfa/ns/id/";
const PDFA_EXT_NS = "http://www.aiim.org/pdfa/ns/extension/";
const PDFA_SCHEMA_NS = "http://www.aiim.org/pdfa/ns/schema#";
const PDFA_PROP_NS = "http://www.aiim.org/pdfa/ns/property#";
const ZUGFERD_SCHEMAS = {
    "urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#": {
        name: "Factur-X 1.0, ZUGFeRD ab 2.1",
        erlaubteVersionen: ["1.0"],
    },
    "urn:zugferd:pdfa:CrossIndustryDocument:invoice:2p0#": {
        name: "ZUGFeRD 2.0",
        erlaubteVersionen: ["1.0", "2p0", "2.0"],
    },
    "urn:ferd:pdfa:CrossIndustryDocument:invoice:1p0#": {
        name: "ZUGFeRD 1.0",
        erlaubteVersionen: ["1.0", "1p0"],
    },
};
/** Im Profil XRECHNUNG steht die Fassung der XRechnung statt der des ZUGFeRD-Formats; so auch in den Beispielen des Herausgebers FeRD. */
const XRECHNUNG_VERSIONEN = ["1.2", "2.0", "2.1", "2.2", "2.3", "3.0"];
const VALID_CONFORMANCE_LEVELS = new Set([
    "MINIMUM",
    "BASIC WL",
    "BASIC",
    "COMFORT",
    "EN 16931",
    "EXTENDED",
    "XRECHNUNG",
]);
const REQUIRED_EXTENSION_PROPS = ["DocumentFileName", "DocumentType", "Version", "ConformanceLevel"];
function readRdfProperty(descriptions, localName, allowedNs) {
    for (const desc of descriptions) {
        for (const attr of desc.attrList) {
            if (attr.localName === localName && (!allowedNs || allowedNs.has(attr.ns))) {
                return { value: attr.value.trim(), ns: attr.ns, zeile: desc.line };
            }
        }
        for (const child of desc.children) {
            if (child.localName === localName && (!allowedNs || allowedNs.has(child.ns))) {
                return { value: child.text.trim(), ns: child.ns, zeile: child.line };
            }
        }
    }
    return { value: null, ns: null, zeile: descriptions[0]?.line ?? 1 };
}
function readNodeField(node, localName, expectedNs) {
    for (const attr of node.attrList) {
        if (attr.localName === localName && (!attr.ns || attr.ns === expectedNs)) {
            return attr.value.trim();
        }
    }
    for (const child of node.children) {
        if (child.localName === localName && (!child.ns || child.ns === expectedNs)) {
            return child.text.trim();
        }
    }
    return null;
}
export async function checkZugferdPdfa3Xmp(input) {
    const befunde = [];
    let wawi86919Betroffen = false;
    let xmpRaw = input.xmpXml ?? null;
    let embeddedXmlRaw = input.embeddedXml ?? null;
    let hatGtsPdfa1 = null;
    let hatAfArray = null;
    let dateinamenImPdf = [];
    let gewoehnlich = false; // PDF ohne Rechnungsdatei und ohne ZUGFeRD-Kennung: Regeln für hybride Rechnungen passen darauf nicht
    let verdeckt = false; // Geschützt oder unvollständig: Was dann nicht zu finden ist, muss nicht fehlen
    const eingabeTyp = input.pdfBytes ? "PDF" : "XMP_XML";
    if (input.pdfBytes) {
        const pdf = await inspectPdfContainer(input.pdfBytes);
        if (!pdf.istPdf) {
            return {
                ok: false,
                wawi86919Betroffen: false,
                eingabeTyp,
                pdfa: { part: null, conformance: null, hatGtsPdfa1: false, hatAfArray: false },
                zugferdXmp: {
                    erkanntesSchemaUri: null,
                    documentType: null,
                    documentFileName: null,
                    version: null,
                    conformanceLevel: null,
                    extensionSchemaDeklariert: false,
                    deklarierteProperties: [],
                },
                eingebettetesXml: {
                    vorhanden: false,
                    dateinamenImPdf: [],
                    rechnungsnummer: null,
                    typcode: null,
                    waehrung: null,
                    nettoCent: null,
                    bruttoCent: null,
                    zahlbetragCent: null,
                    xmlInhalt: null,
                },
                fehlerAnzahl: 1,
                warnungAnzahl: 0,
                befunde: [{ stufe: "fehler", code: "PDF_UNGUELTIG", feld: "PDF", zeile: 1, meldung: "Kein gültiger %PDF-Header in den übergebenen Bytes gefunden." }],
            };
        }
        hatGtsPdfa1 = pdf.hatGtsPdfa1;
        hatAfArray = pdf.hatAfArray;
        verdeckt = pdf.geschuetzt || pdf.unvollstaendig;
        dateinamenImPdf = pdf.anhaenge.map((a) => a.dateiname);
        for (const w of pdf.warnungen) {
            befunde.push({ stufe: "warnung", code: "PDF_STREAM_WARNUNG", feld: "PDF/Stream", zeile: 1, meldung: w });
        }
        if (!xmpRaw)
            xmpRaw = pdf.xmpXml;
        const xmlAnhang = findeRechnungsXml(pdf.anhaenge);
        gewoehnlich = !xmlAnhang && !embeddedXmlRaw && !/urn:(?:factur-x|zugferd|ferd):pdfa/.test(xmpRaw ?? "");
        if (!gewoehnlich && !pdf.unvollstaendig && !pdf.hatGtsPdfa1) {
            befunde.push({
                stufe: "warnung",
                code: "PDFA3_OUTPUT_INTENT_FEHLT",
                feld: "PDF/OutputIntents",
                zeile: 1,
                meldung: "PDF enthält keinen /GTS_PDFA1 OutputIntent für die Langzeitarchivierung nach ISO 19005-3.",
            });
        }
        if (!gewoehnlich && !pdf.unvollstaendig && !pdf.hatAfArray) {
            befunde.push({
                stufe: "warnung",
                code: "PDFA3_AF_EINTRAG_FEHLT",
                feld: "PDF/AF",
                zeile: 1,
                meldung: "Im PDF-Katalog fehlt das /AF-Array (Associated Files) für eingebettete PDF/A-3-Dateien.",
            });
        }
        if (xmlAnhang && pdf.unvollstaendig) {
            befunde.push({ stufe: "fehler", code: "PDFA3_UNVOLLSTAENDIG", feld: "PDF", zeile: 1, meldung: "Das PDF ist unvollständig oder beschädigt, die Rechnungsdaten darin sind aber lesbar. Laden Sie es noch einmal herunter oder fordern Sie es neu an." });
        }
        if (xmlAnhang && pdf.geschuetzt) {
            befunde.push({ stufe: "warnung", code: "PDFA3_VERSCHLUESSELT", feld: "PDF/Encrypt", zeile: 1, meldung: "Das PDF ist geschützt. PDF/A-3 lässt keine Verschlüsselung zu, speichern Sie es ohne Schutz." });
        }
        if (!xmlAnhang) {
            befunde.push({ stufe: "fehler", zeile: 1, ...ohneRechnungsXml(pdf) });
        }
        else if (!embeddedXmlRaw) {
            embeddedXmlRaw = xmlAnhang.inhaltUtf8;
            if (!xmlAnhang.afRelationship) {
                befunde.push({
                    stufe: "warnung",
                    code: "PDFA3_AF_RELATIONSHIP_FEHLT",
                    feld: "PDF/Filespec/AFRelationship",
                    zeile: 1,
                    meldung: `Eingebettete Datei "${xmlAnhang.dateiname}" besitzt kein /AFRelationship-Attribut (/Alternative, /Data oder /Source).`,
                });
            }
            if (!RECHNUNGSNAMEN.includes(xmlAnhang.dateiname)) {
                befunde.push({
                    stufe: "warnung",
                    code: "PDFA3_XML_DATEINAME",
                    feld: "PDF/EmbeddedFiles",
                    zeile: 1,
                    meldung: `Die Rechnung liegt als "${xmlAnhang.dateiname}" im PDF. Empfangsprogramme suchen nach factur-x.xml, xrechnung.xml oder zugferd-invoice.xml.`,
                });
            }
        }
    }
    // XMP parsen und auf PDF/A-3 prüfen
    let part = null;
    let conformance = null;
    let erkanntesSchemaUri = null;
    let documentType = null;
    let documentFileName = null;
    let version = null;
    let conformanceLevel = null;
    let extensionSchemaDeklariert = false;
    const deklarierteProperties = new Set();
    if (gewoehnlich || (verdeckt && !xmpRaw?.trim()))
        xmpRaw = null;
    else if (!xmpRaw || !xmpRaw.trim()) {
        befunde.push({
            stufe: "fehler",
            code: "PDFA3_XMP_FEHLT",
            feld: "XMP",
            zeile: 1,
            meldung: "Im Dokument fehlen die XMP-Metadaten vollständig; ZUGFeRD/Factur-X erfordert einen PDF/A-3-XMP-Stream.",
        });
    }
    else {
        let cleanXmp = xmpRaw;
        const endMeta = cleanXmp.indexOf("</x:xmpmeta>");
        if (endMeta >= 0) {
            const startMeta = cleanXmp.indexOf("<x:xmpmeta");
            if (startMeta >= 0)
                cleanXmp = cleanXmp.slice(startMeta, endMeta + "</x:xmpmeta>".length);
        }
        try {
            const xmpRoot = parseXmlDocument(cleanXmp);
            const descriptions = [
                ...(xmpRoot.localName === "Description" ? [xmpRoot] : []),
                ...descendantsByLocal(xmpRoot, "Description"),
            ];
            // 1. pdfaid:part & pdfaid:conformance
            const pdfaidSet = new Set([PDFAID_NS]);
            const partProp = readRdfProperty(descriptions, "part", pdfaidSet);
            const confProp = readRdfProperty(descriptions, "conformance", pdfaidSet);
            part = partProp.value;
            conformance = confProp.value;
            if (part !== "3") {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_PDFAID_UNGUELTIG",
                    feld: "pdfaid:part",
                    zeile: partProp.zeile,
                    meldung: `PDF/A-Teilkennung pdfaid:part ist "${part ?? "nicht gesetzt"}", erforderlich für hybride E-Rechnungen ist "3" (PDF/A-3 nach ISO 19005-3).`,
                });
            }
            if (!conformance || !["A", "B", "U"].includes(conformance.toUpperCase())) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_CONFORMANCE_UNGUELTIG",
                    feld: "pdfaid:conformance",
                    zeile: confProp.zeile,
                    meldung: `pdfaid:conformance ist "${conformance ?? "nicht gesetzt"}", erwartet wird A, B oder U.`,
                });
            }
            // 2. Factur-X / ZUGFeRD XMP-Eigenschaften lesen
            const zfUris = new Set(Object.keys(ZUGFERD_SCHEMAS));
            const dtProp = readRdfProperty(descriptions, "DocumentType", zfUris);
            const fnProp = readRdfProperty(descriptions, "DocumentFileName", zfUris);
            const verProp = readRdfProperty(descriptions, "Version", zfUris);
            const clProp = readRdfProperty(descriptions, "ConformanceLevel", zfUris);
            const fallbackDt = dtProp.value === null ? readRdfProperty(descriptions, "DocumentType") : dtProp;
            const fallbackFn = fnProp.value === null ? readRdfProperty(descriptions, "DocumentFileName") : fnProp;
            const fallbackVer = verProp.value === null ? readRdfProperty(descriptions, "Version") : verProp;
            const fallbackCl = clProp.value === null ? readRdfProperty(descriptions, "ConformanceLevel") : clProp;
            erkanntesSchemaUri = dtProp.ns ?? fnProp.ns ?? verProp.ns ?? clProp.ns ?? fallbackDt.ns ?? fallbackFn.ns;
            documentType = dtProp.value ?? fallbackDt.value;
            documentFileName = fnProp.value ?? fallbackFn.value;
            version = verProp.value ?? fallbackVer.value;
            conformanceLevel = clProp.value ?? fallbackCl.value;
            if (!erkanntesSchemaUri || !ZUGFERD_SCHEMAS[erkanntesSchemaUri]) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_NAMENSRAUM_FEHLT",
                    feld: "xmlns:fx / xmlns:zf",
                    zeile: descriptions[0]?.line ?? 1,
                    meldung: `Kein gültiger Factur-X/ZUGFeRD-XMP-Namensraum gefunden ("${erkanntesSchemaUri ?? "fehlt"}"). Erwartet wird z. B. "urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#".`,
                });
            }
            // Versionsangabe. Nur die fehlende oder leere Version ist der Fall aus dem JTL-Ticket WAWI-86919.
            const schemaSpec = erkanntesSchemaUri ? ZUGFERD_SCHEMAS[erkanntesSchemaUri] : undefined;
            const erlaubteVersionen = [...(schemaSpec?.erlaubteVersionen ?? []), ...(conformanceLevel === "XRECHNUNG" ? XRECHNUNG_VERSIONEN : [])];
            if (!version) {
                wawi86919Betroffen = true;
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_VERSION_FEHLT",
                    feld: "fx:Version / zf:Version",
                    zeile: fallbackVer.zeile,
                    meldung: "In den XMP-Metadaten fehlt die Version (fx:Version bzw. zf:Version) oder sie ist leer. Strenge Prüfprogramme lehnen die PDF deshalb ab. Bei JTL-Wawi ist das laut Hersteller ab 2.1.6 und 2.2.4 behoben (WAWI-90702).",
                });
            }
            else if (schemaSpec && !erlaubteVersionen.includes(version)) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_VERSION_UNGUELTIG",
                    feld: "fx:Version / zf:Version",
                    zeile: fallbackVer.zeile,
                    meldung: `Die Version "${version}" in den XMP-Metadaten passt nicht zu ${schemaSpec.name} (${erkanntesSchemaUri}). Zulässig ist: ${erlaubteVersionen.join(", ")}.`,
                });
            }
            if (documentType !== "INVOICE") {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_DOCUMENT_TYPE_UNGUELTIG",
                    feld: "fx:DocumentType",
                    zeile: fallbackDt.zeile,
                    meldung: `XMP DocumentType ist "${documentType ?? "nicht gesetzt"}", für Rechnungen gilt nur "INVOICE", auch bei Gutschriften und Korrekturen.`,
                });
            }
            if (!documentFileName) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_FILENAME_FEHLT",
                    feld: "fx:DocumentFileName",
                    zeile: fallbackFn.zeile,
                    meldung: "XMP DocumentFileName fehlt (z. B. factur-x.xml oder xrechnung.xml).",
                });
            }
            else if (input.pdfBytes && dateinamenImPdf.length > 0 && !dateinamenImPdf.includes(documentFileName)) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_FILENAME_WIDERSPRUCH",
                    feld: "fx:DocumentFileName",
                    zeile: fallbackFn.zeile,
                    meldung: `XMP DocumentFileName nennt "${documentFileName}", im PDF eingebettet ist jedoch: ${dateinamenImPdf.join(", ")}.`,
                });
            }
            if (!conformanceLevel || !VALID_CONFORMANCE_LEVELS.has(conformanceLevel)) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_CONFORMANCE_LEVEL_UNGUELTIG",
                    feld: "fx:ConformanceLevel",
                    zeile: fallbackCl.zeile,
                    meldung: `XMP ConformanceLevel ist "${conformanceLevel ?? "nicht gesetzt"}", erwartet wird einer der Werte: ${[...VALID_CONFORMANCE_LEVELS].join(", ")}.`,
                });
            }
            // Erweiterungsschema nach PDF/A-3 (pdfaExtension:schemas)
            const schemasNodes = descendantsByLocal(xmpRoot, "schemas").filter((n) => !n.ns || n.ns === PDFA_EXT_NS);
            for (const sn of schemasNodes) {
                for (const li of descendantsByLocal(sn, "li")) {
                    const nsUri = readNodeField(li, "namespaceURI", PDFA_SCHEMA_NS);
                    if (nsUri && (nsUri === erkanntesSchemaUri || Boolean(ZUGFERD_SCHEMAS[nsUri]))) {
                        extensionSchemaDeklariert = true;
                        for (const propNode of descendantsByLocal(li, "property")) {
                            for (const propLi of descendantsByLocal(propNode, "li")) {
                                const propName = readNodeField(propLi, "name", PDFA_PROP_NS);
                                if (propName)
                                    deklarierteProperties.add(propName);
                            }
                        }
                    }
                }
            }
            if (!extensionSchemaDeklariert) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_SCHEMA_FEHLT",
                    feld: "pdfaExtension:schemas",
                    zeile: descriptions[0]?.line ?? 1,
                    meldung: "In den XMP-Metadaten fehlt die Beschreibung der ZUGFeRD-Felder (pdfaExtension:schemas), die PDF/A-3 verlangt (ISO 19005-3).",
                });
            }
            else {
                const fehlendeProps = REQUIRED_EXTENSION_PROPS.filter((p) => !deklarierteProperties.has(p));
                if (fehlendeProps.length > 0) {
                    befunde.push({
                        stufe: "fehler",
                        code: "PDFA3_XMP_SCHEMA_UNVOLLSTAENDIG",
                        feld: "pdfaSchema:property",
                        zeile: descriptions[0]?.line ?? 1,
                        meldung: `In der Beschreibung der ZUGFeRD-Felder (pdfaExtension:schemas) fehlen: ${fehlendeProps.join(", ")}.`,
                    });
                }
            }
        }
        catch (err) {
            const line = err instanceof XmlParseError ? err.line : 1;
            if (!verdeckt)
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XMP_XML_DEFEKT",
                    feld: "XMP",
                    zeile: line,
                    meldung: `XMP-Metadaten sind kein wohlgeformtes XML: ${err.message}`,
                });
        }
    }
    // 4. Eingebettetes Rechnungs-XML prüfen und gegen XMP & erwartete Referenzbeträge abgleichen
    let rechnungsnummer = null;
    let typcode = null;
    let waehrung = null;
    let nettoCent = null;
    let bruttoCent = null;
    let zahlbetragCent = null;
    if (embeddedXmlRaw && embeddedXmlRaw.trim()) {
        try {
            const invRoot = parseXmlDocument(embeddedXmlRaw);
            const inv = extractInvoiceModel(invRoot);
            rechnungsnummer = inv.rechnungsnummer;
            typcode = inv.typcode;
            waehrung = inv.waehrung ?? "EUR";
            nettoCent = inv.summen.steuerbasisSummeCent;
            bruttoCent = inv.summen.bruttoSummeCent;
            zahlbetragCent = inv.summen.zahlbetragCent;
            const bt110 = inv.summen.steuerSummeCent ?? 0;
            const sollZahlbetrag = erwarteterZahlbetrag(inv.summen);
            if (nettoCent !== null && bruttoCent !== null && nettoCent + bt110 !== bruttoCent) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XML_BRUTTO_INKONSISTENT",
                    feld: "BT-109/BT-110/BT-112",
                    zeile: inv.summen.bruttoZeile,
                    meldung: `Im eingebetteten XML ergibt Steuerbasis (${centsAlsDeutsch(nettoCent, waehrung)}) plus Steuer (${centsAlsDeutsch(bt110, waehrung)}) nicht den Bruttobetrag (${centsAlsDeutsch(bruttoCent, waehrung)}).`,
                });
            }
            if (sollZahlbetrag !== null && zahlbetragCent !== null && sollZahlbetrag !== zahlbetragCent) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_XML_ZAHLBETRAG_INKONSISTENT",
                    feld: "BT-112/BT-113/BT-115",
                    zeile: inv.summen.zahlbetragZeile,
                    meldung: `Im eingebetteten XML stimmt Zahlbetrag BT-115 (${centsAlsDeutsch(zahlbetragCent, waehrung)}) nicht mit dem errechneten Betrag (${centsAlsDeutsch(sollZahlbetrag, waehrung)}) überein.`,
                });
            }
            if (input.erwartetNettoCent !== undefined && nettoCent !== null && input.erwartetNettoCent !== nettoCent) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_SUMMEN_ABWEICHUNG_NETTO",
                    feld: "BT-109",
                    zeile: inv.summen.steuerbasisZeile,
                    meldung: `Eingebetteter XML-Nettobetrag (${centsAlsDeutsch(nettoCent, waehrung)}) weicht vom erwarteten Nettobetrag (${centsAlsDeutsch(input.erwartetNettoCent, waehrung)}) ab.`,
                });
            }
            if (input.erwartetBruttoCent !== undefined && bruttoCent !== null && input.erwartetBruttoCent !== bruttoCent) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_SUMMEN_ABWEICHUNG_BRUTTO",
                    feld: "BT-112",
                    zeile: inv.summen.bruttoZeile,
                    meldung: `Eingebetteter XML-Bruttobetrag (${centsAlsDeutsch(bruttoCent, waehrung)}) weicht vom erwarteten Bruttobetrag (${centsAlsDeutsch(input.erwartetBruttoCent, waehrung)}) ab.`,
                });
            }
            if (input.erwartetZahlbetragCent !== undefined && zahlbetragCent !== null && input.erwartetZahlbetragCent !== zahlbetragCent) {
                befunde.push({
                    stufe: "fehler",
                    code: "PDFA3_SUMMEN_ABWEICHUNG_ZAHLBETRAG",
                    feld: "BT-115",
                    zeile: inv.summen.zahlbetragZeile,
                    meldung: `Eingebetteter XML-Zahlbetrag (${centsAlsDeutsch(zahlbetragCent, waehrung)}) weicht vom erwarteten Zahlbetrag (${centsAlsDeutsch(input.erwartetZahlbetragCent, waehrung)}) ab.`,
                });
            }
        }
        catch (err) {
            // Altformat und Kurzprofile sind lesbar, aber keine E-Rechnung: dieselbe Aussage wie in der Rechnungsprüfung
            const altformat = err instanceof XmlParseError && err.code.endsWith("_KEINE_ERECHNUNG");
            befunde.push({
                stufe: "fehler",
                code: altformat ? err.code : "PDFA3_EMBEDDED_XML_DEFEKT",
                feld: "XML",
                zeile: err instanceof XmlParseError ? err.line : 1,
                meldung: altformat ? err.message : `Eingebettetes Rechnungs-XML konnte nicht gelesen werden: ${err.message}`,
            });
        }
    }
    const fehlerAnzahl = befunde.filter((b) => b.stufe === "fehler").length;
    const warnungAnzahl = befunde.filter((b) => b.stufe === "warnung").length;
    return {
        ok: fehlerAnzahl === 0,
        wawi86919Betroffen,
        eingabeTyp,
        pdfa: {
            part,
            conformance,
            hatGtsPdfa1,
            hatAfArray,
        },
        zugferdXmp: {
            erkanntesSchemaUri,
            documentType,
            documentFileName,
            version,
            conformanceLevel,
            extensionSchemaDeklariert,
            deklarierteProperties: [...deklarierteProperties],
        },
        eingebettetesXml: {
            vorhanden: Boolean(embeddedXmlRaw && embeddedXmlRaw.trim()),
            dateinamenImPdf,
            rechnungsnummer,
            typcode,
            waehrung,
            nettoCent,
            bruttoCent,
            zahlbetragCent,
            xmlInhalt: embeddedXmlRaw,
        },
        fehlerAnzahl,
        warnungAnzahl,
        befunde,
    };
}
