/**
 * Aufbau einer E-Rechnung gegen das amtliche Schema (UBL 2.1, UN/CEFACT CII D16B): fehlende Pflichtelemente, unbekannte
 * Elemente und Attribute, falsche Namensräume, falsche Reihenfolge, zu viele Wiederholungen und Grunddatentypen.
 * Die Tabellen in amtliche-daten.ts sind aus den Schemadateien der KoSIT-Prüfkonfiguration erzeugt.
 */
import { CII_ATTRIBUTE, CII_AUFBAU, CII_FEST, CII_TYP, CII_VERBOTEN, UBL_ART, UBL_ATTRIBUTE, UBL_AUFBAU, UBL_TYP } from "./amtliche-daten.js";
import { ohneRand, type XmlNode } from "./xml.js";

/** Ein Befund am XML-Baum. `fehlt` nennt das vermisste Kind, damit dieselbe Lücke nicht zweimal gemeldet wird. */
export interface Fundstelle {
  stufe: Stufe;
  code: string;
  feld: string;
  knoten: XmlNode;
  fehlt?: string;
  meldung: string;
}

/** Nimmt einen Befund der Regelprüfung auf. */
export type Stufe = "fehler" | "warnung" | "hinweis";
export type Melder = (code: string, feld: string, knoten: XmlNode, meldung: string, stufe?: Stufe) => void;

interface Kind { gruppe: boolean; name: string; menge: string }

const UBL = "urn:oasis:names:specification:ubl:schema:xsd:";
const CII = "urn:un:unece:uncefact:data:standard:";
const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const WURZELN: Readonly<Record<string, string>> = { Invoice: `${UBL}Invoice-2`, CreditNote: `${UBL}CreditNote-2`, CrossIndustryInvoice: `${CII}CrossIndustryInvoice:100` };

/** Der Namensraum, in dem ein Element laut Schema steht. */
function namensraum(eltern: XmlNode, { gruppe, name }: Kind, ubl: boolean): string {
  if (ubl) return UBL + (name === "UBLExtensions" ? "CommonExtensionComponents-2" : gruppe ? "CommonAggregateComponents-2" : "CommonBasicComponents-2");
  return CII + (eltern.localName === "CrossIndustryInvoice" ? "CrossIndustryInvoice:100" : "ReusableAggregateBusinessInformationEntity:100");
}

const attributliste = (liste: Readonly<Record<string, string>>) => new Map(Object.entries(liste).flatMap(([attribute, namen]) => namen.split(" ").map((n) => [n, attribute.split(" ")] as const)));
const ERLAUBTE_ATTRIBUTE = { UBL: attributliste(UBL_ATTRIBUTE), CII: attributliste(CII_ATTRIBUTE) };
const TEXTATTRIBUTE = ["languageID", "languageLocaleID"];
const UBL_ARTEN = new Map(Object.entries(UBL_ART).filter(([art]) => art !== "betrag").flatMap(([art, namen]) => namen.split(" ").map((n) => [n, art] as const)));
const UBL_BETRAEGE = new Set((UBL_ART.betrag ?? "").split(" "));

/** In CII gesperrte Attribute: Namensende des Elements, dazu je Attribut die amtliche Regel. Es gilt die erste passende Zeile. */
const GESPERRTE_ATTRIBUTE: readonly { an: RegExp; attribute: Readonly<Record<string, string>> }[] = [
  { an: /^(?:GuidelineSpecifiedDocumentContextParameter\/ID|ExchangedDocument\/ID|AssociatedDocumentLineDocument\/LineID|SpecifiedTradeProduct\/SellerAssignedID)$/,
    attribute: { schemeName: "CII-DT-001", schemeAgencyName: "CII-DT-002", schemeDataURI: "CII-DT-003", schemeURI: "CII-DT-004", schemeID: "CII-DT-005", schemeAgencyID: "CII-DT-006", schemeVersionID: "CII-DT-007" } },
  { an: /^(?!TaxTotal).*Amount$/, attribute: { currencyID: "CII-DT-031", currencyCodeListVersionID: "CII-DT-032" } },
  { an: /Quantity$/, attribute: { unitCodeListID: "CII-DT-034", unitCodeListAgencyID: "CII-DT-035", unitCodeListAgencyName: "CII-DT-036" } },
  { an: /ID$/, attribute: { schemeName: "CII-DT-101", schemeAgencyName: "CII-DT-102", schemeDataURI: "CII-DT-103", schemeURI: "CII-DT-104" } },
  { an: /^TypeCode$/, attribute: { name: "CII-DT-008", listURI: "CII-DT-009" } },
];

