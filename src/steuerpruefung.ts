/**
 * Umsatzsteuer nach EN 16931: Kategorien, Steuersätze, Aufschlüsselung, Befreiungsgründe und die Kennungen, die eine
 * Kategorie verlangt (Regelgruppen BR-S, BR-Z, BR-E, BR-AE, BR-IC, BR-G, BR-O, BR-AF, BR-AG und BR-B).
 */
import type { Melder } from "./aufbau.js";
import { istGliederungszeile } from "./invoiceModel.js";
import { parseXmlAmount, parseXmlScaled } from "./math.js";
import { erster, hat, suche } from "./pfad.js";
import { ABRECHNUNG, CP, CP_ABRECHNUNG, C_KAEUFER, C_LIEFERORT, C_STEUER, C_USTID, C_VERKAEUFER, C_VERTRETER, JA, LIEFERUNG, NEIN, UP, U_KAEUFER, U_LIEFERORT, U_STEUER, U_USTID, U_VERKAEUFER, U_VERTRETER } from "./pflicht-regeln.js";
import type { XmlNode } from "./xml.js";

const KATEGORIE: Readonly<Record<string, string>> = { S: "Regelsteuersatz", Z: "Nullsatz", E: "steuerbefreit", AE: "Reverse Charge", K: "innergemeinschaftliche Lieferung", G: "Ausfuhr", O: "nicht steuerbar", L: "IGIC", M: "IPSI", B: "Split Payment" };
const REGELGRUPPE: Readonly<Record<string, string>> = { K: "IC", L: "AF", M: "AG" };
export const regel = (kategorie: string, nr: string) => `BR-${REGELGRUPPE[kategorie] ?? kategorie}-${nr}`;
/** Bei diesen Kategorien bildet jeder Steuersatz eine eigene Zeile der Aufschlüsselung. */
export const mitSatz = (kategorie: string) => ["S", "L", "M"].includes(kategorie);
/**
 * Ab wie vielen Cent Abweichung die Bemessungsgrundlage falsch ist (BR-x-08), so wie die amtliche Prüfung rechnet:
 * je nach Kategorie und Format genau oder erst ab einem Euro. null = die amtliche Prüfung vergleicht hier nicht.
 */
function basisGrenze(kategorie: string, ubl: boolean): number | null {
  if (kategorie === "B" || (!ubl && (kategorie === "L" || kategorie === "M"))) return null;
  const ganzerEuro = ubl ? mitSatz(kategorie) : !["S", "O"].includes(kategorie);
  return ganzerEuro ? 100 : 1;
}

/**
 * Genau ein Euro daneben: Die amtliche Regel lautet „Grundlage - 1 < Summe < Grundlage + 1“ und rechnet die Grenze mit
 * Gleitkommazahlen. 101,10 - 1 ergibt dort 100,09999…, die Rechnung geht dann durch, 1000 - 1 nicht. In UBL vergleicht sie danach auf alle Stellen genau.
 */
export function geradeNochErlaubt(betrag: number, soll: number, ubl: boolean): boolean {
  const unten = soll < betrag, grenze = betrag / 100 + (unten ? -1 : 1), summe = soll / 100;
  if (grenze !== summe || !ubl) return unten ? grenze < summe : grenze > summe;
  let zaehler = grenze, nenner = BigInt(1);
  while (!Number.isInteger(zaehler)) { zaehler *= 2; nenner *= BigInt(2); }
  const links = BigInt(zaehler) * BigInt(100), rechts = BigInt(soll) * nenner;
  return unten ? links < rechts : links > rechts;
}

interface Steuerzeile { art: "position" | "nachlass" | "zuschlag" | "summe"; knoten: XmlNode; kategorie: string; satz: bigint | null; betrag: number | null; steuer: number | null; grund: boolean }

