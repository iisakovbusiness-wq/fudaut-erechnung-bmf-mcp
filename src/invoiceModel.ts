/**
 * Kanonisches EN-16931-Rechnungsmodell für UBL 2.1 (Invoice & CreditNote) und UN/CEFACT CII (CrossIndustryInvoice).
 * Extrahiert alle Geschäftsbegriffe (BT/BG) samt Zeilennummern und Festkomma-Werten.
 */

import { SCALE, parseXmlAmount, parseXmlScaled, prozentAufCent } from "./math.js";
import { type XmlNode, XmlParseError, childByLocal, childrenByLocal, ohneRand, pathByLocal, textAtPath } from "./xml.js";

export type InvoiceSyntax = "UBL_INVOICE" | "UBL_CREDIT_NOTE" | "CII";

export interface AllowanceChargeEntry {
  istZuschlag: boolean;
  /** Fracht und Verpackung aus SpecifiedLogisticsServiceCharge, nur in ZUGFeRD EXTENDED. */
  fracht?: true;
  betragCent: number;
  betragScaled: bigint;
  betragRaw: string;
  basisBetragCent: number | null;
  prozentScaled: bigint | null;
  grund: string | null;
  steuerKategorie: string | null;
  steuersatzScaled: bigint | null;
  zeile: number;
}

export interface InvoiceLineEntry {
  id: string;
  zeile: number;
  name: string | null; // BT-153
  beschreibung: string | null; // BT-154
  mengeScaled: bigint | null; // BT-129
  mengeRaw: string | null;
  einheit: string | null; // BT-130
  einzelpreisNettoScaled: bigint | null; // BT-146
  einzelpreisRaw: string | null;
  basismengeScaled: bigint; // BT-149 (Standard 1)
  zeilenNettoCent: number | null; // BT-131
  zeilenNettoScaled: bigint | null;
  zeilenNettoRaw: string | null;
  zeilenNettoZeile: number;
  nachlaesse: AllowanceChargeEntry[]; // BG-27
  zuschlaege: AllowanceChargeEntry[]; // BG-28
  steuerKategorie: string | null; // BT-151
  steuersatzScaled: bigint | null; // BT-152
}

export interface TaxSubtotalEntry {
  kategorie: string | null; // BT-118
  satzScaled: bigint | null; // BT-119
  satzRaw: string | null;
  basisCent: number | null; // BT-116
  basisScaled: bigint | null;
  steuerCent: number | null; // BT-117
  steuerScaled: bigint | null;
  befreiungsgrund: string | null; // BT-120
  zeile: number;
}

export interface NoteEntry {
  subjectCode: string | null;
  text: string;
  zeile: number;
}

export interface PrecedingInvoiceEntry {
  nummer: string;
  datum: string | null;
  zeile: number;
}

export interface AttachmentEntry {
  id: string | null;
  typcode: string | null; // z. B. 916 (begründende Unterlage) oder 50 / 130
  beschreibung: string | null;
  dateiname: string | null;
  mimeCode: string | null;
  hatEingebettetesObjekt: boolean;
  decodierteBytes?: number | null;
  base64Gueltig?: boolean | null;
  xmlPfad?: string;
  uri: string | null;
  zeile: number;
}

export interface MonetaryTotals {
  fremd?: {summe:number;fehler:{zeile:number;regel:string}[]} | null;
  positionenNettoSummeCent: number | null; // BT-106
  positionenNettoZeile: number;
  nachlaesseSummeCent: number | null; // BT-107
  nachlaesseZeile: number;
  zuschlaegeSummeCent: number | null; // BT-108
  zuschlaegeZeile: number;
  steuerbasisSummeCent: number | null; // BT-109
  steuerbasisZeile: number;
  steuerSummeCent: number | null; // BT-110
  steuerSummeZeile: number;
  bruttoSummeCent: number | null; // BT-112
  bruttoZeile: number;
  vorausbezahltCent: number | null; // BT-113
  vorausbezahltZeile: number;
  rundungsbetragCent: number | null; // BT-114
  rundungZeile: number;
  zahlbetragCent: number | null; // BT-115
  zahlbetragZeile: number;
  ungueltigeZahlenfelder: Array<{ feld: string; wert: string; zeile: number }>;
}

/**
 * Um wie viele Cent eine Summe von der Rechnung abweichen darf. Nur das Profil ZUGFeRD EXTENDED lässt etwas zu, einen Cent je Posten
 * (BR-FXEXT-CO-10 bis CO-13 und CO-15). In EN 16931 und XRechnung ist alles 0.
 */
export interface Spielraum { positionen: number; nachlaesse: number; zuschlaege: number; gesamt: number }
const KEIN_SPIELRAUM: Spielraum = { positionen: 0, nachlaesse: 0, zuschlaege: 0, gesamt: 0 };

export interface NormalizedInvoice {
  syntax: InvoiceSyntax;
  wurzelZeile: number;
  profilId: string | null; // BT-24
  geschaeftsprozessId: string | null; // BT-23
  rechnungsnummer: string | null; // BT-1
  ausstellungsdatum: string | null; // BT-2
  typcode: string | null; // BT-3
  typcodeZeile: number;
  waehrung: string | null; // BT-5
  kaeuferreferenz: string | null; // BT-10
  lieferdatum: string | null; // BT-72
  abrechnungszeitraumVon: string | null; // BT-73
  abrechnungszeitraumBis: string | null; // BT-74
  // EN 16931 unterscheidet den Handelsnamen vom vollständigen Namen.
  // Nur Existenzmerkmale, keine Adressen oder Kontaktdaten im Bericht.
  kopf: {
    /** Ob es die Gruppe mit den Rechnungssummen (BG-22) überhaupt gibt. */
    summen:boolean;
    /** Nur CII: Das Rechnungsdatum trägt format="102", ist aber anders geschrieben. */
    datumFalschGeschrieben:boolean;
    verkaeuferSchemaFehlt:boolean;
    kaeuferSchemaFehlt:boolean;
    verkaeuferAdresse:boolean;
    kaeuferAdresse:boolean;
    zahlung:boolean;
    /** Fehlende Angaben zum Ansprechpartner: alles, weil die Gruppe BG-6 fehlt, oder einzelne Felder (BT-41 bis BT-43) */
    kontaktFehlt:readonly ("gruppe"|"name"|"telefon"|"email")[];
    ungueltigeUblBelege:number[];
  };
  verkaeuferName: string | null;
  verkaeuferUstId: string | null; // BT-31
  verkaeuferSteuernummer: string | null; // BT-32
  verkaeuferLand: string | null; // BT-40
  steuervertreterUstId: string | null; // BT-63
  /** Ein Feld für die Nummer steht da, ist aber leer: Das zählt für die amtliche Regel, nicht für § 14 UStG. */
  verkaeuferSteuernummerLeer: boolean;
  kaeuferName: string | null;
  kaeuferUstId: string | null; // BT-48
  notizen: NoteEntry[]; // BT-22
  vorherigeRechnungen: PrecedingInvoiceEntry[]; // BG-3 / BT-25
  anhaenge: AttachmentEntry[]; // BG-24
  dokumentNachlaesse: AllowanceChargeEntry[]; // BG-20
  dokumentZuschlaege: AllowanceChargeEntry[]; // BG-21
  steuerAufschluesselung: TaxSubtotalEntry[]; // BG-23
  positionen: InvoiceLineEntry[]; // BG-25
  summen: MonetaryTotals; // BG-22
  spielraum: Spielraum;
}