/** Attributwerte, die das CII-Schema vorgibt, zum Beispiel Name und Herausgeber der Codeliste: Weglassen ist erlaubt, etwas anderes nicht. */
const VORGEGEBEN = new Map(Object.entries(CII_FEST).flatMap(([werte, namen]) => namen.split(" ").map((n) => [n, werte.split("|").map((w) => w.split("=") as [string, string])] as const)));

const listen = new Map<string, Kind[]>();
function kinderliste(aufbau: Readonly<Record<string, string>>, typ: string): Kind[] | null {
  const text = Object.hasOwn(aufbau, typ) ? aufbau[typ] : undefined;
  if (text === undefined) return null;
  let liste = listen.get(text);
  if (!liste) listen.set(text, (liste = [...text.matchAll(/(\/?)([A-Za-z]+)([!?+*])/g)].map(([, gruppe, name = "", menge = ""]) => ({ gruppe: gruppe === "/", name, menge }))));
  return liste;
}

export function gueltigerTag(wert: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wert) || wert.startsWith("0000")) return false;
  const ms = Date.parse(wert + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === wert;
}

/** Tag aus einem CII-Datum im Format 102 (JJJJMMTT) oder einem UBL-Datum, sonst null. */
export function tagAus(knoten: XmlNode | undefined): string | null {
  const wert = (knoten?.children.find((k) => k.localName === "DateTimeString") ?? knoten)?.text ?? "";
  const tag = /^\d{8}$/.test(wert) ? `${wert.slice(0, 4)}-${wert.slice(4, 6)}-${wert.slice(6)}` : wert.slice(0, 10);
  return gueltigerTag(tag) ? tag : null;
}

/** Prüft einen einfachen Wert. Rückgabe: Beschreibung des erwarteten Formats oder null. */
function formatfehler(art: string | undefined, wert: string): string | null {
  if (art === "t") return gueltigerTag(wert.replace(/(?:Z|[+-]\d{2}:\d{2})$/, "")) ? null : "ein Datum im Format JJJJ-MM-TT";
  if (art === "b") return /^(?:true|false|1|0)$/.test(wert) ? null : "true oder false";
  if (art === "x") return wert.replace(/\s/g, "").length % 4 === 0 && /^[A-Za-z0-9+/\s]+={0,2}\s*$/.test(wert) ? null : "eine Datei in Base64-Form";
  if (art === "d") return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(wert) ? null : "eine Zahl mit Punkt als Dezimaltrennzeichen";
  if (art === "z") return /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(wert) ? null : "eine Uhrzeit im Format HH:MM:SS";
  return null;
}

/**
 * @param streng false bei ZUGFeRD EXTENDED: Das Profil erlaubt Elemente über den Standard hinaus, dort zählen nur Pflichtelemente.
 * @param leereVerboten true bei XRechnung (PEPPOL-EN16931-R008), sonst nur eine Warnung.
 */