function steuerzeilen(root: XmlNode, ubl: boolean, streng: boolean): Steuerzeile[] {
  const cent = (knoten: XmlNode, pfad: string) => parseXmlAmount(erster(knoten, pfad))?.cents ?? null;
  const lies = (art: Steuerzeile["art"], wo: string, gruppe: string, betrag: string): Steuerzeile[] => suche(root, wo).map(({ knoten }) => ({
    art, knoten, kategorie: erster(knoten, `${gruppe}/${ubl ? "ID" : "CategoryCode"}`) ?? "", satz: parseXmlScaled(erster(knoten, `${gruppe}/${ubl ? "Percent" : "RateApplicablePercent"}`)), betrag: cent(knoten, betrag),
    steuer: art === "summe" ? cent(knoten, ubl ? "TaxAmount" : "CalculatedAmount") : null, grund: hat(knoten, ubl ? "TaxCategory/TaxExemptionReason | TaxCategory/TaxExemptionReasonCode" : "ExemptionReason | ExemptionReasonCode") }));
  const zeilen = ubl ? [
    ...lies("position", UP, "Item/ClassifiedTaxCategory", "LineExtensionAmount"),
    ...lies("nachlass", `AllowanceCharge[ChargeIndicator=${NEIN}]`, "TaxCategory", "Amount"),
    ...lies("zuschlag", `AllowanceCharge[ChargeIndicator=${JA}]`, "TaxCategory", "Amount"),
    ...lies("summe", U_STEUER, "TaxCategory", "TaxableAmount"),
  ] : [
    ...lies("position", CP, "SpecifiedLineTradeSettlement/ApplicableTradeTax", `${CP_ABRECHNUNG.slice(CP.length + 1)}/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount`),
    ...lies("nachlass", `${ABRECHNUNG}/SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${NEIN}]`, "CategoryTradeTax", "ActualAmount"),
    ...lies("zuschlag", `${ABRECHNUNG}/SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${JA}]`, "CategoryTradeTax", "ActualAmount"),
    ...(streng ? [] : lies("zuschlag", `${ABRECHNUNG}/SpecifiedLogisticsServiceCharge`, "AppliedTradeTax", "AppliedAmount")),
    ...lies("summe", C_STEUER, ".", "BasisAmount"),
  ];
  // In CII übergeht die amtliche Summe Positionen und Zuschläge, um deren Kategorie Leerraum steht.
  const uebergangen = (z: Steuerzeile) => !ubl && z.art !== "summe" && suche(z.knoten, z.art === "position" ? "SpecifiedLineTradeSettlement/ApplicableTradeTax/CategoryCode" : "CategoryTradeTax/CategoryCode").some((t) => t.roh !== t.wert);
  return zeilen.filter((z) => z.kategorie && !uebergangen(z) && !(z.art === "position" && istGliederungszeile(z.knoten)));
}

const euro = (cent: number) => (cent / 100).toFixed(2).replace(".", ",");
const prozent = (satz: bigint | null) => (satz === null ? "ohne Satz" : `${(Number(satz) / 1e8).toString().replace(".", ",")} %`);
const mitName = (kategorie: string) => `${kategorie} (${KATEGORIE[kategorie] ?? "unbekannt"})`;

/** @param streng false bei ZUGFeRD EXTENDED: Nur dort zählen Versandkosten aus SpecifiedLogisticsServiceCharge als Zuschlag. */
export function pruefeSteuer(root: XmlNode, ubl: boolean, streng: boolean, melde: Melder): void {
  const zeilen = steuerzeilen(root, ubl, streng), posten = zeilen.filter((z) => z.art !== "summe"), summen = zeilen.filter((z) => z.art === "summe");
  pruefeSaetze(posten, melde);
  // Eine unbekannte Kategorie meldet schon die Codeliste (BR-CL-17/18), Regeln je Kategorie gibt es für sie nicht. Fehlt die Aufschlüsselung ganz, meldet das BR-CO-18.
  const bekannt = (z: Steuerzeile) => Object.hasOwn(KATEGORIE, z.kategorie);
  if (summen.length) pruefeAufschluesselung(posten.filter(bekannt), summen.filter(bekannt), ubl, melde, suche(root, ubl ? U_STEUER : C_STEUER).length > summen.length);
  pruefeKennungen(root, ubl, zeilen, melde);
}