function berechneBase64Groesse(rawText: string | null | undefined): {
  hatInhalt: boolean;
  bytes: number | null;
  gueltig: boolean | null;
} {
  if (rawText === null || rawText === undefined) {
    return { hatInhalt: false, bytes: null, gueltig: null };
  }
  const clean = rawText.replace(/\s+/g, "");
  if (clean.length === 0) {
    return { hatInhalt: false, bytes: 0, gueltig: false };
  }
  if (clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
    return { hatInhalt: true, bytes: null, gueltig: false };
  }
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const bytes = Math.max(0, (clean.length * 3) / 4 - pad);
  return { hatInhalt: bytes > 0, bytes, gueltig: bytes > 0 };
}

function normalisiereDatum(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = ohneRand(raw);
  if (/^\d{8}$/.test(t)) {
    return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  }
  return t || null;
}

function leseBetragFeld(
  knoten: XmlNode | undefined,
  feldName: string,
  ungueltige: Array<{ feld: string; wert: string; zeile: number }>,
): { cents: number | null; scaled: bigint | null; zeile: number } {
  if (!knoten) return { cents: null, scaled: null, zeile: 1 };
  const parsed = parseXmlAmount(knoten.text);
  if (!parsed) {
    ungueltige.push({ feld: feldName, wert: knoten.text, zeile: knoten.line });
    return { cents: null, scaled: null, zeile: knoten.line };
  }
  return { cents: parsed.cents, scaled: parsed.scaled, zeile: knoten.line };
}

function parseUblAllowanceCharges(
  parent: XmlNode,
  ungueltige: Array<{ feld: string; wert: string; zeile: number }>,
  kontext: string,
): { nachlaesse: AllowanceChargeEntry[]; zuschlaege: AllowanceChargeEntry[] } {
  const nachlaesse: AllowanceChargeEntry[] = [];
  const zuschlaege: AllowanceChargeEntry[] = [];
  for (const ac of childrenByLocal(parent, "AllowanceCharge")) {
    const indTxt = textAtPath(ac, "ChargeIndicator") ?? "";
    if (!/^(?:true|false|1|0)$/.test(indTxt)) continue; // weder Nachlass noch Zuschlag, das meldet der Aufbau
    const istZuschlag = indTxt === "true" || indTxt === "1";
    const amtNode = childByLocal(ac, "Amount");
    const amt = leseBetragFeld(amtNode, `${kontext}/Amount`, ungueltige);
    const baseNode = childByLocal(ac, "BaseAmount");
    const base = baseNode ? leseBetragFeld(baseNode, `${kontext}/BaseAmount`, ungueltige).cents : null;
    const pctTxt = textAtPath(ac, "MultiplierFactorNumeric");
    const pct = pctTxt !== null ? parseXmlScaled(pctTxt) : null;
    const taxCat = childByLocal(ac, "TaxCategory");
    const steuerKategorie = textAtPath(taxCat, "ID");
    const satzTxt = textAtPath(taxCat, "Percent");
    const steuersatzScaled = satzTxt !== null ? parseXmlScaled(satzTxt) : null;
    const entry: AllowanceChargeEntry = {
      istZuschlag,
      betragCent: amt.cents ?? 0,
      betragScaled: amt.scaled ?? BigInt(0),
      betragRaw: amtNode?.text ?? "",
      basisBetragCent: base,
      prozentScaled: pct,
      grund: textAtPath(ac, "AllowanceChargeReason"),
      steuerKategorie,
      steuersatzScaled,
      zeile: ac.line,
    };
    if (istZuschlag) zuschlaege.push(entry);
    else nachlaesse.push(entry);
  }
  return { nachlaesse, zuschlaege };
}

function parseCiiAllowanceCharges(
  parent: XmlNode | undefined,
  ungueltige: Array<{ feld: string; wert: string; zeile: number }>,
  kontext: string,
  extended: boolean,
): { nachlaesse: AllowanceChargeEntry[]; zuschlaege: AllowanceChargeEntry[] } {
  const nachlaesse: AllowanceChargeEntry[] = [];
  const zuschlaege: AllowanceChargeEntry[] = [];
  if (!parent) return { nachlaesse, zuschlaege };
  for (const ac of childrenByLocal(parent, "SpecifiedTradeAllowanceCharge")) {
    const indTxt = textAtPath(ac, "ChargeIndicator", "Indicator") ?? "";
    if (!/^(?:true|false|1|0)$/.test(indTxt)) continue; // weder Nachlass noch Zuschlag, das meldet CII-SR-463
    const istZuschlag = indTxt === "true" || indTxt === "1";
    const amtNode = childByLocal(ac, "ActualAmount");
    const amt = leseBetragFeld(amtNode, `${kontext}/ActualAmount`, ungueltige);
    const baseNode = childByLocal(ac, "BasisAmount");
    const base = baseNode ? leseBetragFeld(baseNode, `${kontext}/BasisAmount`, ungueltige).cents : null;
    const pctTxt = textAtPath(ac, "CalculationPercent");
    const pct = pctTxt !== null ? parseXmlScaled(pctTxt) : null;
    const taxCat = childByLocal(ac, "CategoryTradeTax");
    const steuerKategorie = textAtPath(taxCat, "CategoryCode");
    const satzTxt = textAtPath(taxCat, "RateApplicablePercent");
    const steuersatzScaled = satzTxt !== null ? parseXmlScaled(satzTxt) : null;
    const entry: AllowanceChargeEntry = {
      istZuschlag,
      betragCent: amt.cents ?? 0,
      betragScaled: amt.scaled ?? BigInt(0),
      betragRaw: amtNode?.text ?? "",
      basisBetragCent: base,
      prozentScaled: pct,
      grund: textAtPath(ac, "Reason"),
      steuerKategorie,
      steuersatzScaled,
      zeile: ac.line,
    };
    if (istZuschlag) zuschlaege.push(entry);
    else nachlaesse.push(entry);
  }
  // Fracht und Verpackung stehen in ZUGFeRD EXTENDED als eigene Gruppe und zählen nur dort zur Summe der Zuschläge (BT-108).
  for (const sc of extended ? childrenByLocal(parent, "SpecifiedLogisticsServiceCharge") : []) {
    const amtNode = childByLocal(sc, "AppliedAmount"), taxCat = childByLocal(sc, "AppliedTradeTax");
    const amt = leseBetragFeld(amtNode, `${kontext}/AppliedAmount`, ungueltige);
    zuschlaege.push({
      istZuschlag: true, betragCent: amt.cents ?? 0, betragScaled: amt.scaled ?? BigInt(0), betragRaw: amtNode?.text ?? "", basisBetragCent: null, prozentScaled: null,
      fracht: true, grund: textAtPath(sc, "Description"), steuerKategorie: textAtPath(taxCat, "CategoryCode"), steuersatzScaled: parseXmlScaled(textAtPath(taxCat, "RateApplicablePercent") ?? ""), zeile: sc.line,
    });
  }
  return { nachlaesse, zuschlaege };
}