export function pruefeAufbau(root: XmlNode, streng: boolean, leereVerboten: boolean): Fundstelle[] {
  const syntax = root.localName === "CrossIndustryInvoice" ? "CII" : "UBL", ubl = syntax === "UBL";
  const [aufbau, typen] = ubl ? [UBL_AUFBAU, UBL_TYP] : [CII_AUFBAU, CII_TYP];
  const funde: Fundstelle[] = [];
  const melde = (code: string, knoten: XmlNode, eltern: string, kind: string, meldung: string, mehr: Partial<Fundstelle> = {}) =>
    funde.push({ stufe: "fehler", code, feld: `${eltern}/${kind}`, knoten, meldung, ...mehr });

  /** Attribute, die Schema oder amtliche Regeln an dieser Stelle nicht zulassen. xsi:nil gehört dazu: Kein Feld einer Rechnung darf damit als leer gelten. */
  const pruefeAttribute = (k: XmlNode, eltern: string, erlaubt: readonly string[]) => {
    const fremd = k.attrList.find((a) => a.name !== "xmlns" && a.prefix !== "xmlns" && (a.ns === XSI ? a.localName === "nil" : a.ns !== "" || !erlaubt.includes(a.localName)));
    if (fremd) melde("AUFBAU_ATTRIBUT", k, eltern, k.localName, `<${k.name}> darf das Attribut ${fremd.name} nicht tragen.`);
    else if (!ubl) {
      const gesperrt = GESPERRTE_ATTRIBUTE.find(({ an }) => an.test(an.source.includes("\\/") ? `${eltern}/${k.localName}` : k.localName))?.attribute ?? {}, zuviel = Object.keys(gesperrt).find((a) => k.attrs[a] !== undefined);
      if (zuviel) melde("AUFBAU_ATTRIBUT", k, eltern, k.localName, `<${k.name}> darf das Attribut ${zuviel} nicht tragen (${gesperrt[zuviel]}).`);
    }
  };

  const pruefeWert = (k: XmlNode, eltern: XmlNode, art: string | undefined) => {
    const wert = k.text;
    if (k.children.length === 0 && !wert) {
      // Ausnahmen der amtlichen Regel: leere Bestellnummer in UBL, leere Liefergruppe in CII.
      if ((k.localName === "ID" && eltern.localName === "OrderReference") || k.localName === "ApplicableHeaderTradeDelivery") return;
      // Ein leeres Datum, Kennzeichen oder eine leere Zahl verletzt schon das Schema.
      melde("AUFBAU_LEER", k, eltern.localName, k.localName, `Das Element <${k.name}> ist leer. Leere Elemente gehören nicht in die Rechnung (PEPPOL-EN16931-R008).`,
        { stufe: leereVerboten || (art && art !== "x") ? "fehler" : "warnung", fehlt: k.localName });
      return;
    }
    if (k.children.length && !art?.startsWith("#")) {
      melde("AUFBAU_INHALT", k, eltern.localName, k.localName, `<${k.name}> nimmt nur einen Wert auf, keine weiteren Elemente.`);
      return;
    }
    const erwartet = formatfehler(art, wert);
    if (erwartet) melde("AUFBAU_FORMAT", k, eltern.localName, k.localName, `<${k.name}> verlangt ${erwartet}.`);
    else if (art === "t" && leereVerboten && wert.length > 10) melde("AUFBAU_FORMAT", k, eltern.localName, k.localName, `<${k.name}> nennt eine Zeitzone. XRechnung empfiehlt nur das Datum, JJJJ-MM-TT (BR-TMP-6).`, { stufe: "warnung" });
    // Ein leeres Attribut meldet die Codeliste der Währungen.
    if (ubl && UBL_BETRAEGE.has(k.localName) && k.attrs.currencyID === undefined)
      melde("AUFBAU_WAEHRUNG", k, eltern.localName, k.localName, `Beim Betrag <${k.name}> fehlt die Währung (Attribut currencyID).`);
    if (!ubl) pruefeCii(k, eltern, art);
  };

  /** Datum und Kennzeichen stehen in CII in einem eigenen Unterelement. */
  const pruefeCii = (k: XmlNode, eltern: XmlNode, art: string | undefined) => {
    if (!art?.startsWith("#")) return;
    const erlaubt = art.includes("DateTimeString") ? "DateTimeString" : art.includes("Indicator") ? "Indicator" : "DateString";
    const [wert, zweiter] = k.children;
    if (!wert || zweiter || k.text || wert.localName !== erlaubt || wert.ns !== `${CII}${art === "#DateTimeString" ? "Qualified" : "Unqualified"}DataType:100`) {
      melde("AUFBAU_INHALT", k, eltern.localName, k.localName, `<${k.name}> verlangt genau ein Unterelement ${erlaubt}.`);
      return;
    }
    pruefeAttribute(wert, k.localName, erlaubt === "Indicator" ? [] : ["format"]);
    if (erlaubt === "Indicator") { if (formatfehler("b", wert.text)) melde("AUFBAU_FORMAT", wert, k.localName, wert.localName, `<${wert.name}> verlangt true oder false.`); }
    else if (wert.attrs.format !== "102" || !tagAus(wert)) {
      // Das amtliche Programm prüft bei format="102" nur die Schreibweise (CII-DT-097), der 31.02. fällt ihm nicht auf. Ohne format="102" scheitern
      // nur Rechnungsdatum und Zeiträume (BR-03, BR-29, BR-30), Steuerzeitpunkt und Datum der Vorrechnung prüft es gar nicht.
      const geschrieben = /^\d{4}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(wert.text);
      const noetig = wert.attrs.format === "102" ? !geschrieben : k.localName === "IssueDateTime" || (/^(?:Start|End)DateTime$/.test(k.localName) && eltern.children.length > 1);
      const stufe = leereVerboten && !wert.text ? "fehler" : /^(?:TaxPointDate|FormattedIssueDateTime)$/.test(k.localName) ? "warnung" : noetig ? "fehler" : "warnung";
      const nurLeer = !wert.text && /^(?:TaxPointDate|FormattedIssueDateTime)$/.test(k.localName);
      const regel = stufe === "warnung" ? "" : ` (${nurLeer ? "PEPPOL-EN16931-R008" : wert.attrs.format === "102" ? "CII-DT-097" : k.localName === "IssueDateTime" ? "BR-03" : inPosition ? "BR-30" : "BR-29"})`;
      melde("AUFBAU_FORMAT", wert, k.localName, wert.localName, geschrieben && wert.attrs.format === "102" ? `Den Tag „${wert.text}“ in <${wert.name}> gibt es im Kalender nicht.` : `<${wert.name}> verlangt ein Datum als JJJJMMTT mit format="102"${regel}.`, { stufe });
    }
  };

  let inPosition = false;
  const gehe = (knoten: XmlNode, typ: string) => {
    const liste = kinderliste(aufbau, typ);
    if (!liste) return;
    const anzahl = new Map<string, number>();
    let stand = 0;
    let reihenfolgeGemeldet = false;
    if (knoten.text) melde("AUFBAU_INHALT", knoten, knoten.localName, knoten.children[0]?.localName ?? "", `In <${knoten.name}> steht Text zwischen den Feldern: „${knoten.text.slice(0, 40)}“. Er gehört in keines davon.`);
    for (const k of knoten.children) {
      const stelle = liste.findIndex((e) => e.name === k.localName && k.ns === namensraum(knoten, e, ubl)), kind = liste[stelle];
      if (!kind) {
        const bekannt = liste.some((e) => e.name === k.localName), verbot = ubl || k.ns !== namensraum(knoten, { gruppe: false, name: k.localName, menge: "" }, false) ? undefined : CII_VERBOTEN[`${typ}.${k.localName}`];
        if (streng || bekannt) melde("AUFBAU_UNBEKANNT", k, knoten.localName, k.localName, bekannt
          ? `<${k.name}> steht im falschen Namensraum, das Präfix passt nicht zum Schema.` : `<${k.name}> ist in <${knoten.name}> nicht vorgesehen${verbot ? ` (${verbot})` : ""}.`);
        continue;
      }
      if (stelle < stand && streng && !reihenfolgeGemeldet) {
        reihenfolgeGemeldet = true;
        melde("AUFBAU_REIHENFOLGE", k, knoten.localName, k.localName, `<${k.name}> steht an der falschen Stelle: Laut Schema kommt es vor <${liste[stand]?.name}>.`);
      }
      stand = Math.max(stand, stelle);
      anzahl.set(k.localName, (anzahl.get(k.localName) ?? 0) + 1);
      if (kind.name === "UBLExtensions") continue; // eigene Zusätze des Ausstellers, das Schema lässt dort alles zu
      const eigen = Object.hasOwn(typen, k.localName) ? typen[k.localName] : undefined, art = kind.gruppe ? undefined : ubl ? UBL_ARTEN.get(k.localName) : eigen;
      if (streng) pruefeAttribute(k, knoten.localName, kind.gruppe || /^(?:[btz]$|#)/.test(art ?? "") ? [] : ERLAUBTE_ATTRIBUTE[syntax].get(k.localName) ?? ERLAUBTE_ATTRIBUTE[syntax].get(`${typ}.${k.localName}`) ?? TEXTATTRIBUTE);
      const anders = ubl ? undefined : (VORGEGEBEN.get(k.localName) ?? VORGEGEBEN.get(`${typ}.${k.localName}`))?.find(([a, soll]) => k.attrs[a] !== undefined && ohneRand(k.attrs[a]) !== soll);
      if (anders) melde("AUFBAU_ATTRIBUT", k, knoten.localName, k.localName, `<${k.name}> nennt im Attribut ${anders[0]} „${k.attrs[anders[0]]!.slice(0, 40)}“. Das Schema lässt dort nur „${anders[1]}“ zu, das Attribut kann auch entfallen.`);
      const vorher = funde.length;
      const position = k.localName === "IncludedSupplyChainTradeLineItem";
      if (position) inPosition = true;
      if (kind.gruppe && Object.hasOwn(aufbau, eigen ?? k.localName)) gehe(k, eigen ?? k.localName);
      if (position) inPosition = false;
      if (!kind.gruppe || (!k.children.length && funde.length === vorher)) pruefeWert(k, knoten, art);
    }
    for (const { name, menge } of liste) {
      const n = anzahl.get(name) ?? 0;
      if (n === 0 && (menge === "!" || menge === "+"))
        melde("AUFBAU_PFLICHTELEMENT", knoten, knoten.localName, name, `In <${knoten.name}> fehlt das Pflichtelement ${name}.`, { fehlt: name });
      if (n > 1 && (menge === "!" || menge === "?") && streng)
        melde("AUFBAU_ZU_OFT", knoten.children.filter((k) => k.localName === name)[1] ?? knoten, knoten.localName, name, `${name} darf in <${knoten.name}> nur einmal stehen, vorhanden sind ${n}.`);
    }
  };
  if (root.ns !== WURZELN[root.localName]) melde("AUFBAU_UNBEKANNT", root, root.localName, root.localName, `<${root.name}> steht nicht im Namensraum des Standards. Prüfprogramme erkennen die Datei deshalb nicht als Rechnung.`, { feld: root.localName });
  if (streng) pruefeAttribute(root, root.localName, []);
  const typangabe = root.attrList.find((a) => a.ns === XSI && a.localName === "type");
  if (typangabe && ohneRand(typangabe.value) !== `${root.prefix && `${root.prefix}:`}${root.localName}Type`) melde("AUFBAU_DATENTYP", root, root.localName, root.localName, `<${root.name}> nennt mit ${typangabe.name} einen Datentyp, den das Schema nicht kennt: „${typangabe.value.slice(0, 40)}“.`, { feld: root.localName });
  gehe(root, root.localName);
  return funde;
}