function pruefeSaetze(posten: Steuerzeile[], melde: Melder): void {
  for (const { art, kategorie, satz, knoten } of posten) {
    const [wo, nr] = art === "position" ? ["Position", "05"] : art === "nachlass" ? ["Nachlass", "06"] : ["Zuschlag", "07"];
    if (kategorie === "S" && !(satz !== null && satz > BigInt(0))) melde("EN16931_STEUERSATZ", "BT-152", knoten, `${wo} mit Regelsteuersatz (S) braucht einen Steuersatz über 0 (${regel("S", nr)}).`);
    if (kategorie === "O" && satz !== null) melde("EN16931_STEUERSATZ", "BT-152", knoten, `${wo} ohne Steuerbarkeit (O) trägt keinen Steuersatz (${regel("O", nr)}).`);
    if (["Z", "E", "AE", "K", "G"].includes(kategorie) && satz !== BigInt(0)) melde("EN16931_STEUERSATZ", "BT-152", knoten, `${wo} der Kategorie ${mitName(kategorie)} braucht den Steuersatz 0 (${regel(kategorie, nr)}).`);
    if (mitSatz(kategorie) && kategorie !== "S" && !(satz !== null && satz >= BigInt(0))) melde("EN16931_STEUERSATZ", "BT-152", knoten, `${wo} der Kategorie ${mitName(kategorie)} braucht einen Steuersatz ab 0 (${regel(kategorie, nr)}).`);
  }
}

/**
 * Ob die amtliche Regel BR-x-01 anschlägt, wenn für eine Kategorie eine Zeile der Aufschlüsselung fehlt. In UBL verlangt sie bei S, L und M
 * wenigstens eine Zeile, sonst genau eine. In CII zählt sie bei S, L und M Positionen und Zeilen zusammen und verlangt zwei, bei O merkt sie nichts.
 */
function gruppenregelGreift(kategorie: string, posten: Steuerzeile[], summen: Steuerzeile[], ubl: boolean): boolean {
  const zeilen = summen.filter((s) => s.kategorie === kategorie).length;
  if (!mitSatz(kategorie)) return zeilen !== 1 && (ubl || kategorie !== "O");
  if (ubl) return zeilen === 0;
  const eigene = posten.filter((p) => p.kategorie === kategorie), positionen = eigene.filter((p) => p.art === "position").length;
  return [positionen, eigene.length - positionen].some((n) => n > 0 && n + zeilen < 2);
}