// BR-DEX-09 bis BR-DEX-14. Nur die UBL-Extension verwendet diese
// Elementgruppe für Fremdforderungen. Im Kernmodell sind dies keine
// weiteren Abschlagszahlungen.
function fremdforderungen(root: XmlNode, waehrung:string|null) {
  const typ=textAtPath(root,"CustomizationID")??"";
  if(root.localName!=="Invoice"||!/^urn:cen\.eu:en16931:2017#compliant#urn:xeinkauf\.de:kosit:xrechnung_(3\.\d+)#conformant#urn:xeinkauf\.de:kosit:extension:xrechnung_\1$/.test(typ))return null;
  let summe=0;
  const fehler:{zeile:number;regel:string}[]=[];
  for(const g of childrenByLocal(root,"PrepaidPayment")){
    const felder=childrenByLocal(g,"PaidAmount");
    const f=felder[0];
    const wert=parseXmlAmount(f?.text);
    if(childrenByLocal(g,"ID").length!==1 || childrenByLocal(g,"InstructionID").length!==1
      || !textAtPath(g,"ID") || !textAtPath(g,"InstructionID")
      || (f?.text.split(".")[1]?.length??0)>2
      || felder.length!==1 || !wert || wert.hatMehrAlsZweiNachkommastellen
      || !Number.isSafeInteger(wert.cents) || !Number.isSafeInteger(summe+wert.cents)
      || !waehrung || f?.attrs.currencyID!==waehrung) {
      fehler.push({ zeile:g.line, regel: !textAtPath(g,"ID") ? "BR-DEX-10" : !textAtPath(g,"InstructionID") ? "BR-DEX-12" : !f?.text ? "BR-DEX-11"
        : !wert ? "cvc-datatype-valid" : f.attrs.currencyID!==waehrung ? "BR-DEX-14" : wert.hatMehrAlsZweiNachkommastellen || (f.text.split(".")[1]?.length??0)>2 ? "BR-DEX-13" : "cvc-complex-type" });
      continue;
    }
    summe+=wert.cents;
  }
  return {summe,fehler};
}

/** ZUGFeRD EXTENDED: Beträge, die der Verkäufer für Dritte einzieht (BT-179), kommen zum Zahlbetrag dazu (BR-FXEXT-CO-16). */
function betraegeFuerDritte(settlement: XmlNode | undefined, ungueltige: Array<{ feld: string; wert: string; zeile: number }>): MonetaryTotals["fremd"] {
  const gruppen = childrenByLocal(settlement, "SpecifiedFinancialAdjustment");
  return gruppen.length ? { summe: gruppen.reduce((a, g) => a + (leseBetragFeld(childByLocal(g, "ActualAmount"), "BT-179 (ActualAmount)", ungueltige).cents ?? 0), 0), fehler: [] } : null;
}

/** BR-CO-16 im Kern, BR-DEX-09 bei der XRechnung-Extension. Keine
 * Teilrechnung aus beschädigten oder nicht lesbaren Fremdforderungen. */
export function erwarteterZahlbetrag(s:MonetaryTotals) {
  if(s.bruttoSummeCent===null || s.fremd?.fehler.length)return null;
  return s.bruttoSummeCent-(s.vorausbezahltCent??0)+(s.rundungsbetragCent??0)+(s.fremd?.summe??0);
}
/** Fehlt ein Beteiligter ganz, ist das der Befund, nicht jede einzelne Angabe darin. */
const ohneInhalt = (beteiligter: XmlNode | undefined) => !beteiligter?.children.length;
/** In UBL fragt BR-62 nur, ob das Attribut da ist; ein leeres meldet die Codeliste. */
function ohneSchema(node:XmlNode|undefined, leerGilt=false) {
  return !!node?.text&&(leerGilt ? node.attrs.schemeID===undefined : !ohneRand(node.attrs.schemeID ?? ""));
}

function extractUbl(root: XmlNode, isCreditNote: boolean): NormalizedInvoice {
  const ungueltige: Array<{ feld: string; wert: string; zeile: number }> = [];
  const typNode = childByLocal(root, isCreditNote ? "CreditNoteTypeCode" : "InvoiceTypeCode") ?? childByLocal(root, "InvoiceTypeCode");
  const typcode = typNode?.text || null;
  const waehrung = textAtPath(root, "DocumentCurrencyCode");

  const notizen: NoteEntry[] = childrenByLocal(root, "Note").map((n) => ({
    subjectCode: n.attrs["languageID"] ?? null,
    text: n.text,
    zeile: n.line,
  }));

  const vorherigeRechnungen: PrecedingInvoiceEntry[] = [];
  for (const br of childrenByLocal(root, "BillingReference")) {
    const ref = childByLocal(br, "InvoiceDocumentReference");
    const nummer = textAtPath(ref, "ID");
    if (nummer) {
      vorherigeRechnungen.push({
        nummer,
        datum: normalisiereDatum(textAtPath(ref, "IssueDate")),
        zeile: ref?.line ?? br.line,
      });
    }
  }

  const anhaenge: AttachmentEntry[] = [];
  const ublDocRefs = [
    ...childrenByLocal(root, "AdditionalDocumentReference"),
    ...childrenByLocal(root, isCreditNote ? "CreditNoteLine" : "InvoiceLine").flatMap((ln) => [
      ...childrenByLocal(ln, "DocumentReference"),
      ...childrenByLocal(ln, "AdditionalDocumentReference"),
    ]),
  ];
  for (const adr of ublDocRefs) {
    const dokumentTyp=textAtPath(adr,"DocumentTypeCode");
    if(dokumentTyp==="130" || (isCreditNote&&dokumentTyp==="50"))continue;
    const att = childByLocal(adr, "Attachment");
    const bin = childByLocal(att, "EmbeddedDocumentBinaryObject") ?? childByLocal(adr, "EmbeddedDocumentBinaryObject");
    const extUri = textAtPath(att, "ExternalReference", "URI") ?? textAtPath(adr, "URI");
    const b64 = bin ? berechneBase64Groesse(bin.text) : { hatInhalt: false, bytes: null, gueltig: null };
    anhaenge.push({
      id: textAtPath(adr, "ID"),
      typcode: textAtPath(adr, "DocumentTypeCode"),
      beschreibung: textAtPath(adr, "DocumentDescription"),
      dateiname: bin?.attrs["filename"] ?? bin?.attrs["uri"] ?? null,
      mimeCode: bin?.attrs["mimeCode"] ?? bin?.attrs["format"] ?? null,
      hatEingebettetesObjekt: b64.hatInhalt,
      decodierteBytes: b64.bytes,
      base64Gueltig: b64.gueltig,
      xmlPfad: bin
        ? `cac:${adr.localName} / cbc:EmbeddedDocumentBinaryObject`
        : `cac:${adr.localName}`,
      uri: extUri,
      zeile: adr.line,
    });
  }

  // Verkäufer & Käufer
  const sellerParty = pathByLocal(root, "AccountingSupplierParty", "Party");
  const firma = (party: XmlNode | undefined) => childrenByLocal(party, "PartyLegalEntity").map((p) => textAtPath(p, "RegistrationName")).find((n) => n) ?? null;
  const verkaeuferName = firma(sellerParty);
  const kontakt = childByLocal(sellerParty,"Contact");
  const ungueltigeUblBelege = childrenByLocal(root,"AdditionalDocumentReference").filter(ref=>{
    // UBL-SR-43 gilt im Kopf. Ohne Objekttyp 130 (bei Gutschriften
    // auch 50) muss die normale Unterlage ohne Typ und ID-Schema stehen.
    const typ=textAtPath(ref,"DocumentTypeCode");
    if (typ==="130" || (isCreditNote && typ==="50"))return false;
    return !!childByLocal(ref,"DocumentTypeCode") || childByLocal(ref,"ID")?.attrs["schemeID"] !== undefined;
  }).map(ref=>ref.line);
  let verkaeuferUstId: string | null = null;
  let verkaeuferSteuernummer: string | null = null;
  for (const ts of childrenByLocal(sellerParty, "PartyTaxScheme")) {
    const cid = textAtPath(ts, "CompanyID");
    const scheme = textAtPath(ts, "TaxScheme", "ID");
    if (cid) {
      if (scheme === "VAT" || /^[A-Z]{2}/i.test(cid)) verkaeuferUstId = cid;
      else verkaeuferSteuernummer = cid;
    }
  }

  const buyerParty = pathByLocal(root, "AccountingCustomerParty", "Party");
  const kaeuferName = firma(buyerParty);
  const kaeuferUstId = textAtPath(buyerParty, "PartyTaxScheme", "CompanyID");

  // Lieferung & Abrechnungszeitraum
  const lieferdatum = normalisiereDatum(textAtPath(root, "Delivery", "ActualDeliveryDate"));
  const invPeriod = childByLocal(root, "InvoicePeriod") ?? pathByLocal(root, "Delivery", "InvoicePeriod");
  const abrechnungszeitraumVon = normalisiereDatum(textAtPath(invPeriod, "StartDate"));
  const abrechnungszeitraumBis = normalisiereDatum(textAtPath(invPeriod, "EndDate"));

  const docAc = parseUblAllowanceCharges(root, ungueltige, "BG-20/BG-21");

  // Steueraufschlüsselung (BG-23) + BT-110 in Dokumentwährung
  const taxTotals = childrenByLocal(root, "TaxTotal");
  let primaryTaxTotal = taxTotals[0];
  if (waehrung && taxTotals.length > 1) {
    const matching = taxTotals.find((tt) => childByLocal(tt, "TaxAmount")?.attrs["currencyID"] === waehrung);
    if (matching) primaryTaxTotal = matching;
  }
  const bt110Node = childByLocal(primaryTaxTotal, "TaxAmount");
  const bt110 = leseBetragFeld(bt110Node, "BT-110 (TaxAmount)", ungueltige);

  const steuerAufschluesselung: TaxSubtotalEntry[] = [];
  for (const st of childrenByLocal(primaryTaxTotal, "TaxSubtotal")) {
    const basis = leseBetragFeld(childByLocal(st, "TaxableAmount"), "BT-116 (TaxableAmount)", ungueltige);
    const steuer = leseBetragFeld(childByLocal(st, "TaxAmount"), "BT-117 (Subtotal TaxAmount)", ungueltige);
    const cat = childByLocal(st, "TaxCategory");
    const satzRaw = textAtPath(cat, "Percent");
    steuerAufschluesselung.push({
      kategorie: textAtPath(cat, "ID"),
      satzScaled: satzRaw !== null ? parseXmlScaled(satzRaw) : null,
      satzRaw,
      basisCent: basis.cents,
      basisScaled: basis.scaled,
      steuerCent: steuer.cents,
      steuerScaled: steuer.scaled,
      befreiungsgrund: textAtPath(cat, "TaxExemptionReason"),
      zeile: st.line,
    });
  }

  // Summen (BG-22)
  const lmt = childByLocal(root, "LegalMonetaryTotal");
  const bt106 = leseBetragFeld(childByLocal(lmt, "LineExtensionAmount"), "BT-106 (LineExtensionAmount)", ungueltige);
  const bt107 = leseBetragFeld(childByLocal(lmt, "AllowanceTotalAmount"), "BT-107 (AllowanceTotalAmount)", ungueltige);
  const bt108 = leseBetragFeld(childByLocal(lmt, "ChargeTotalAmount"), "BT-108 (ChargeTotalAmount)", ungueltige);
  const bt109 = leseBetragFeld(childByLocal(lmt, "TaxExclusiveAmount"), "BT-109 (TaxExclusiveAmount)", ungueltige);
  const bt112 = leseBetragFeld(childByLocal(lmt, "TaxInclusiveAmount"), "BT-112 (TaxInclusiveAmount)", ungueltige);
  const bt113 = leseBetragFeld(childByLocal(lmt, "PrepaidAmount"), "BT-113 (PrepaidAmount)", ungueltige);
  const bt114 = leseBetragFeld(childByLocal(lmt, "PayableRoundingAmount"), "BT-114 (PayableRoundingAmount)", ungueltige);
  const bt115 = leseBetragFeld(childByLocal(lmt, "PayableAmount"), "BT-115 (PayableAmount)", ungueltige);

  // Positionen (BG-25)
  const lineTag = isCreditNote ? "CreditNoteLine" : "InvoiceLine";
  const lineNodes = childrenByLocal(root, lineTag);
  const positionen: InvoiceLineEntry[] = lineNodes.map((ln, idx) => {
    const qtyNode = childByLocal(ln, isCreditNote ? "CreditedQuantity" : "InvoicedQuantity") ?? childByLocal(ln, "InvoicedQuantity");
    const mengeRaw = qtyNode?.text ?? null;
    const mengeScaled = mengeRaw !== null ? parseXmlScaled(mengeRaw) : null;
    if (mengeRaw !== null && mengeScaled === null) {
      ungueltige.push({ feld: `Position ${idx + 1} Menge (BT-129)`, wert: mengeRaw, zeile: qtyNode?.line ?? ln.line });
    }
    const lineNetNode = childByLocal(ln, "LineExtensionAmount");
    const lineNet = leseBetragFeld(lineNetNode, `Position ${idx + 1} BT-131`, ungueltige);
    const lineAc = parseUblAllowanceCharges(ln, ungueltige, `Position ${idx + 1} BG-27/BG-28`);
    const item = childByLocal(ln, "Item");
    const taxCat = childByLocal(item, "ClassifiedTaxCategory");
    const satzTxt = textAtPath(taxCat, "Percent");
    const price = childByLocal(ln, "Price");
    const priceAmtNode = childByLocal(price, "PriceAmount");
    const einzelpreisRaw = priceAmtNode?.text ?? null;
    const einzelpreisNettoScaled = einzelpreisRaw !== null ? parseXmlScaled(einzelpreisRaw) : null;
    if (einzelpreisRaw !== null && einzelpreisNettoScaled === null) {
      ungueltige.push({ feld: `Position ${idx + 1} Einzelpreis (BT-146)`, wert: einzelpreisRaw, zeile: priceAmtNode?.line ?? ln.line });
    }
    const baseQtyRaw = textAtPath(price, "BaseQuantity");
    const basismengeScaled = (baseQtyRaw !== null ? parseXmlScaled(baseQtyRaw) : null) ?? SCALE;

    return {
      id: textAtPath(ln, "ID") ?? String(idx + 1),
      zeile: ln.line,
      name: textAtPath(item, "Name"),
      beschreibung: textAtPath(item, "Description"),
      mengeScaled,
      mengeRaw,
      einheit: qtyNode?.attrs["unitCode"] ?? null,
      einzelpreisNettoScaled,
      einzelpreisRaw,
      basismengeScaled: basismengeScaled === BigInt(0) ? SCALE : basismengeScaled,
      zeilenNettoCent: lineNet.cents,
      zeilenNettoScaled: lineNet.scaled,
      zeilenNettoRaw: lineNetNode?.text ?? null,
      zeilenNettoZeile: lineNet.zeile,
      nachlaesse: lineAc.nachlaesse,
      zuschlaege: lineAc.zuschlaege,
      steuerKategorie: textAtPath(taxCat, "ID"),
      steuersatzScaled: satzTxt !== null ? parseXmlScaled(satzTxt) : null,
    };
  });

  return {
    syntax: isCreditNote ? "UBL_CREDIT_NOTE" : "UBL_INVOICE",
    kopf: {
      summen:!!childByLocal(root,"LegalMonetaryTotal"),
      datumFalschGeschrieben:false,
      verkaeuferSchemaFehlt:ohneSchema(childByLocal(sellerParty,"EndpointID"),true),
      kaeuferSchemaFehlt:ohneSchema(childByLocal(buyerParty,"EndpointID"),true),
      verkaeuferAdresse: ohneInhalt(sellerParty) || !!textAtPath(sellerParty,"EndpointID"),
      kaeuferAdresse: ohneInhalt(buyerParty) || !!textAtPath(buyerParty,"EndpointID"),
      zahlung: !!childByLocal(root,"PaymentMeans"),
      kontaktFehlt: !kontakt ? ["gruppe"] : ([["name","Name"],["telefon","Telephone"],["email","ElectronicMail"]] as const).filter(([,k])=>!textAtPath(kontakt,k)).map(([was])=>was),
      ungueltigeUblBelege,
    },
    wurzelZeile: root.line,
    profilId: textAtPath(root, "CustomizationID"),
    geschaeftsprozessId: textAtPath(root, "ProfileID"),
    rechnungsnummer: textAtPath(root, "ID"),
    ausstellungsdatum: textAtPath(root, "IssueDate") || null,
    typcode,
    typcodeZeile: typNode?.line ?? root.line,
    waehrung,
    kaeuferreferenz: textAtPath(root, "BuyerReference"),
    lieferdatum,
    abrechnungszeitraumVon,
    abrechnungszeitraumBis,
    verkaeuferName,
    verkaeuferUstId,
    verkaeuferSteuernummer,
    verkaeuferLand: textAtPath(sellerParty, "PostalAddress", "Country", "IdentificationCode"),
    verkaeuferSteuernummerLeer: childrenByLocal(sellerParty, "PartyTaxScheme").some((t) => childByLocal(t, "CompanyID")),
    steuervertreterUstId: childrenByLocal(childByLocal(root, "TaxRepresentativeParty"), "PartyTaxScheme").map((r) => textAtPath(r, "CompanyID")).find(Boolean) ?? null,
    kaeuferName,
    kaeuferUstId,
    notizen,
    vorherigeRechnungen,
    anhaenge,
    dokumentNachlaesse: docAc.nachlaesse,
    dokumentZuschlaege: docAc.zuschlaege,
    steuerAufschluesselung,
    positionen,
    spielraum: KEIN_SPIELRAUM,
    summen: {
      fremd: fremdforderungen(root,waehrung),
      positionenNettoSummeCent: bt106.cents,
      positionenNettoZeile: bt106.zeile,
      nachlaesseSummeCent: bt107.cents,
      nachlaesseZeile: bt107.zeile,
      zuschlaegeSummeCent: bt108.cents,
      zuschlaegeZeile: bt108.zeile,
      steuerbasisSummeCent: bt109.cents,
      steuerbasisZeile: bt109.zeile,
      steuerSummeCent: bt110.cents,
      steuerSummeZeile: bt110.zeile,
      bruttoSummeCent: bt112.cents,
      bruttoZeile: bt112.zeile,
      vorausbezahltCent: bt113.cents,
      vorausbezahltZeile: bt113.zeile,
      rundungsbetragCent: bt114.cents,
      rundungZeile: bt114.zeile,
      zahlbetragCent: bt115.cents,
      zahlbetragZeile: bt115.zeile,
      ungueltigeZahlenfelder: ungueltige,
    },
  };
}

function extractCii(root: XmlNode): NormalizedInvoice {
  const ungueltige: Array<{ feld: string; wert: string; zeile: number }> = [];
  const ctx = childByLocal(root, "ExchangedDocumentContext");
  const doc = childByLocal(root, "ExchangedDocument");
  const tx = childByLocal(root, "SupplyChainTradeTransaction");

  const agreement = childByLocal(tx, "ApplicableHeaderTradeAgreement");
  const delivery = childByLocal(tx, "ApplicableHeaderTradeDelivery");
  const settlement = childByLocal(tx, "ApplicableHeaderTradeSettlement");

  const typNode = childByLocal(doc, "TypeCode");
  const ausgabeDatum=pathByLocal(doc,"IssueDateTime","DateTimeString");
  const rohDatum=ausgabeDatum?.text;
  const waehrung = textAtPath(settlement, "InvoiceCurrencyCode");

  const notizen: NoteEntry[] = childrenByLocal(doc, "IncludedNote").map((n) => ({
    subjectCode: textAtPath(n, "SubjectCode"),
    text: textAtPath(n, "Content") ?? n.text,
    zeile: n.line,
  }));

  const vorherigeRechnungen: PrecedingInvoiceEntry[] = [];
  for (const ir of childrenByLocal(settlement, "InvoiceReferencedDocument")) {
    const nummer = textAtPath(ir, "IssuerAssignedID");
    const dt =
      textAtPath(ir, "FormattedIssueDateTime", "DateTimeString") ??
      textAtPath(ir, "IssueDateTime", "DateTimeString");
    if (nummer) {
      vorherigeRechnungen.push({
        nummer,
        datum: normalisiereDatum(dt),
        zeile: ir.line,
      });
    }
  }

  const anhaenge: AttachmentEntry[] = [];
  const ciiDocRefs = [
    ...childrenByLocal(doc, "AdditionalReferencedDocument"),
    ...childrenByLocal(doc, "AdditionalDocumentReference"),
    ...childrenByLocal(agreement, "AdditionalReferencedDocument"),
    ...childrenByLocal(agreement, "AdditionalDocumentReference"),
    ...childrenByLocal(delivery, "AdditionalReferencedDocument"),
    ...childrenByLocal(delivery, "AdditionalDocumentReference"),
    ...childrenByLocal(settlement, "AdditionalReferencedDocument"),
    ...childrenByLocal(settlement, "AdditionalDocumentReference"),
    ...childrenByLocal(tx, "IncludedSupplyChainTradeLineItem").flatMap((ln) => {
      const lAgr = childByLocal(ln, "SpecifiedLineTradeAgreement");
      const lDel = childByLocal(ln, "SpecifiedLineTradeDelivery");
      const lSet = childByLocal(ln, "SpecifiedLineTradeSettlement");
      return [
        ...childrenByLocal(lAgr, "AdditionalReferencedDocument"),
        ...childrenByLocal(lAgr, "AdditionalDocumentReference"),
        ...childrenByLocal(lDel, "AdditionalReferencedDocument"),
        ...childrenByLocal(lDel, "AdditionalDocumentReference"),
        ...childrenByLocal(lSet, "AdditionalReferencedDocument"),
        ...childrenByLocal(lSet, "AdditionalDocumentReference"),
      ];
    }),
  ];
  for (const ard of ciiDocRefs) {
    const dokumentTyp=textAtPath(ard,"TypeCode")??textAtPath(ard,"DocumentTypeCode");
    if(dokumentTyp==="130" || dokumentTyp==="50")continue;
    const bin = childByLocal(ard, "AttachmentBinaryObject") ?? childByLocal(ard, "EmbeddedDocumentBinaryObject");
    const b64 = bin ? berechneBase64Groesse(bin.text) : { hatInhalt: false, bytes: null, gueltig: null };
    anhaenge.push({
      id: textAtPath(ard, "IssuerAssignedID") ?? textAtPath(ard, "ID"),
      typcode: textAtPath(ard, "TypeCode") ?? textAtPath(ard, "ReferenceTypeCode") ?? textAtPath(ard, "DocumentTypeCode"),
      beschreibung: textAtPath(ard, "Name") ?? textAtPath(ard, "DocumentDescription"),
      dateiname: bin?.attrs["filename"] ?? bin?.attrs["uri"] ?? null,
      mimeCode: bin?.attrs["mimeCode"] ?? bin?.attrs["format"] ?? null,
      hatEingebettetesObjekt: b64.hatInhalt,
      decodierteBytes: b64.bytes,
      base64Gueltig: b64.gueltig,
      xmlPfad: bin
        ? `ram:${ard.localName} / ram:${bin.localName}`
        : `ram:${ard.localName}`,
      uri: textAtPath(ard, "URIID") ?? textAtPath(ard, "URI"),
      zeile: ard.line,
    });
  }

  // Verkäufer & Käufer
  const seller = childByLocal(agreement, "SellerTradeParty");
  const verkaeuferName = textAtPath(seller, "Name");
  let verkaeuferUstId: string | null = null;
  let verkaeuferSteuernummer: string | null = null;
  for (const reg of childrenByLocal(seller, "SpecifiedTaxRegistration")) {
    const idNode = childByLocal(reg, "ID");
    if (idNode?.text) {
      const scheme = idNode.attrs["schemeID"] ?? "";
      if (scheme === "VA" || /^[A-Z]{2}/i.test(idNode.text)) verkaeuferUstId = idNode.text;
      else verkaeuferSteuernummer = idNode.text;
    }
  }

  const buyer = childByLocal(agreement, "BuyerTradeParty");
  const kaeuferName = textAtPath(buyer, "Name");
  const kaeuferUstId = textAtPath(buyer, "SpecifiedTaxRegistration", "ID");

  const lieferdatum = normalisiereDatum(
    textAtPath(delivery, "ActualDeliverySupplyChainEvent", "OccurrenceDateTime", "DateTimeString"),
  );
  const period = childByLocal(settlement, "BillingSpecifiedPeriod");
  const abrechnungszeitraumVon = normalisiereDatum(textAtPath(period, "StartDateTime", "DateTimeString"));
  const abrechnungszeitraumBis = normalisiereDatum(textAtPath(period, "EndDateTime", "DateTimeString"));

  const extended = istExtended(textAtPath(root, "ExchangedDocumentContext", "GuidelineSpecifiedDocumentContextParameter", "ID"));
  const docAc = parseCiiAllowanceCharges(settlement, ungueltige, "BG-20/BG-21", extended);

  const steuerAufschluesselung: TaxSubtotalEntry[] = [];
  for (const tt of childrenByLocal(settlement, "ApplicableTradeTax")) {
    const basis = leseBetragFeld(childByLocal(tt, "BasisAmount"), "BT-116 (BasisAmount)", ungueltige);
    const steuer = leseBetragFeld(childByLocal(tt, "CalculatedAmount"), "BT-117 (CalculatedAmount)", ungueltige);
    const satzRaw = textAtPath(tt, "RateApplicablePercent");
    steuerAufschluesselung.push({
      kategorie: textAtPath(tt, "CategoryCode"),
      satzScaled: satzRaw !== null ? parseXmlScaled(satzRaw) : null,
      satzRaw,
      basisCent: basis.cents,
      basisScaled: basis.scaled,
      steuerCent: steuer.cents,
      steuerScaled: steuer.scaled,
      befreiungsgrund: textAtPath(tt, "ExemptionReason"),
      zeile: tt.line,
    });
  }

  const hms = childByLocal(settlement, "SpecifiedTradeSettlementHeaderMonetarySummation");
  const bt106 = leseBetragFeld(childByLocal(hms, "LineTotalAmount"), "BT-106 (LineTotalAmount)", ungueltige);
  const bt107 = leseBetragFeld(childByLocal(hms, "AllowanceTotalAmount"), "BT-107 (AllowanceTotalAmount)", ungueltige);
  const bt108 = leseBetragFeld(childByLocal(hms, "ChargeTotalAmount"), "BT-108 (ChargeTotalAmount)", ungueltige);
  const bt109 = leseBetragFeld(childByLocal(hms, "TaxBasisTotalAmount"), "BT-109 (TaxBasisTotalAmount)", ungueltige);

  const taxTotalNodes = childrenByLocal(hms, "TaxTotalAmount");
  let bt110Node = taxTotalNodes[0];
  if (waehrung && taxTotalNodes.length > 1) {
    const matching = taxTotalNodes.find((n) => n.attrs["currencyID"] === waehrung);
    if (matching) bt110Node = matching;
  }
  const bt110 = leseBetragFeld(bt110Node, "BT-110 (TaxTotalAmount)", ungueltige);
  const bt112 = leseBetragFeld(childByLocal(hms, "GrandTotalAmount"), "BT-112 (GrandTotalAmount)", ungueltige);
  const bt113 = leseBetragFeld(childByLocal(hms, "TotalPrepaidAmount"), "BT-113 (TotalPrepaidAmount)", ungueltige);
  const bt114 = leseBetragFeld(childByLocal(hms, "RoundingAmount"), "BT-114 (RoundingAmount)", ungueltige);
  const bt115 = leseBetragFeld(childByLocal(hms, "DuePayableAmount"), "BT-115 (DuePayableAmount)", ungueltige);

  const alleZeilen = childrenByLocal(tx, "IncludedSupplyChainTradeLineItem");
  // Gruppen- und Infozeilen kennt nur EXTENDED. In den übrigen Profilen zählt die amtliche Prüfung jede Zeile mit.
  const lineNodes = alleZeilen.filter((ln) => !extended || !istGliederungszeile(ln));
  const positionen: InvoiceLineEntry[] = lineNodes.map((ln, idx) => {
    const lineId = textAtPath(ln, "AssociatedDocumentLineDocument", "LineID") ?? String(idx + 1);
    const prod = childByLocal(ln, "SpecifiedTradeProduct");
    const lineAgr = childByLocal(ln, "SpecifiedLineTradeAgreement");
    // EXTENDED kennt mehrere Nettopreise. Der geltende steht in der Gruppe ohne Preisart (BT-X-618).
    const nettopreise = childrenByLocal(lineAgr, "NetPriceProductTradePrice"), netPrice = nettopreise.find((p) => !childByLocal(p, "TypeCode")) ?? nettopreise[0];
    const chargeAmtNode = childByLocal(netPrice, "ChargeAmount");
    const einzelpreisRaw = chargeAmtNode?.text ?? null;
    const einzelpreisNettoScaled = einzelpreisRaw !== null ? parseXmlScaled(einzelpreisRaw) : null;
    if (einzelpreisRaw !== null && einzelpreisNettoScaled === null) {
      ungueltige.push({ feld: `Position ${idx + 1} Einzelpreis (BT-146)`, wert: einzelpreisRaw, zeile: chargeAmtNode?.line ?? ln.line });
    }
    const baseQtyRaw = textAtPath(netPrice, "BasisQuantity");
    const basismengeScaled = (baseQtyRaw !== null ? parseXmlScaled(baseQtyRaw) : null) ?? SCALE;

    const lineDel = childByLocal(ln, "SpecifiedLineTradeDelivery");
    const qtyNode = childByLocal(lineDel, "BilledQuantity");
    const mengeRaw = qtyNode?.text ?? null;
    const mengeScaled = mengeRaw !== null ? parseXmlScaled(mengeRaw) : null;
    if (mengeRaw !== null && mengeScaled === null) {
      ungueltige.push({ feld: `Position ${idx + 1} Menge (BT-129)`, wert: mengeRaw, zeile: qtyNode?.line ?? ln.line });
    }

    const lineSet = childByLocal(ln, "SpecifiedLineTradeSettlement");
    const lineTax = childByLocal(lineSet, "ApplicableTradeTax");
    const satzTxt = textAtPath(lineTax, "RateApplicablePercent");
    const lineAc = parseCiiAllowanceCharges(lineSet, ungueltige, `Position ${idx + 1} BG-27/BG-28`, false);
    const lineSumNode = pathByLocal(lineSet, "SpecifiedTradeSettlementLineMonetarySummation", "LineTotalAmount");
    const lineNet = leseBetragFeld(lineSumNode, `Position ${idx + 1} BT-131`, ungueltige);

    return {
      id: lineId,
      zeile: ln.line,
      name: textAtPath(prod, "Name"),
      beschreibung: textAtPath(prod, "Description"),
      mengeScaled,
      mengeRaw,
      einheit: qtyNode?.attrs["unitCode"] ?? null,
      einzelpreisNettoScaled,
      einzelpreisRaw,
      basismengeScaled: basismengeScaled === BigInt(0) ? SCALE : basismengeScaled,
      zeilenNettoCent: lineNet.cents,
      zeilenNettoScaled: lineNet.scaled,
      zeilenNettoRaw: lineSumNode?.text ?? null,
      zeilenNettoZeile: lineNet.zeile,
      nachlaesse: lineAc.nachlaesse,
      zuschlaege: lineAc.zuschlaege,
      steuerKategorie: textAtPath(lineTax, "CategoryCode"),
      steuersatzScaled: satzTxt !== null ? parseXmlScaled(satzTxt) : null,
    };
  });

  return {
    syntax: "CII",
    kopf: {
      summen:!!hms,
      datumFalschGeschrieben:ausgabeDatum?.attrs.format==="102"&&!/^\d{8}$/.test(rohDatum??""),
      verkaeuferSchemaFehlt:ohneSchema(pathByLocal(seller,"URIUniversalCommunication","URIID")),
      kaeuferSchemaFehlt:ohneSchema(pathByLocal(buyer,"URIUniversalCommunication","URIID")),
      verkaeuferAdresse: ohneInhalt(seller) || !!textAtPath(seller,"URIUniversalCommunication","URIID"),
      kaeuferAdresse: ohneInhalt(buyer) || !!textAtPath(buyer,"URIUniversalCommunication","URIID"),
      zahlung: !!childByLocal(settlement,"SpecifiedTradeSettlementPaymentMeans"),
      kontaktFehlt: ohneInhalt(seller) ? [] : !childByLocal(seller,"DefinedTradeContact") ? ["gruppe"] : ([["name",["PersonName"]],["telefon",["TelephoneUniversalCommunication","CompleteNumber"]],["email",["EmailURIUniversalCommunication","URIID"]]] as const)
        .filter(([was,pfad])=>!textAtPath(seller,"DefinedTradeContact",...pfad) && !(was==="name" && textAtPath(seller,"DefinedTradeContact","DepartmentName"))).map(([was])=>was),
      ungueltigeUblBelege: [],
    },
    wurzelZeile: root.line,
    profilId: textAtPath(ctx, "GuidelineSpecifiedDocumentContextParameter", "ID"),
    geschaeftsprozessId: textAtPath(ctx, "BusinessProcessSpecifiedDocumentContextParameter", "ID"),
    rechnungsnummer: textAtPath(doc, "ID"),
    ausstellungsdatum: ausgabeDatum?.attrs.format==="102"&&!/^\d{8}$/.test(rohDatum??"") ? null : normalisiereDatum(rohDatum),
    typcode: typNode?.text || null,
    typcodeZeile: typNode?.line ?? root.line,
    waehrung,
    kaeuferreferenz: textAtPath(agreement, "BuyerReference"),
    lieferdatum,
    abrechnungszeitraumVon,
    abrechnungszeitraumBis,
    verkaeuferName,
    verkaeuferUstId,
    verkaeuferSteuernummer,
    verkaeuferLand: textAtPath(seller, "PostalTradeAddress", "CountryID"),
    verkaeuferSteuernummerLeer: childrenByLocal(seller, "SpecifiedTaxRegistration").some((t) => childByLocal(t, "ID")),
    steuervertreterUstId: childrenByLocal(childByLocal(agreement, "SellerTaxRepresentativeTradeParty"), "SpecifiedTaxRegistration").map((r) => textAtPath(r, "ID")).find(Boolean) ?? null,
    kaeuferName,
    kaeuferUstId,
    notizen,
    vorherigeRechnungen,
    anhaenge,
    dokumentNachlaesse: docAc.nachlaesse,
    dokumentZuschlaege: docAc.zuschlaege,
    steuerAufschluesselung,
    positionen,
    spielraum: extended ? {
      positionen: alleZeilen.length, nachlaesse: docAc.nachlaesse.length, zuschlaege: docAc.zuschlaege.length,
      gesamt: positionen.length + docAc.nachlaesse.length + docAc.zuschlaege.length,
    } : KEIN_SPIELRAUM,
    summen: {
      fremd: extended ? betraegeFuerDritte(settlement, ungueltige) : null,
      positionenNettoSummeCent: bt106.cents,
      positionenNettoZeile: bt106.zeile,
      nachlaesseSummeCent: bt107.cents,
      nachlaesseZeile: bt107.zeile,
      zuschlaegeSummeCent: bt108.cents,
      zuschlaegeZeile: bt108.zeile,
      steuerbasisSummeCent: bt109.cents,
      steuerbasisZeile: bt109.zeile,
      steuerSummeCent: bt110.cents,
      steuerSummeZeile: bt110.zeile,
      bruttoSummeCent: bt112.cents,
      bruttoZeile: bt112.zeile,
      vorausbezahltCent: bt113.cents,
      vorausbezahltZeile: bt113.zeile,
      rundungsbetragCent: bt114.cents,
      rundungZeile: bt114.zeile,
      zahlbetragCent: bt115.cents,
      zahlbetragZeile: bt115.zeile,
      ungueltigeZahlenfelder: ungueltige,
    },
  };
}

/** ZUGFeRD EXTENDED kennt Angaben über die EN 16931 hinaus, zum Beispiel Versandkosten als eigene Gruppe. „extended-ctc-fr“ ist die französische Fassung: derselbe Aufbau, eigene Zusatzregeln. */
export function istExtended(profil: string | null): boolean {
  return /:extended(?:-ctc-fr)?$|(?:zugferd|factur-x).*extended/i.test(profil ?? "");
}

/** ZUGFeRD BASIC kennt weniger Felder als die EN 16931 und hat ein eigenes Schema. */
export function istBasic(profil: string | null): boolean {
  return /:basic$/i.test(profil ?? "");
}

/** Währungen ohne Cent, etwa der Yen: Das Profil EXTENDED rechnet dort in ganzen Einheiten (Liste aus BR-FXEXT-S-09b). */
const OHNE_CENT = new Set("BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF".split(" "));

/**
 * Der Steuerbetrag, den eine Zeile der Aufschlüsselung haben müsste, und um wie viele Cent sie davon abweichen darf, bevor ein Befund erscheint:
 * einer, in EXTENDED beim Regelsteuersatz eine kleinste Geldeinheit je Posten derselben Kategorie und desselben Satzes (BR-FXEXT-S-09b).
 */
export function steuerErwartet(inv: NormalizedInvoice, zeile: TaxSubtotalEntry, basisCent: number, satzScaled: bigint): { cent: number; spielraum: number } {
  if (zeile.kategorie !== "S" || !istExtended(inv.profilId)) return { cent: prozentAufCent(basisCent, satzScaled), spielraum: 1 };
  const posten = [...inv.positionen, ...inv.dokumentNachlaesse, ...inv.dokumentZuschlaege].filter((p) => p.steuerKategorie === "S" && p.steuersatzScaled === satzScaled).length;
  const einheit = OHNE_CENT.has(inv.waehrung ?? "") ? 100 : 1;
  // Die Regel rundet wie XPath: Die Hälfte geht immer nach oben, aus -9,595 wird -9,59.
  const nenner = BigInt(200 * einheit) * SCALE, zaehler = BigInt(2 * basisCent) * satzScaled + nenner / BigInt(2), ganz = zaehler / nenner;
  return { cent: Number(zaehler < BigInt(0) && zaehler % nenner !== BigInt(0) ? ganz - BigInt(1) : ganz) * einheit, spielraum: Math.max(1, posten) * einheit };
}

/** Gruppen- und Infozeilen in ZUGFeRD EXTENDED gliedern die Rechnung, ihr Betrag zählt nicht mit. Das gilt auch für unbekannte und leere Zeilenarten; ein kleingeschriebenes „detail“ ist nur ein Schreibfehler. */
export function istGliederungszeile(position: XmlNode): boolean {
  const art = childByLocal(childByLocal(position, "AssociatedDocumentLineDocument"), "LineStatusReasonCode");
  return Boolean(art) && art!.text.toUpperCase() !== "DETAIL";
}

/**
 * Formate, die umsatzsteuerlich keine E-Rechnung sind: die Profile MINIMUM und BASIC WL und, ohne Vereinbarung beider Seiten, ZUGFeRD 1.0.
 * Quelle: FAQ des Bundesfinanzministeriums zur E-Rechnung (XRechnung und ZUGFeRD ab 2.0.1 „mit Ausnahme der Profile MINIMUM und BASIC-WL“).
 */
function weiseAltformatAb(root: XmlNode): void {
  // Vorabfassungen von ZUGFeRD 1.0 heißen „Invoice“, tragen aber den Namensraum CBFBUY.
  if (root.localName === "CrossIndustryDocument" || root.ns.startsWith("urn:ferd:") || root.ns.includes(":CBFBUY:")) {
    throw new XmlParseError("ZUGFERD1_KEINE_ERECHNUNG", "Die Datei ist im alten Format ZUGFeRD 1.0. Es erfüllt die EN 16931 nicht und gilt umsatzsteuerlich nur dann als E-Rechnung, wenn beide Seiten es vereinbart haben (§ 14 Abs. 1 Satz 6 Nr. 2 UStG). Ohne Vereinbarung ist ZUGFeRD ab Version 2.0.1 nötig.", root.line);
  }
  const profil = /:(minimum|basicwl)$/i.exec(textAtPath(root, "ExchangedDocumentContext", "GuidelineSpecifiedDocumentContextParameter", "ID") ?? "")?.[1]?.toLowerCase();
  if (profil) throw new XmlParseError("PROFIL_KEINE_ERECHNUNG", `Das Profil ${profil === "minimum" ? "MINIMUM" : "BASIC WL"} enthält keine Rechnungspositionen und gilt umsatzsteuerlich nicht als E-Rechnung. Nötig ist mindestens das Profil BASIC.`, root.line);
}

/** Erkennt UBL 2.1 (Invoice / CreditNote) oder UN/CEFACT CII anhand des Wurzelelements und extrahiert das Modell. */
export function extractInvoiceModel(root: XmlNode): NormalizedInvoice {
  weiseAltformatAb(root);
  if (root.localName === "Invoice") return extractUbl(root, false);
  if (root.localName === "CreditNote") return extractUbl(root, true);
  if (root.localName === "CrossIndustryInvoice") return extractCii(root);
  throw new XmlParseError(
    "XML_STRUKTUR_FEHLER",
    `Diese Datei ist keine XRechnung und keine ZUGFeRD-Rechnung. Gefunden wurde <${root.name}> in Zeile ${root.line}.`,
    root.line,
  );
}
