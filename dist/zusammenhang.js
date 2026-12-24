/**
 * Zusammenhänge zwischen Angaben, die sich nicht als „Element fehlt“ schreiben lassen: Kennung, Währungen, Zeiträume,
 * Preise, Nachkommastellen, Einmal-Angaben, Zahlung, Skonto und Anlagen.
 */
import { tagAus } from "./aufbau.js";
import { inListe } from "./codelisten.js";
import { pruefeLeerraum } from "./leerraum.js";
import { parseXmlScaled } from "./math.js";
import { erster, hat, suche } from "./pfad.js";
import { ABRECHNUNG, CP, C_STEUER, C_VERKAEUFER, C_ZAHLUNG, EINMAL, INFOBETRAEGE, UP, U_STEUER, U_VERKAEUFER, VERTRAG, up } from "./pflicht-regeln.js";
import { ohneRand } from "./xml.js";
const XRECHNUNG = "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0";
/** Kennungen (BT-24), für die das amtliche Programm Prüfregeln hat: scenarios.xml der Prüfkonfiguration 3.0.2. */
const SZENARIEN = new Set(["urn:cen.eu:en16931:2017", XRECHNUNG, `${XRECHNUNG}#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0`, `${XRECHNUNG}#compliant#urn:xeinkauf.de:kosit:xrechnung:cvd_0.9`]);
const zahl = (wert) => { const s = parseXmlScaled(wert ?? null); return s === null ? null : Number(s) / 1e8; };
const ungleich = (treffer, als) => treffer.find((t) => t[als] !== treffer[0]?.[als]);
/** @param streng false bei ZUGFeRD EXTENDED: Dort dürfen sich Angaben wiederholen, die in der Norm nur einmal stehen. */
export function pruefeZusammenhang(root, ubl, xr, streng, profil, melde) {
    const r = { root, ubl, xr, profil, melde,
        waehrung: erster(root, ubl ? "DocumentCurrencyCode" : `${ABRECHNUNG}/InvoiceCurrencyCode`), steuerwaehrung: erster(root, ubl ? "TaxCurrencyCode" : `${ABRECHNUNG}/TaxCurrencyCode`) };
    pruefeKennungen(r);
    if (streng)
        pruefeEinmal(r);
    if (streng && !ubl)
        for (const { knoten } of suche(root, `${ABRECHNUNG}/SpecifiedLogisticsServiceCharge`))
            melde("EN16931_VERSANDKOSTEN", "BG-21", knoten, "Versandkosten stehen in der Gruppe SpecifiedLogisticsServiceCharge. Sie zählt nur in ZUGFeRD EXTENDED, sonst übergeht sie das amtliche Prüfprogramm. Die Kosten gehören als Zuschlag (SpecifiedTradeAllowanceCharge) oder als eigene Position in die Rechnung (CII-SR-396).", "warnung");
    pruefeSteuersummen(r);
    pruefeZeitraeume(r);
    pruefePreise(r);
    pruefeNachkommastellen(r);
    pruefeZahlung(r);
    if (xr)
        pruefeXRechnung(r);
    pruefeLeerraum(root, ubl, xr, streng, SZENARIEN.has(profil), melde);
}
function pruefeKennungen({ root, ubl, xr, profil, melde }) {
    // BT-24: Kennung einer Fassung der Norm. Das amtliche Programm vergleicht sie Zeichen für Zeichen.
    const fassung = /xrechnung_(\d+)\.(\d+)/i.exec(profil), gemeint = [...SZENARIEN].sort((a, b) => b.length - a.length).find((s) => profil.toLowerCase().startsWith(s.toLowerCase()));
    if (profil && !/^urn:(?:cen\.eu:en16931:2017(?:#|$)|factur-x\.eu:|zugferd\.de:)/i.test(profil))
        melde("EN16931_BT24_UNBEKANNT", "BT-24", root, `Die Kennung „${profil.slice(0, 60)}“ nennt keine Fassung der EN 16931. Prüfprogramme können die Rechnung nicht zuordnen.`);
    else if (gemeint && !SZENARIEN.has(profil) && (profil.length === gemeint.length || !/^#(?:compliant|conformant)#/i.test(profil.slice(gemeint.length))))
        melde("EN16931_BT24_UNBEKANNT", "BT-24", root, `Die Kennung „${profil.slice(0, 160)}“ ist falsch geschrieben. Richtig ist „${gemeint}“, das amtliche Prüfprogramm vergleicht Zeichen für Zeichen.`);
    else if (fassung && Number(fassung[1]) < 3)
        melde("XR_VERALTET", "BT-24", root, `Die Rechnung nennt XRechnung ${fassung[1]}.${fassung[2]}. Aktuell ist XRechnung 3.0, die amtliche Prüfung kennt ältere Fassungen nicht mehr.`, "warnung");
    // Das amtliche Programm prüft nur die Fassungen, für die es ein Szenario hat; alles andere (Peppol, ZUGFeRD BASIC und EXTENDED) lehnt es ungelesen ab.
    else if (profil && (!SZENARIEN.has(profil) || (root.localName === "CreditNote" && profil.endsWith("extension:xrechnung_3.0"))))
        melde("PROFIL_ZUSATZREGELN", "BT-24", root, `Für die Kennung „${profil.split(/[#:]/).pop().slice(0, 60)}“ hat das amtliche Prüfprogramm kein Szenario. Geprüft sind hier die Regeln der EN 16931${/xrechnung/i.test(profil) ? " und der XRechnung" : ""}, nicht mögliche Zusatzregeln dieser Fassung.`, "hinweis");
    else if (/:cvd_/.test(profil))
        melde("PROFIL_ZUSATZREGELN", "BT-24", root, "Die Zusatzregeln für die Beschaffung sauberer Fahrzeuge (CVD) sind hier nicht geprüft.", "hinweis");
    // Umsatzsteuer-Identifikationsnummern mit Ländercode (BR-CO-09)
    for (const { knoten, wert } of suche(root, ubl ? "//PartyTaxScheme[TaxScheme/ID=VAT]/CompanyID" : "//SpecifiedTaxRegistration/ID[@schemeID=VA]")) {
        if (wert && !inListe("ustLand", wert.slice(0, 2)))
            melde("EN16931_BR_CO09", "BT-31/BT-48/BT-63", knoten, `Die USt-IdNr. „${wert.slice(0, 20)}“ beginnt nicht mit einem Ländercode, zum Beispiel DE (BR-CO-09).`);
        if (!wert && !ubl && !xr)
            melde("EN16931_BR_CO09", "BT-31/BT-48/BT-63", knoten, "Das Feld für die USt-IdNr. ist leer (BR-CO-09).");
    }
    // Betreffcode in einer Bemerkung, in UBL als #XXX# vor dem Text (BR-CL-08)
    if (ubl)
        for (const { knoten, wert } of suche(root, "Note")) {
            const code = /^[^#]*#([^#]{3})#/.exec(wert)?.[1];
            if (code && !inListe("notiz", code))
                melde("EN16931_BR_CL08", "BT-21", knoten, `„${code}“ ist kein Betreffcode für eine Bemerkung (BR-CL-08).`);
        }
    // Ein Zahlungsempfänger steht nur in der Rechnung, wenn er nicht der Verkäufer ist (BR-17, UBL-SR-19 bis 21)
    const gleich = (a, b) => suche(root, a).some((x) => x.wert && suche(root, b).some((y) => y.wert === x.wert));
    const empfaenger = suche(root, ubl ? "PayeeParty" : `${ABRECHNUNG}/PayeeTradeParty`)[0];
    const selbst = !empfaenger ? undefined : !ubl ? (["Name", "ID", "SpecifiedLegalOrganization/ID"].some((n) => gleich(`${ABRECHNUNG}/PayeeTradeParty/${n}`, `${C_VERKAEUFER}/${n}`)) ? "BR-17" : undefined)
        : gleich("PayeeParty/PartyName/Name", `${U_VERKAEUFER}/PartyName/Name`) || gleich("PayeeParty/PartyIdentification/ID", `${U_VERKAEUFER}/PartyIdentification/ID`) ? "BR-17"
            : gleich("PayeeParty/PartyName/Name", `${U_VERKAEUFER}/PartyLegalEntity/RegistrationName`) ? "UBL-SR-19" : undefined;
    if (empfaenger && selbst)
        melde("EN16931_EMPFAENGER_GLEICH", "BG-10", empfaenger.knoten, `Der Zahlungsempfänger ist der Verkäufer selbst. Die Angabe gehört nur in die Rechnung, wenn jemand anderes das Geld bekommt (${selbst}).`);
}
function pruefeEinmal({ root, ubl, xr, melde }) {
    const zuOft = (knoten, was, regel, stufe) => {
        const weg = was.split(" | ")[0], name = weg.split("/").pop().split("[")[0];
        melde("EN16931_NUR_EINMAL", name, knoten, `${weg.replace(/\[[^\]]*\]/g, "").replace(/^\/\//, "")} darf nur einmal vorkommen (${regel}).`, stufe);
    };
    for (const [regel, wo, was, nur] of ubl ? EINMAL.UBL : EINMAL.CII)
        for (const { knoten } of suche(root, wo)) {
            const zweite = suche(knoten, was)[1];
            if (zweite)
                zuOft(zweite.knoten, was, regel, nur === "xr" && !xr ? "warnung" : undefined);
        }
    const dritte = ubl ? suche(root, `${U_VERKAEUFER}/PartyTaxScheme`)[2] : undefined;
    if (dritte)
        zuOft(dritte.knoten, "PartyTaxScheme", "UBL-SR-42");
    // Angaben, die sich wiederholen dürfen, dann aber überall gleich lauten müssen
    const einheitlich = ubl ? [
        ["EN16931_ZAHLARTEN", "BT-81", "//PaymentMeansCode", "Zahlungsart", "UBL-SR-47"], ["EN16931_ZAHLARTEN", "BT-83", "//PaymentID", "Verwendungszweck", "UBL-SR-44"],
    ] : [
        ["EN16931_ZAHLARTEN", "BT-81", `${C_ZAHLUNG}/TypeCode`, "Zahlungsart", "CII-SR-467"], ["EN16931_ZAHLARTEN", "BT-82", `${C_ZAHLUNG}/Information`, "Beschreibung der Zahlungsart", "CII-SR-468"], ["EN16931_ZAHLARTEN", "BT-8", "//ApplicableTradeTax/DueDateTypeCode", "Zeitpunkt der Steuerentstehung", "CII-SR-462"],
    ];
    for (const [code, feld, pfad, name, regel] of einheitlich) {
        // Nur bei Zahlungsart und Beschreibung in CII sieht die amtliche Regel über Leerraum am Rand hinweg.
        const alle = suche(root, pfad), andere = ungleich(alle, /^CII-SR-46[78]$/.test(regel) ? "wert" : "roh");
        if (andere)
            melde(code, feld, andere.knoten, `${name}: Die Rechnung nennt „${alle[0].wert.slice(0, 24)}“ und „${andere.wert.slice(0, 24)}“${andere.wert === alle[0].wert ? ", einmal mit und einmal ohne Leerraum am Rand" : ""}, erlaubt ist nur eine Angabe (${regel}).`);
    }
    const zweiterName = ubl ? suche(root, "PaymentMeans/PaymentMeansCode/@name")[1] : undefined;
    if (zweiterName)
        melde("EN16931_NUR_EINMAL", "BT-82", zweiterName.knoten, "Die Beschreibung der Zahlungsart darf nur einmal vorkommen (UBL-SR-46).");
}
/** Gesamtbeträge der Umsatzsteuer in Rechnungs- und Steuerwährung (BR-53, BR-CO-15, PEPPOL-EN16931-R005, R053 bis R055) */
function pruefeSteuersummen({ root, ubl, xr, waehrung, steuerwaehrung, melde }) {
    const summen = suche(root, ubl ? "TaxTotal/TaxAmount" : `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation/TaxTotalAmount`);
    const erste = summen[0], in_ = (w) => summen.filter((t) => ohneRand(t.knoten.attrs.currencyID ?? "") === w);
    if (steuerwaehrung && erste && !in_(steuerwaehrung).length)
        melde("EN16931_BR53", "BT-111", erste.knoten, `Als Steuerwährung ist ${steuerwaehrung.slice(0, 3)} angegeben, der Steuerbetrag in dieser Währung fehlt (BR-53).`);
    // Ohne Steuer darf der Gesamtbetrag entfallen (BT-110 ist im Standard freigestellt).
    const mitSteuer = suche(root, ubl ? `${U_STEUER}/TaxAmount` : `${C_STEUER}/CalculatedAmount`).some((s) => (zahl(s.wert) ?? 0) !== 0);
    if (waehrung && !erste && mitSteuer && hat(root, ubl ? "TaxTotal" : `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation`))
        melde("EN16931_BT110", "BT-110", root, "Der Gesamtbetrag der Umsatzsteuer fehlt (BR-CO-15).");
    else if (waehrung && erste && !in_(waehrung).length)
        melde("EN16931_BT110", "BT-110", erste.knoten, `Der Gesamtbetrag der Umsatzsteuer fehlt in der Rechnungswährung ${waehrung.slice(0, 3)} (BR-CO-15).`);
    // Zweimal in der Rechnungswährung: Für die XRechnung melden das die Regeln R053 und R054 darunter. In CII rechnet BR-CO-15 nicht nach, wenn Brutto gleich Netto ist.
    const doppelt = xr || !waehrung ? undefined : in_(waehrung)[1];
    if (doppelt) {
        const [netto, brutto] = ["TaxBasisTotalAmount", "GrandTotalAmount"].map((n) => zahl(erster(root, `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation/${n}`)));
        melde("EN16931_NUR_EINMAL", "BT-110", doppelt.knoten, "Der Gesamtbetrag der Umsatzsteuer darf in der Rechnungswährung nur einmal vorkommen (BR-CO-15).", !ubl && netto === brutto ? "warnung" : "fehler");
    }
    if (!ubl)
        for (const { knoten } of summen)
            if (knoten.attrs.currencyID === undefined)
                melde("AUFBAU_WAEHRUNG", "BT-110", knoten, `Beim Betrag <${knoten.name}> fehlt die Währung (Attribut currencyID).`, "warnung");
    if (!xr)
        return;
    if (steuerwaehrung && steuerwaehrung === waehrung)
        melde("XR_R005", "BT-6", root, `Eine Steuerwährung gehört nur in die Rechnung, wenn sie von der Rechnungswährung ${steuerwaehrung.slice(0, 3)} abweicht (PEPPOL-EN16931-R005).`);
    const a = zahl(in_(waehrung)[0]?.wert), zweite = in_(steuerwaehrung)[0], b = zahl(zweite?.wert);
    if (steuerwaehrung && zweite && a !== null && b !== null && a * b < 0)
        melde("XR_R055", "BT-111", zweite.knoten, "Die Steuerbeträge in Rechnungs- und Steuerwährung haben verschiedene Vorzeichen (PEPPOL-EN16931-R055).");
    if (ubl) {
        const mit = suche(root, "TaxTotal[TaxSubtotal]").length, ohne = suche(root, "TaxTotal[!TaxSubtotal]").length;
        if (mit > 1)
            melde("XR_R053", "BG-23", root, "Die Steueraufschlüsselung darf nur einmal vorkommen (PEPPOL-EN16931-R053).");
        if (ohne !== (steuerwaehrung ? 1 : 0) && mit)
            melde("XR_R054", "BT-111", root, steuerwaehrung ? "Der Steuerbetrag in der Steuerwährung muss genau einmal ohne Aufschlüsselung stehen (PEPPOL-EN16931-R054)." : "Ein zweiter Steuerbetrag ist nur mit eigener Steuerwährung (BT-6) erlaubt (PEPPOL-EN16931-R054).");
    }
    else if (waehrung) {
        const eigene = in_(waehrung).length;
        if (eigene > 1)
            melde("XR_R053", "BT-110", root, "Der Steuerbetrag in der Rechnungswährung darf nur einmal vorkommen (PEPPOL-EN16931-R053).");
        if (summen.filter((t) => t.knoten.attrs.currencyID !== undefined).length - eigene !== (steuerwaehrung ? 1 : 0))
            melde("XR_R054", "BT-111", root, "Ein zweiter Steuerbetrag gehört genau dann in die Rechnung, wenn eine eigene Steuerwährung (BT-6) angegeben ist (PEPPOL-EN16931-R054).");
    }
}
/** Zeiträume (BR-29, BR-30, PEPPOL-EN16931-R110/R111) und Zeitpunkt der Steuerentstehung (BR-CO-03) */
function pruefeZeitraeume({ root, ubl, xr, melde }) {
    const zeitraum = (k) => [tagAus(suche(k, ubl ? "StartDate" : "StartDateTime")[0]?.knoten), tagAus(suche(k, ubl ? "EndDate" : "EndDateTime")[0]?.knoten)];
    const gesamt = suche(root, ubl ? "InvoicePeriod" : `${ABRECHNUNG}/BillingSpecifiedPeriod`)[0];
    const [von, bis] = gesamt ? zeitraum(gesamt.knoten) : [null, null];
    if (gesamt && von && bis && bis < von)
        melde("EN16931_BR29", "BT-73/BT-74", gesamt.knoten, "Der Abrechnungszeitraum endet vor seinem Beginn (BR-29).");
    for (const { knoten } of suche(root, ubl ? up("InvoicePeriod") : `${CP}/SpecifiedLineTradeSettlement/BillingSpecifiedPeriod`)) {
        const [a, b] = zeitraum(knoten);
        if (a && b && b < a)
            melde("EN16931_BR30", "BT-134/BT-135", knoten, "Der Zeitraum einer Position endet vor seinem Beginn (BR-30).");
        else if (xr)
            for (const [falsch, was, nr] of [[a && von && a < von, "beginnt vor dem", "R110"], [b && bis && b > bis, "endet nach dem", "R111"]])
                if (falsch)
                    melde("XR_R110", "BG-26", knoten, `Der Zeitraum einer Position ${was} Abrechnungszeitraum (PEPPOL-EN16931-${nr}).`);
    }
    const tag = suche(root, ubl ? "TaxPointDate" : "//TaxPointDate")[0];
    if (tag && hat(root, ubl ? "InvoicePeriod/DescriptionCode" : "//DueDateTypeCode"))
        melde("EN16931_BR_CO03", "BT-7/BT-8", tag.knoten, "Der Zeitpunkt der Steuerentstehung steht als Datum und als Code in der Rechnung, erlaubt ist nur eins von beiden (BR-CO-03).");
}
/** Preise (BR-28, PEPPOL-EN16931-R046, R121, R130, BR-TMP-3) */
function pruefePreise({ root, ubl, xr, melde }) {
    const C = "SpecifiedLineTradeAgreement", NETTO = `${C}/NetPriceProductTradePrice`, BRUTTO = `${C}/GrossPriceProductTradePrice`;
    for (const { knoten } of suche(root, ubl ? UP : CP)) {
        const netto = zahl(erster(knoten, ubl ? "Price/PriceAmount" : `${NETTO}/ChargeAmount`)), brutto = zahl(erster(knoten, ubl ? "Price/AllowanceCharge/BaseAmount" : `${BRUTTO}/ChargeAmount`));
        const rabatt = zahl(erster(knoten, ubl ? "Price/AllowanceCharge/Amount" : `${BRUTTO}/AppliedTradeAllowanceCharge/ActualAmount`)) ?? 0;
        if (brutto !== null && brutto < 0)
            melde("EN16931_BR28", "BT-148", knoten, "Der Bruttopreis einer Position ist negativ (BR-28).");
        if (!xr)
            continue;
        if (brutto !== null && netto !== null && Math.abs(brutto - rabatt - netto) > 1e-6)
            melde("XR_R046", "BT-146/BT-147/BT-148", knoten, "Nettopreis einer Position ist nicht Bruttopreis minus Rabatt (PEPPOL-EN16931-R046).");
        const basis = suche(knoten, ubl ? "Price/BaseQuantity" : `${NETTO}/BasisQuantity | ${BRUTTO}/BasisQuantity`), einheit = suche(knoten, ubl ? "InvoicedQuantity/@unitCode | CreditedQuantity/@unitCode" : "SpecifiedLineTradeDelivery/BilledQuantity/@unitCode")[0]?.roh;
        for (const b of basis) {
            if ((zahl(b.wert) ?? 1) <= 0)
                melde("XR_R121", "BT-149", b.knoten, "Die Basismenge zum Preis muss größer als 0 sein (PEPPOL-EN16931-R121).");
            if (b.knoten.attrs.unitCode !== undefined && einheit !== undefined && b.knoten.attrs.unitCode !== einheit)
                melde("XR_R130", "BT-150", b.knoten, "Die Einheit der Basismenge weicht von der Einheit der Menge ab (PEPPOL-EN16931-R130).");
        }
        const [b1, b2] = basis;
        if (!ubl && b1 && b2 && zahl(b1.wert) !== zahl(b2.wert))
            melde("XR_BR_TMP3", "BT-149", b2.knoten, "Die Basismenge ist beim Netto- und beim Bruttopreis verschieden (BR-TMP-3).");
    }
}
/** Beträge der Summengruppe und die amtliche Regel, die ihre Nachkommastellen begrenzt */
const SUMMENREGEL = {
    LineExtensionAmount: "09", LineTotalAmount: "09", AllowanceTotalAmount: "10", ChargeTotalAmount: "11", TaxExclusiveAmount: "12", TaxBasisTotalAmount: "12", TaxInclusiveAmount: "14",
    GrandTotalAmount: "14", PrepaidAmount: "16", TotalPrepaidAmount: "16", PayableRoundingAmount: "17", RoundingAmount: "17", PayableAmount: "18", DuePayableAmount: "18"
};
/** Die amtliche Regel hängt vom Feld ab: BR-DEC-01 bis BR-DEC-28. Für alle übrigen Beträge gilt in UBL die Sammelregel UBL-DT-01. */
function nachkommaregel(k, eltern, position, { ubl, steuerwaehrung }) {
    const feld = k.localName, dec = (nr) => (nr ? `BR-DEC-${nr}` : undefined);
    const nummer = () => {
        switch (eltern.localName) {
            case "LegalMonetaryTotal":
            case "SpecifiedTradeSettlementHeaderMonetarySummation":
                if (feld !== "TaxTotalAmount")
                    return dec(SUMMENREGEL[feld]);
                if (steuerwaehrung && ohneRand(k.attrs.currencyID ?? "") === steuerwaehrung)
                    return dec("15");
                // Steht der Betrag auch in der Steuerwährung da, begnügt sich BR-DEC-13 mit diesem. Dann fällt erst auf, dass die Summe nicht stimmt.
                return eltern.children.filter((n) => n.localName === feld).length > 1 ? "BR-CO-14" : dec("13");
            case "InvoiceLine":
            case "CreditNoteLine":
            case "SpecifiedTradeSettlementLineMonetarySummation":
                return /^Line(?:Extension|Total)Amount$/.test(feld) ? dec("23") : undefined;
            case "TaxSubtotal":
            case "ApplicableTradeTax":
                return position ? undefined : dec(/^(?:Taxable|Basis)Amount$/.test(feld) ? "19" : /^(?:Tax|Calculated)Amount$/.test(feld) ? "20" : undefined);
            case "AllowanceCharge":
            case "SpecifiedTradeAllowanceCharge": {
                const zuschlag = /^(?:true|1)$/.test(erster(eltern, ubl ? "ChargeIndicator" : "ChargeIndicator/Indicator") ?? ""), grundbetrag = /^Bas(?:e|is)Amount$/.test(feld);
                return dec((position ? ["24", "25", "27", "28"] : ["01", "02", "05", "06"])[(zuschlag ? 2 : 0) + (grundbetrag ? 1 : 0)]);
            }
            default: return undefined;
        }
    };
    return nummer() ?? (ubl ? "UBL-DT-01" : undefined);
}
/** Beträge haben höchstens zwei Nachkommastellen, nur Preise dürfen mehr (BR-DEC-01 bis BR-DEC-28, UBL-DT-01, BR-DEX-13). */
function pruefeNachkommastellen(r) {
    const { root, melde } = r;
    const gehe = (k, eltern, position) => {
        if (["Price", "GrossPriceProductTradePrice", "NetPriceProductTradePrice"].includes(k.localName))
            return;
        if (k.localName.endsWith("Amount") && !INFOBETRAEGE.has(k.localName)) {
            const nachkomma = (text) => text.split(".").slice(1).join("."), nummer = nachkommaregel(k, eltern, position, r), regel = nummer ? ` (${nummer})` : "";
            // Beim Steuergesamtbetrag in CII vergleicht die amtliche Regel den Wert. Sonst zählt sie Zeichen, auch Leerraum hinter der Zahl.
            const stellen = k.localName === "TaxTotalAmount" ? nachkomma(k.text).replace(/0+$/, "") : nachkomma(k.text);
            if (stellen.length > 2)
                melde("EN16931_NACHKOMMASTELLEN", k.localName, k, `${k.localName} hat mehr als zwei Nachkommastellen: ${k.text.slice(0, 20)}${regel}.`);
            else if (k.localName !== "TaxTotalAmount" && nachkomma(k.roh ?? "").length > 2)
                melde("EN16931_NACHKOMMASTELLEN", k.localName, k, `Hinter dem Betrag ${k.text.slice(0, 20)} in ${k.localName} steht Leerraum. Das amtliche Prüfprogramm zählt ihn als Nachkommastellen${regel}.`);
        }
        for (const kind of k.children)
            gehe(kind, k, position || /^(?:InvoiceLine|CreditNoteLine|IncludedSupplyChainTradeLineItem)$/.test(k.localName));
    };
    gehe(root, root, false);
}
function pruefeZahlung({ root, ubl, melde }) {
    // Fälligkeit oder Zahlungsbedingungen bei offenem Betrag (BR-CO-25): steht in der Norm, die amtliche Prüfung setzt es nicht um, deshalb eine Warnung
    const offen = suche(root, ubl ? "LegalMonetaryTotal/PayableAmount" : `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation/DuePayableAmount`)[0];
    if (offen && (zahl(offen.wert) ?? 0) > 0 && !hat(root, ubl ? "//DueDate | //PaymentDueDate | //PaymentTerms/Note" : `${ABRECHNUNG}/SpecifiedTradePaymentTerms/DueDateDateTime | ${ABRECHNUNG}/SpecifiedTradePaymentTerms/Description`))
        melde("EN16931_BR_CO25", "BT-9/BT-20", offen.knoten, "Es ist ein Betrag offen, aber weder Fälligkeitsdatum noch Zahlungsbedingungen stehen in der Rechnung (BR-CO-25).", "warnung");
    for (const { knoten, wert } of suche(root, ubl ? "PaymentMeans/CardAccount/PrimaryAccountNumberID" : "//ApplicableTradeSettlementFinancialCard/ID"))
        if (wert.length > 10)
            melde("EN16931_BR51", "BT-87", knoten, "Die Rechnung enthält eine vollständige Kartennummer. Erlaubt sind höchstens die ersten sechs und die letzten vier Ziffern (BR-51).", ubl ? "warnung" : "fehler");
}
function pruefeXRechnung({ root, ubl, melde }) {
    // Skonto als eigene Zeile mit festem Aufbau und Zeilenumbruch danach (BR-DE-18)
    const bedingungen = suche(root, ubl ? "PaymentTerms/Note" : `${ABRECHNUNG}/SpecifiedTradePaymentTerms/Description`)[0];
    if (bedingungen) {
        const text = bedingungen.knoten.roh ?? bedingungen.knoten.text, skonto = text.split(/\r?\n/).filter((z) => z.trim().startsWith("#"));
        if (skonto.some((z) => !/^#SKONTO#TAGE=\d+#PROZENT=\d+\.\d{2}(?:#BASISBETRAG=-?\d+\.\d{2})?#$/.test(z.replace(/\s+/g, " ").trim())) || (skonto.length && !/^\s*\n/.test(text.split(/#.+#/).pop())))
            melde("XR_BR_DE18", "BT-20", bedingungen.knoten, "Die Skontoangabe hat nicht den verlangten Aufbau: je Zeile zum Beispiel #SKONTO#TAGE=14#PROZENT=2.00# und danach ein Zeilenumbruch (BR-DE-18).");
    }
    // Prozentuale Nachlässe und Zuschläge nachrechnen (PEPPOL-EN16931-R040)
    for (const { knoten } of suche(root, ubl ? `AllowanceCharge | ${up("AllowanceCharge")}` : "//SpecifiedTradeAllowanceCharge")) {
        const satz = zahl(erster(knoten, ubl ? "MultiplierFactorNumeric" : "CalculationPercent")), basis = zahl(erster(knoten, ubl ? "BaseAmount" : "BasisAmount")), betrag = zahl(erster(knoten, ubl ? "Amount" : "ActualAmount"));
        if (satz !== null && basis !== null && betrag !== null && Math.abs(basis * satz / 100 - betrag) > 0.02 + 1e-9)
            melde("XR_R040", "BT-92/BT-99", knoten, "Ein Nachlass oder Zuschlag passt nicht zu Grundbetrag und Prozentsatz (PEPPOL-EN16931-R040).");
    }
    // Rechnungsobjekt je Position nur mit Belegart 130 (PEPPOL-EN16931-R101)
    for (const { knoten } of suche(root, ubl ? up("DocumentReference") : `${CP}/SpecifiedLineTradeSettlement/AdditionalReferencedDocument`))
        if (erster(knoten, ubl ? "DocumentTypeCode" : "TypeCode") !== "130")
            melde("XR_R101", "BT-128", knoten, "Ein Objektverweis in der Position braucht die Belegart 130 (PEPPOL-EN16931-R101).");
    // Anlagen: vollständige Adresse und eindeutige Dateinamen (BR-TMP-2, BR-DE-22)
    for (const { knoten, wert } of suche(root, ubl ? "AdditionalDocumentReference/Attachment/ExternalReference/URI" : `${VERTRAG}/AdditionalReferencedDocument[TypeCode=916]/URIID`))
        if (wert && !/^[a-z][a-z0-9+.-]+:/i.test(knoten.roh ?? knoten.text))
            melde("XR_BR_TMP2", "BT-124", knoten, "Der Verweis auf eine externe Anlage beginnt nicht mit einem Schema wie https:// (BR-TMP-2). Ein Laufwerk oder ein Leerzeichen davor gilt nicht.");
        else if (/\s/.test(wert))
            melde("XR_LINK_LEERZEICHEN", "BT-124", knoten, "Die Adresse einer externen Anlage enthält ein Leerzeichen. Viele Programme schneiden den Link dort ab, sicher ist %20.", "hinweis");
    const namen = suche(root, ubl ? "AdditionalDocumentReference" : `${VERTRAG}/AdditionalReferencedDocument`).flatMap(({ knoten }) => suche(knoten, ubl ? "Attachment/EmbeddedDocumentBinaryObject/@filename" : "AttachmentBinaryObject/@filename").slice(0, 1));
    const doppelt = namen.find((n, i) => namen.findIndex((m) => m.wert === n.wert) < i);
    if (doppelt)
        melde("XR_BR_DE22", "BT-125", doppelt.knoten, "Zwei eingebettete Anlagen tragen denselben Dateinamen (BR-DE-22).");
    // IBAN bei SEPA, amtlich eine Warnung: Überweisung (58) und Lastschrift (59)
    for (const [feld, regel, pfad] of ubl ? [["BT-84", "BR-DE-19", "PaymentMeans[PaymentMeansCode=58]/PayeeFinancialAccount/ID"], ["BT-91", "BR-DE-20", "PaymentMeans[PaymentMeansCode=59]/PaymentMandate/PayerFinancialAccount/ID"]]
        : [["BT-84", "BR-DE-19", `${C_ZAHLUNG}[TypeCode=58]/PayeePartyCreditorFinancialAccount/IBANID`], ["BT-91", "BR-DE-20", `${C_ZAHLUNG}[TypeCode=59]/PayerPartyDebtorFinancialAccount/IBANID`]])
        for (const { knoten, wert } of suche(root, pfad))
            if (wert && !ibanGueltig(wert))
                melde("XR_IBAN", feld, knoten, `Die IBAN ist nicht gültig, die Prüfziffer passt nicht (${regel}).`, "warnung");
}
export function ibanGueltig(wert) {
    const iban = wert.replace(/\s/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban))
        return false;
    let rest = 0;
    for (const z of iban.slice(4) + iban.slice(0, 4))
        rest = Number(String(rest) + (/\d/.test(z) ? z : String(z.charCodeAt(0) - 55))) % 97;
    return rest === 1;
}