/** @param ohneKategorie In der Aufschlüsselung steht eine Zeile ohne Kategorie; das meldet BR-47. */
function pruefeAufschluesselung(posten: Steuerzeile[], summen: Steuerzeile[], ubl: boolean, melde: Melder, ohneKategorie: boolean): void {
  const gruppe = (z: Steuerzeile) => z.kategorie + (mitSatz(z.kategorie) ? `|${z.satz}` : "");
  const nachGruppe = new Map<string, Steuerzeile[]>();
  for (const p of posten) nachGruppe.set(gruppe(p), [...(nachGruppe.get(gruppe(p)) ?? []), p]);
  const vorhanden = new Set(summen.map(gruppe));
  for (const [schluessel, [p]] of nachGruppe) if (p && !vorhanden.has(schluessel) && p.kategorie !== "B") {
    const greift = gruppenregelGreift(p.kategorie, posten, summen, ubl);
    // Fehlt oder stimmt der Satz an der Position nicht oder fehlt er in der Aufschlüsselung, ist das schon gemeldet (BR-x-05 bis 07, BR-48).
    const satzFehlt = mitSatz(p.kategorie) && (p.satz === null || p.satz < BigInt(p.kategorie === "S" ? 1 : 0) || summen.some((s) => s.kategorie === p.kategorie && s.satz === null));
    if (!greift && (satzFehlt || ohneKategorie)) continue;
    melde("EN16931_STEUERGRUPPE", "BG-23", p.knoten, `Zur Kategorie ${mitName(p.kategorie)}${mitSatz(p.kategorie) && !satzFehlt ? " mit " + prozent(p.satz) : ""} fehlt die Zeile in der Steueraufschlüsselung${greift ? ` (${regel(p.kategorie, "01")})` : ""}.`, greift ? "fehler" : "warnung");
  }

  // Nur Kategorien mit eigenem Steuersatz dürfen mehrere Zeilen haben.
  for (const kategorie of new Set(summen.map((s) => s.kategorie))) {
    const zweite = mitSatz(kategorie) || kategorie === "B" ? undefined : summen.filter((s) => s.kategorie === kategorie)[1];
    if (zweite) melde("EN16931_STEUERGRUPPE", "BG-23", zweite.knoten, `Die Steueraufschlüsselung enthält mehrere Zeilen der Kategorie ${mitName(kategorie)}, erlaubt ist genau eine (${regel(kategorie, "01")}).`);
  }

  // Eine Null mit Minuszeichen ist in CII für das amtliche Programm nicht 0: „-0.00“ schon in der Zeile, „-0“, sobald auch die Summe daraus besteht (BR-CO-14).
  const minusNull = (s: Steuerzeile) => !ubl && s.steuer === 0 && /^-/.test(erster(s.knoten, "CalculatedAmount") ?? "");
  const summeNegativ = summen.every(minusNull);
  for (const s of summen) {
    const { kategorie, knoten } = s, eigene = nachGruppe.get(gruppe(s)) ?? [];
    // Steht um die Kategorie der Zeile Leerraum, wendet das amtliche Programm in CII keine Regel dieser Kategorie an.
    if (!ubl && suche(knoten, "CategoryCode").some((t) => t.roh !== t.wert)) continue;
    if (s.betrag !== null && !(mitSatz(kategorie) && s.satz === null) && eigene.every((p) => p.betrag !== null)) {
      const soll = eigene.reduce((a, p) => a + (p.art === "nachlass" ? -p.betrag! : p.betrag!), 0);
      const weicht = Math.abs(soll - s.betrag), grenze = basisGrenze(kategorie, ubl), zuWeit = grenze !== null && weicht >= grenze && !(grenze === 100 && weicht === 100 && geradeNochErlaubt(s.betrag, soll, ubl));
      if (weicht >= 1) melde("EN16931_STEUERBASIS", "BT-116", knoten, `Bemessungsgrundlage ${euro(s.betrag)} für Kategorie ${kategorie} (${prozent(s.satz)}) passt nicht zur Summe der Positionen, Nachlässe und Zuschläge: ${euro(soll)} (${regel(kategorie, "08")}).`, zuWeit ? "fehler" : "warnung");
    }
    if (!mitSatz(kategorie) && kategorie !== "B" && (s.steuer || (minusNull(s) && (summeNegativ || erster(knoten, "CalculatedAmount")!.includes("."))))) melde("EN16931_STEUERBETRAG_NULL", "BT-117", knoten, `Bei Kategorie ${mitName(kategorie)} muss der Steuerbetrag 0 sein (${minusNull(s) && !erster(knoten, "CalculatedAmount")!.includes(".") ? "BR-CO-14" : regel(kategorie, "09")}).`);
    if (["E", "AE", "K", "G", "O"].includes(kategorie) && !s.grund) melde("EN16931_BEFREIUNGSGRUND", "BT-120/BT-121", knoten, `Bei Kategorie ${mitName(kategorie)} fehlt der Grund der Steuerbefreiung (${regel(kategorie, "10")}).`);
    if (["S", "Z", "L", "M"].includes(kategorie) && s.grund) melde("EN16931_BEFREIUNGSGRUND_ZUVIEL", "BT-120/BT-121", knoten, `Bei Kategorie ${mitName(kategorie)} darf kein Befreiungsgrund stehen (${regel(kategorie, "10")}).`);
  }
}

