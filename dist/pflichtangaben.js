/**
 * Pflichtangaben und Regeln einer E-Rechnung nach EN 16931 und XRechnung 3.0, für UBL und CII gleich geprüft.
 *
 *   amtliche-daten.ts    Schemata und Codelisten, aus der KoSIT-Prüfkonfiguration erzeugt
 *   aufbau.ts            Aufbau gegen das Schema: fehlende, unbekannte, vertauschte und leere Elemente, Formate, Attribute
 *   pflicht-regeln.ts    Tabelle: was vorhanden sein muss oder fehlen muss, welche Codes gelten, was nur einmal stehen darf
 *   steuerpruefung.ts    Steuerkategorien, Steuersätze, Aufschlüsselung, Befreiungsgründe
 *   zusammenhang.ts      Kennung, Währungen, Zeiträume, Preise, Nachkommastellen, Zahlung, Skonto, Anlagen
 *   leerraum.ts          Leerraum um Codes und Kennungen, den das amtliche Programm mitvergleicht
 *
 * Maßstab ist der amtliche Prüfer der KoSIT. Dessen Zusatzregeln für saubere Fahrzeuge (CVD) sind nicht enthalten.
 */
import { pruefeAufbau } from "./aufbau.js";
import { inListe } from "./codelisten.js";
import { istExtended, istGliederungszeile } from "./invoiceModel.js";
import { hat, suche } from "./pfad.js";
import { CP, PFLICHT, WERTE } from "./pflicht-regeln.js";
import { pruefeSteuer } from "./steuerpruefung.js";
import { pruefeZusammenhang } from "./zusammenhang.js";
/**
 * Prüft Aufbau, Pflichtangaben, Codelisten und Steueraufschlüsselung.
 * @param profil Kennung aus BT-24; XRechnung schaltet die deutschen Zusatzregeln ein, die ZUGFeRD-Profile MINIMUM und BASIC WL haben keine Positionen und gelten hier nicht als Rechnung nach EN 16931.
 * @param gemeldet Codes, die der Aufrufer schon gemeldet hat; dieselbe Lücke erscheint nur einmal.
 */
