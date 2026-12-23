/**
 * Leerraum um Codes, Kennungen und Kalenderdaten. In XML ist er erlaubt, das amtliche Prüfprogramm vergleicht aber
 * Zeichen für Zeichen: „ 130“ ist dort nicht 130. Wo es deshalb immer ablehnt, ist der Befund ein Fehler, sonst eine Warnung.
 */
import type { Melder } from "./aufbau.js";
import { suche, type Treffer } from "./pfad.js";
import { ABRECHNUNG, CP, C_VERTRETER, U_VERKAEUFER, up } from "./pflicht-regeln.js";
import type { XmlNode } from "./xml.js";

type Stelle = readonly [regel: string, feld: string, pfad: string, nur?: "xr"];
/** Angaben, bei denen Leerraum immer zur Ablehnung führt */
const UBL: readonly Stelle[] = [
  ["BR-CL-24", "BT-125", "//EmbeddedDocumentBinaryObject/@mimeCode"],
  ["UBL-SR-43", "BT-18", "AdditionalDocumentReference/DocumentTypeCode"],
  ["PEPPOL-EN16931-R101", "BT-128", up("DocumentReference/DocumentTypeCode"), "xr"],
];
const CII: readonly Stelle[] = [
  ["BR-CL-24", "BT-125", "//AttachmentBinaryObject/@mimeCode"],
  ["CII-DT-018", "BG-24", "//AdditionalReferencedDocument/TypeCode"],
  ["CII-DT-037", "BG-23", "//ApplicableTradeTax/TypeCode | //CategoryTradeTax/TypeCode"],
  ["PEPPOL-EN16931-R044", "BT-147", "//AppliedTradeAllowanceCharge/ChargeIndicator/Indicator", "xr"],
];
const CODE = /(?:Code|Indicator)$|^Date(?:Time)?String$/, ATTRIBUTE = ["currencyID", "unitCode", "mimeCode", "schemeID", "listID", "format"];
const mitRand = (t: Treffer) => t.wert !== "" && t.roh !== t.wert;
const zeitraum = (k: XmlNode) => [suche(k, "StartDateTime/DateTimeString")[0], suche(k, "EndDateTime/DateTimeString")[0]] as const;

