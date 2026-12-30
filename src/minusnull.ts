/**
 * Die Null mit Minuszeichen, etwa „-0.00“. Sie entsteht, wenn ein Programm bei einem Betrag von null das Vorzeichen dreht.
 *
 * Wandelt eine amtliche Regel den Wert nicht ausdrücklich in eine Dezimalzahl um, rechnet das Prüfprogramm mit Gleitkommazahlen.
 * Dort ist -0 kleiner als 0 und ungleich 0: Die Rechnung fällt durch, obwohl jede Summe stimmt. Zwei Arten von Regeln:
 *   Vergleich mit 0 (= 0, >= 0)   „-0“ ohne Punkt gilt noch als 0, „-0.0“ und „-0.00“ nicht
 *   Vergleich mit einer Summe     Das Vorzeichen der Null muss auf beiden Seiten gleich sein, auch „-0“ fällt auf
 */
import type { Melder } from "./aufbau.js";
import type { Listenfassung } from "./codelisten.js";
import { erster, suche, type Treffer } from "./pfad.js";
import { ABRECHNUNG, CP, CP_ABRECHNUNG, C_STEUER, JA, NEIN, up } from "./pflicht-regeln.js";
import { regel } from "./steuerpruefung.js";
import type { XmlNode } from "./xml.js";

const SUMMEN = `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation`, KOPF = `${ABRECHNUNG}/SpecifiedTradeAllowanceCharge`, PREIS = `${CP}/SpecifiedLineTradeAgreement`;
export const minusNull = (wert: string | null | undefined): boolean => Boolean(wert?.startsWith("-")) && Number(wert) === 0;
const mitPunkt = (wert: string) => minusNull(wert) && wert.includes(".");

/** Kategorien, deren Regel den Steuersatz mit 0 vergleicht. In UBL rechnet sie nur bei IGIC (L) und IPSI (M) mit Gleitkommazahlen. */
const SATZ_CII = "Z,E,AE,K,G,L,M", SATZ_UBL = "L,M";