function pruefeKennungen(root: XmlNode, ubl: boolean, zeilen: Steuerzeile[], melde: Melder): void {
  const [verkaeufer, kaeufer, vertreter, ustId] = ubl ? [U_VERKAEUFER, U_KAEUFER, U_VERTRETER, U_USTID] : [C_VERKAEUFER, C_KAEUFER, C_VERTRETER, C_USTID];
  const ustVerkaeufer = hat(root, `${verkaeufer}/${ustId} | ${vertreter}/${ustId}`), ustKaeufer = hat(root, `${kaeufer}/${ustId}`);
  const erste = new Map<string, XmlNode>();
  for (const z of zeilen) if (!erste.has(z.kategorie)) erste.set(z.kategorie, z.knoten);
  const wenn = (kategorie: string, bedingung: boolean, code: string, feld: string, meldung: string) => { const k = erste.get(kategorie); if (k && bedingung) melde(code, feld, k, meldung); };

  const steuerlich = ["S", "Z", "E", "AE", "L", "M"].find((k) => erste.has(k));
  if (steuerlich && !ustVerkaeufer && !hat(root, `${verkaeufer}/${ubl ? "PartyTaxScheme/CompanyID" : "SpecifiedTaxRegistration/ID"}`))
    melde("EN16931_STEUERKENNUNG", "BT-31/BT-32/BT-63", erste.get(steuerlich)!, `Der Verkäufer nennt weder USt-IdNr. noch Steuernummer, Kategorie ${mitName(steuerlich)} verlangt eine davon (${regel(steuerlich, "02")}).`);
  for (const k of ["K", "G"]) wenn(k, !ustVerkaeufer, "EN16931_USTID_VERKAEUFER", "BT-31", `Kategorie ${mitName(k)} verlangt die USt-IdNr. des Verkäufers (${regel(k, "02")}).`);
  wenn("K", !ustKaeufer, "EN16931_USTID_KAEUFER", "BT-48", "Eine innergemeinschaftliche Lieferung verlangt die USt-IdNr. des Käufers (BR-IC-02).");
  wenn("AE", !ustKaeufer && !hat(root, `${kaeufer}/${ubl ? "PartyLegalEntity/CompanyID" : "SpecifiedLegalOrganization/ID"}`), "EN16931_USTID_KAEUFER", "BT-48", "Reverse Charge verlangt die USt-IdNr. oder Registernummer des Käufers (BR-AE-02).");
  wenn("O", ustVerkaeufer || ustKaeufer, "EN16931_KATEGORIE_O", "BT-31/BT-48", "Bei nicht steuerbaren Umsätzen (O) darf keine USt-IdNr. stehen. Für Kleinunternehmer nach § 19 UStG gehört die Kategorie E in die Rechnung (BR-O-02).");
  wenn("O", zeilen.some((z) => z.art === "summe" && z.kategorie === "O") && zeilen.some((z) => z.kategorie !== "O"), "EN16931_KATEGORIE_O", "BG-23", "Nicht steuerbare Umsätze (O) lassen sich nicht mit anderen Steuerkategorien mischen (BR-O-11 bis BR-O-14).");
  wenn("B", suche(root, ubl ? "//IdentificationCode" : "//CountryID").some((l) => l.wert !== "IT"), "EN16931_KATEGORIE_B", "BT-151", "Split Payment (B) gilt nur für Rechnungen innerhalb Italiens (BR-B-01).");
  wenn("B", erste.has("S"), "EN16931_KATEGORIE_B", "BT-151", "Split Payment (B) steht nicht zusammen mit dem Regelsteuersatz (S) in einer Rechnung (BR-B-02).");
  if (!zeilen.some((z) => z.art === "summe" && z.kategorie === "K")) return;
  wenn("K", !hat(root, ubl ? "Delivery/ActualDeliveryDate | InvoicePeriod" : `${LIEFERUNG}/ActualDeliverySupplyChainEvent/OccurrenceDateTime | ${ABRECHNUNG}/BillingSpecifiedPeriod`), "EN16931_IG_LIEFERUNG", "BT-72/BG-14", "Eine innergemeinschaftliche Lieferung verlangt Lieferdatum oder Zeitraum (BR-IC-11).");
  wenn("K", !hat(root, ubl ? `${U_LIEFERORT}/Country/IdentificationCode` : `${C_LIEFERORT}/CountryID`), "EN16931_IG_LIEFERUNG", "BT-80", "Eine innergemeinschaftliche Lieferung verlangt das Zielland (BR-IC-12).");
}