/** @param szenario ob das amtliche Programm die Kennung aus BT-24 kennt, sobald der Leerraum weg ist */
export function pruefeLeerraum(root: XmlNode, ubl: boolean, xr: boolean, streng: boolean, szenario: boolean, melde: Melder): void {
  const gemeldet = new Set<XmlNode>();
  const fehler = (t: Treffer, feld: string, was: string, regel: string) => {
    gemeldet.add(t.knoten);
    melde("EN16931_LEERRAUM", feld, t.knoten, `Um ${was} „${t.wert.slice(0, 60)}“ steht Leerraum. Das amtliche Prüfprogramm vergleicht Zeichen für Zeichen und lehnt die Rechnung deshalb ab (${regel}).`, streng ? "fehler" : "warnung");
  };
  const kennung = suche(root, ubl ? "CustomizationID" : "ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID")[0];
  if (szenario && kennung && mitRand(kennung)) fehler(kennung, "BT-24", "die Kennung", "BT-24");
  for (const [regel, feld, pfad, nur] of ubl ? UBL : CII) if (!nur || xr)
    for (const t of suche(root, pfad)) if (mitRand(t)) fehler(t, feld, "den Code", regel);

  // Der Steuerbetrag zählt nur, wenn sein Währungscode samt Leerraum dem der Rechnung gleicht (BR-CO-15, BR-53).
  const summen = suche(root, ubl ? "TaxTotal/TaxAmount/@currencyID" : `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation/TaxTotalAmount/@currencyID`);
  for (const [regel, feld, pfad] of [["BR-CO-15", "BT-5", ubl ? "DocumentCurrencyCode" : `${ABRECHNUNG}/InvoiceCurrencyCode`], ["BR-53", "BT-6", ubl ? "TaxCurrencyCode" : `${ABRECHNUNG}/TaxCurrencyCode`]] as const) {
    const code = suche(root, pfad)[0], passend = code?.wert ? summen.filter((s) => s.wert === code.wert) : [];
    if (code && passend.length && !passend.some((s) => s.roh === code.roh)) fehler(mitRand(code) ? code : passend[0]!, feld, "den Währungscode", regel);
    // Mit eigener Steuerwährung kürzt die XRechnung-Regel in UBL nur den Code, nicht das Attribut am Betrag.
    else if (ubl && xr && passend.length && passend.every(mitRand) && suche(root, "TaxCurrencyCode").length) fehler(passend[0]!, feld, "den Währungscode", "PEPPOL-EN16931-R055");
  }

  // USt-IdNr.: Die Regel liest die ersten zwei Zeichen. In UBL geht dabei ein einzelnes Leerzeichen durch.
  for (const t of suche(root, ubl ? "//PartyTaxScheme[TaxScheme/ID=VAT]/CompanyID" : "//SpecifiedTaxRegistration/ID[@schemeID=VA]"))
    if (t.wert && /^\s/.test(t.roh) && !(ubl && /^ \S/.test(t.roh))) fehler(t, "BT-31/BT-48/BT-63", "die USt-IdNr.", "BR-CO-09");
  if (ubl) {
    // Eine Steuerart mit Leerraum gilt nicht als VAT, sondern als zweite Steuernummer.
    const andere = suche(root, `${U_VERKAEUFER}/PartyTaxScheme[CompanyID]/TaxScheme/ID`).filter((t) => t.roh.toUpperCase() !== "VAT"), verkannt = andere.find((t) => t.wert.toUpperCase() === "VAT");
    if (andere.length > 1 && verkannt) fehler(verkannt, "BT-31", "die Steuerart", "UBL-SR-13");
  } else {
    const vertreter = suche(root, `${C_VERTRETER}/SpecifiedTaxRegistration/ID/@schemeID`).filter((t) => t.wert.toUpperCase() === "VA");
    if (vertreter.length && vertreter.every(mitRand)) fehler(vertreter[0]!, "BT-63", "das Kennzeichen", "BR-56");
    // Zeiträume vergleicht die Regel in CII als Zeichenfolge, nicht als Datum.
    const vergleiche = (frueher: Treffer | undefined, spaeter: Treffer | undefined, regel: string) => {
      if (frueher && spaeter && spaeter.wert >= frueher.wert && spaeter.roh < frueher.roh) fehler(mitRand(frueher) ? frueher : spaeter, "BT-73/BT-74", "das Datum", regel);
    };
    const kopf = suche(root, `${ABRECHNUNG}/BillingSpecifiedPeriod`)[0], [von, bis] = kopf ? zeitraum(kopf.knoten) : [];
    vergleiche(von, bis, "BR-29");
    for (const { knoten } of suche(root, `${CP}/SpecifiedLineTradeSettlement/BillingSpecifiedPeriod`)) {
      const [beginn, ende] = zeitraum(knoten);
      vergleiche(beginn, ende, "BR-30");
      if (xr) { vergleiche(von, beginn, "PEPPOL-EN16931-R110"); vergleiche(ende, bis, "PEPPOL-EN16931-R111"); }
    }
  }

  const gehe = (k: XmlNode) => {
    const code = (CODE.test(k.localName) && k.roh !== undefined) || ATTRIBUTE.some((a) => k.attrs[a] !== undefined && k.attrs[a].trim() !== "" && k.attrs[a] !== k.attrs[a].trim());
    if (code && !gemeldet.has(k)) melde("EN16931_LEERRAUM", "Codes", k, "Um einen Code oder ein Datum steht Leerraum oder ein Zeilenumbruch. Das amtliche Prüfprogramm vergleicht Zeichen für Zeichen und lehnt die Rechnung deshalb womöglich ab.", "warnung");
    k.children.forEach(gehe);
  };
  gehe(root);
}