export function pruefeMinusNull(root: XmlNode, fassung: Listenfassung, melde: Melder): void {
  const ubl = fassung === "UBL", extended = fassung === "EXTENDED", gemeldet = new Set<XmlNode>();
  const fund = ({ knoten, wert }: Treffer, feld: string, nummer: string) => {
    if (gemeldet.has(knoten)) return;
    gemeldet.add(knoten);
    melde("EN16931_MINUS_NULL", feld, knoten, `In <${knoten.name}> steht „${wert.slice(0, 20)}“, eine Null mit Minuszeichen. Für das Prüfprogramm ist sie kleiner als 0, es lehnt die Rechnung ab (${nummer}). Richtig ist 0.00.`);
  };

  // Vergleich mit 0: Preise (nicht in EXTENDED, dort dürfen sie negativ sein), Steuersätze und in CII der Steuerbetrag ohne Steuer
  if (!extended) for (const [nummer, feld, pfad] of ubl ? [["BR-27", "BT-146", up("Price/PriceAmount")], ["BR-28", "BT-148", up("Price/AllowanceCharge/BaseAmount")]] as const
    : [["BR-27", "BT-146", `${PREIS}/NetPriceProductTradePrice/ChargeAmount`], ["BR-28", "BT-148", `${PREIS}/GrossPriceProductTradePrice/ChargeAmount`]] as const)
    for (const t of suche(root, pfad)) if (mitPunkt(t.wert)) fund(t, feld, nummer);
  const nummer = (kategorie: string, nr: string) => (extended && /^[LM]$/.test(kategorie) ? `BR-${kategorie === "L" ? "IG" : "IP"}-${nr}` : regel(kategorie, nr));
  const saetze = ubl ? [["05", "BT-152", up(`Item/ClassifiedTaxCategory[ID=${SATZ_UBL}]`)], ["06", "BT-96", `AllowanceCharge[ChargeIndicator=${NEIN}]/TaxCategory[ID=${SATZ_UBL}]`], ["07", "BT-103", `AllowanceCharge[ChargeIndicator=${JA}]/TaxCategory[ID=${SATZ_UBL}]`]] as const
    : [["05", "BT-152", `${CP_ABRECHNUNG}/ApplicableTradeTax[CategoryCode=${SATZ_CII}]`], ["06", "BT-96", `${KOPF}[ChargeIndicator/Indicator=${NEIN}]/CategoryTradeTax[CategoryCode=${SATZ_CII}]`], ["07", "BT-103", `${KOPF}[ChargeIndicator/Indicator=${JA}]/CategoryTradeTax[CategoryCode=${SATZ_CII}]`]] as const;
  for (const [nr, feld, pfad] of saetze) for (const { knoten } of suche(root, pfad)) for (const t of suche(knoten, ubl ? "Percent" : "RateApplicablePercent"))
    if (mitPunkt(t.wert)) fund(t, feld, nummer(erster(knoten, ubl ? "ID" : "CategoryCode") ?? "", nr));
  if (ubl) return;
  for (const { knoten } of suche(root, `${C_STEUER}[CategoryCode=Z,E,AE,K,G,O]`)) for (const t of suche(knoten, "CalculatedAmount")) if (mitPunkt(t.wert)) fund(t, "BT-117", regel(erster(knoten, "CategoryCode") ?? "", "09"));

  // Vergleich mit einer Summe
  const waehrung = erster(root, `${ABRECHNUNG}/InvoiceCurrencyCode`);
  const vergleiche = (summe: Treffer | undefined, posten: Treffer[], feld: string, einzeln: string, regelnummer: string, gerundet = false) => {
    if (!summe) return;
    // Das Programm der KoSIT zählt „-0“ als Posten mit Vorzeichen, ohne Posten vergleicht es wie mit einer festen 0. Bei ZUGFeRD ist beides umgekehrt.
    const kosit = fassung === "CII", links = !posten.length && kosit && !mitPunkt(summe.wert) ? Math.abs(Number(summe.wert)) : Number(summe.wert);
    const summiert = Math.round(posten.reduce((a, p) => a + (kosit || mitPunkt(p.wert) || !minusNull(p.wert) ? Number(p.wert) : 0), posten.length ? -0 : 0) * 100) / 100;
    const rechts = gerundet && summiert === 0 ? 0 : summiert;
    if (links !== 0 || rechts !== 0 || Object.is(links, rechts)) return;
    if (minusNull(summe.wert)) fund(summe, feld, regelnummer); else for (const p of posten) if (minusNull(p.wert)) fund(p, einzeln, regelnummer);
  };
  vergleiche(suche(root, `${SUMMEN}/TaxTotalAmount`).find((t) => t.knoten.attrs.currencyID === waehrung), suche(root, `${C_STEUER}/CalculatedAmount`), "BT-110", "BT-117", "BR-CO-14");
  if (extended) return;
  // BASIC wandelt Nachlässe und Zuschläge vor dem Addieren in Dezimalzahlen um, dort zählt nur das Vorzeichen der Summe.
  for (const [feld, einzeln, name, welche, nr] of [["BT-107", "BT-92", "AllowanceTotalAmount", NEIN, "BR-CO-11"], ["BT-108", "BT-99", "ChargeTotalAmount", JA, "BR-CO-12"]] as const)
    vergleiche(suche(root, `${SUMMEN}/${name}`)[0], suche(root, `${KOPF}[ChargeIndicator/Indicator=${welche}]`).flatMap(({ knoten }) => suche(knoten, "ActualAmount").slice(0, 1)), feld, einzeln, nr, fassung === "BASIC");
  // Die Bemessungsgrundlage vergleicht nur die Regel zu S und O unmittelbar mit der Summe, die übrigen lassen einen Euro Abstand zu, BASIC überall.
  if (fassung === "CII") for (const { knoten } of suche(root, `${C_STEUER}[CategoryCode=S,O]`)) for (const t of suche(knoten, "BasisAmount")) if (minusNull(t.wert)) fund(t, "BT-116", regel(erster(knoten, "CategoryCode") ?? "", "08"));
}