export function pruefePflichtangaben(root, profil, gemeldet = new Set()) {
    if (/:(?:minimum|basicwl)$/i.test(profil ?? ""))
        return [];
    const ubl = root.localName !== "CrossIndustryInvoice", xr = /(?:^|:)xrechnung_3\.\d+/i.test(profil ?? "");
    const ext = /extension:xrechnung/i.test(profil ?? "");
    const streng = !istExtended(profil);
    const funde = [];
    const melde = (code, feld, knoten, meldung, stufe) => { funde.push({ stufe: stufe ?? "fehler", code, feld, knoten, meldung }); };
    for (const r of PFLICHT) {
        const paar = ubl ? r.ubl : r.cii;
        if (!paar || (r.xr && !xr) || (r.ext !== undefined && r.ext !== ext) || (!streng && r.regel.startsWith("CII-DT")))
            continue;
        // Gruppen- und Infozeilen in ZUGFeRD EXTENDED tragen keine eigenen Preise.
        const leerReicht = (r.leerGilt === "beide" || (ubl && r.leerGilt === "ubl")) && (!xr || paar[1].startsWith("@"));
        for (const { knoten } of suche(root, paar[0]))
            if (hat(knoten, paar[1]) === Boolean(r.verboten)) {
                if (leerReicht && suche(knoten, paar[1]).length)
                    continue;
                if (!streng && paar[0] === CP && istGliederungszeile(knoten))
                    continue;
                const nummern = Object.entries(r.je ?? {}).filter(([angabe]) => hat(knoten, angabe)).map(([, nummer]) => nummer);
                const regel = nummern.length ? nummern.join(", ") : r.leer && suche(knoten, paar[1]).length ? r.leer : r.regel;
                funde.push({ stufe: r.stufe ?? "fehler", code: r.code, feld: r.feld, knoten, fehlt: r.verboten ? undefined : paar[1], meldung: `${r.de.replace(/\.$/, "")} (${regel}).` });
            }
    }
    for (const w of WERTE) {
        const pfad = ubl ? w.ubl : w.cii;
        if (pfad)
            for (const { knoten, wert, attribut } of suche(root, pfad)) {
                const stufe = w.mild?.(xr, ext) ? "warnung" : "fehler";
                const rand = wert.length < 200 ? /^[^!-~]|[^!-~]$/u.exec(wert)?.[0] : undefined, nackt = rand ? wert.replace(/^[^!-~]+|[^!-~]+$/gu, "") : wert;
                if (wert && !inListe(w.liste, wert, profil))
                    melde(w.code, w.feld, knoten, rand && inListe(w.liste, nackt, profil)
                        ? `Um den Code „${nackt.slice(0, 24)}“ steht ein unsichtbares Zeichen (U+${rand.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}${rand === "\u00A0" ? ", geschütztes Leerzeichen" : ""}). Es gehört für Prüfprogramme zum Code, und den gibt es so nicht (${w.regel}).`
                        : `„${wert.slice(0, 24)}“ ist ${w.de} (${w.regel}).`, stufe);
                // Leere Elemente meldet bei der XRechnung schon der Aufbau.
                if (!wert && (attribut || (!xr && !knoten.children.length)))
                    melde(w.code, w.feld, knoten, `In <${knoten.name}> fehlt der Code${attribut ? `, das Attribut ${pfad.split("@").pop()} ist leer` : ""} (${w.regel}).`, stufe);
            }
    }
    pruefeSteuer(root, ubl, streng, melde);
    pruefeZusammenhang(root, ubl, xr, streng, profil ?? "", melde);
    // Aufbau zuletzt: Was eine Regel schon als fehlend gemeldet hat, erscheint nicht noch einmal als Schemafehler.
    const bekannt = new Map(), fehlerhaft = new Set(funde.filter((f) => f.stufe === "fehler").map((f) => f.knoten));
    for (const f of funde)
        if (f.fehlt && f.stufe === "fehler")
            for (const weg of f.fehlt.split(" | "))
                bekannt.set(f.knoten, [...(bekannt.get(f.knoten) ?? []), weg]);
    for (const a of pruefeAufbau(root, streng, xr)) {
        if (a.fehlt && schonGemeldet(root, a, bekannt, gemeldet))
            continue;
        if (a.code === "AUFBAU_LEER" && a.stufe !== "fehler" && fehlerhaft.has(a.knoten))
            continue;
        // Dasselbe Rechnungsdatum meldet der Aufrufer schon, mit derselben Nummer.
        if (a.code === "AUFBAU_FORMAT" && a.feld === "IssueDateTime/DateTimeString" && gemeldet.has("EN16931_BT2_UNGUELTIG"))
            continue;
        funde.push(a);
    }
    // Lässt schon das Schema eine Angabe nur einmal zu, nennt das amtliche Programm allein diesen Verstoß.
    const zuOft = new Set(funde.filter((f) => f.code === "AUFBAU_ZU_OFT").map((f) => f.knoten));
    return buendle(funde.filter((f) => f.code !== "EN16931_NUR_EINMAL" || !zuOft.has(f.knoten)));
}
/** Lücken, die bmf2026.ts mit eigener Meldung nennt: Elternelement und Kind gegen deren Kennung. */
const EIGENE = {
    "Invoice/ID": "EN16931_BT1_FEHLT", "CreditNote/ID": "EN16931_BT1_FEHLT", "Invoice/IssueDate": "EN16931_BT2_UNGUELTIG", "CreditNote/IssueDate": "EN16931_BT2_UNGUELTIG",
    "Invoice/InvoiceLine": "EN16931_BR16_KEINE_POSITIONEN", "CreditNote/CreditNoteLine": "EN16931_BR16_KEINE_POSITIONEN", "LegalMonetaryTotal/PayableAmount": "EN16931_BT115_FEHLT",
    "Invoice/AccountingSupplierParty": "EN16931_BR06_VERKAEUFER", "CreditNote/AccountingSupplierParty": "EN16931_BR06_VERKAEUFER", "Invoice/AccountingCustomerParty": "EN16931_BR07_KAEUFER", "CreditNote/AccountingCustomerParty": "EN16931_BR07_KAEUFER",
    "Invoice/LegalMonetaryTotal": "EN16931_SUMMEN_FEHLEN", "CreditNote/LegalMonetaryTotal": "EN16931_SUMMEN_FEHLEN",
};
function schonGemeldet(root, a, bekannt, gemeldet) {
    if (gemeldet.has(EIGENE[a.feld] ?? ""))
        return true;
    for (const [knoten, wege] of bekannt)
        for (const weg of wege) {
            // Der fehlende Weg führt über das Elternelement des Schemabefunds: Beide meinen dieselbe Lücke.
            if (knoten === a.knoten && weg.split("/").some((s) => s.split("[")[0] === a.fehlt))
                return true;
            if (a.code === "AUFBAU_LEER" && suche(knoten, weg.replace(/\[[^\]]*\]/g, "")).some((t) => t.knoten === a.knoten))
                return true;
            if (a.code === "AUFBAU_PFLICHTELEMENT" && weg.split("/").pop().split("[")[0] === a.fehlt && suche(knoten, weg.replace(/\[[^\]]*\]/g, "").split("/").slice(0, -1).join("/")).some((t) => t.knoten === a.knoten))
                return true;
        }
    return false;
}
/** Gleiche Befunde zusammenfassen: eine Zeile je Mangel, mit Anzahl und den ersten Fundstellen. */
function buendle(funde) {
    const gruppen = new Map();
    for (const f of funde) {
        const s = `${f.stufe}|${f.code}|${f.feld}|${f.meldung}`;
        gruppen.set(s, [...(gruppen.get(s) ?? []), f]);
    }
    return [...gruppen.values()].map((g) => {
        const erste = g[0], zeilen = [...new Set(g.map((f) => f.knoten.line))].sort((a, b) => a - b);
        const zusatz = g.length > 1 ? ` Betrifft ${g.length} Stellen (Zeile ${zeilen.slice(0, 5).join(", ")}${zeilen.length > 5 ? " und weitere" : ""}).` : "";
        return { stufe: erste.stufe, code: erste.code, feld: erste.feld, zeile: zeilen[0], meldung: erste.meldung + zusatz };
    });
}
