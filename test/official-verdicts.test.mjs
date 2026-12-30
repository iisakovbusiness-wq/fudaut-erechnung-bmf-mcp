/**
 * Vergleicht das Prüfergebnis mit dem Urteil des amtlichen KoSIT-Validators (XRechnung-Konfiguration 3.0.2 vom 31.08.2026), im zweiten Test
 * bei den Profilen BASIC und EXTENDED mit den Regeln von ZUGFeRD 2.6, ausgeführt mit der Mustang-CLI 2.27.0.
 * scripts/erechnung/amtliche-faelle.json speichert jede Rechnung als kleine Änderung an einer von 14 Grundrechnungen, dazu das amtliche Urteil:
 * leer = angenommen, sonst die Regeln aus dem amtlichen Bericht. Grundlage ist die XRechnung-Testsuite der KoSIT (Apache License 2.0), siehe NOTICE.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { regelVon } from "../dist/fehlercode-links.js";
import { checkBmf2026Erechnung } from "../dist/index.js";

const lade = (name) => JSON.parse(fs.readFileSync(new URL(`../scripts/erechnung/${name}`, import.meta.url), "utf8"));
const daten = lade("amtliche-faelle.json");

function rechnung([, basis, aenderungen], sammlung = daten) {
  let text = sammlung.basen[basis];
  for (const [stelle, weg, neu] of [...aenderungen].reverse()) text = text.slice(0, stelle) + neu + text.slice(stelle + weg);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${text}`;
}

const verschiedene = (sammlung) => new Set(sammlung.faelle.map((f) => rechnung(f, sammlung))).size;

test("KoSIT-Vergleich: jede amtlich abgelehnte Rechnung hat Fehler, jede angenommene keinen, und jede genannte Regel steht im amtlichen Bericht", async (t) => {
  const uebersehen = [], fehlalarm = [], ohneHinweis = [], falscheRegel = [];
  let abgelehnt = 0, angenommen = 0, nurHinweis = 0, verglichen = 0;
  assert.equal(verschiedene(daten), daten.faelle.length, "Ein Fall steht doppelt in der Sammlung");
  for (const fall of daten.faelle) {
    const [name, , , urteil] = fall;
    const res = await checkBmf2026Erechnung({ xml: rechnung(fall) });
    // Für die Kennung gibt es kein amtliches Prüfszenario, oder es verlangt die Zusatzregeln für saubere Fahrzeuge (CVD): Das Ergebnis muss darauf hinweisen
    if (urteil === "kein Szenario" || urteil.startsWith("BR-DE-CVD")) {
      nurHinweis++;
      if (res.ok && !res.befunde.some((b) => b.feld === "BT-24")) ohneHinweis.push(`${name}: ${urteil}`);
      continue;
    }
    if (!urteil) { angenommen++; if (!res.ok) fehlalarm.push(`${name}: ${res.befunde.find((b) => b.stufe === "fehler")?.code}`); continue; }
    abgelehnt++;
    if (res.ok) uebersehen.push(`${name}: ${urteil}`);
    // Bei einem Abbruch nennt der Bericht keine Regel, nach einem Verstoß gegen das Schema (cvc-…) keine Einzelregeln mehr
    if (urteil === "ohne Regel") continue;
    const amtlich = urteil.split(" "), nurSchema = amtlich.some((r) => r.startsWith("cvc-"));
    for (const regel of new Set(res.befunde.filter((b) => b.stufe === "fehler").map(regelVon))) {
      if (!regel || (nurSchema && !regel.startsWith("cvc-"))) continue;
      verglichen++;
      if (!amtlich.some((r) => r === regel || r.startsWith(`${regel}.`))) falscheRegel.push(`${name}: ${regel}, amtlich ${urteil}`);
    }
  }
  t.diagnostic(`${abgelehnt} abgelehnt, ${angenommen} angenommen, ${nurHinweis} mit Hinweis an der Kennung, ${verglichen} Regelnummern verglichen`);
  assert.ok(abgelehnt > 2400 && angenommen > 2400 && nurHinweis > 100 && verglichen > 2500, "Die Fallsammlung ist unvollständig");
  assert.deepEqual(falscheRegel, [], "genannte Regel steht nicht im amtlichen Bericht");
  assert.deepEqual(uebersehen, [], "amtlich abgelehnt, hier ohne Fehler");
  assert.deepEqual(fehlalarm, [], "amtlich angenommen, hier mit Fehler");
  assert.deepEqual(ohneHinweis, [], "ohne Hinweis auf das fehlende Prüfszenario");
});

/** EXTENDED hat eigene Nummern (BR-FXEXT-CO-10, BR-FXEXT-S-08b, BR-FXEXT-BR-26), und die Regeln für IGIC und IPSI heißen in ZUGFeRD 2.6 BR-IG und BR-IP statt BR-AF und BR-AG. */
const kern = (regel) => regel.replace(/^BR-F[XR]EXT-(?:BR-)?/, "BR-").replace(/^(BR-[A-Z]{1,2}-\d+)b$/, "$1").replace(/^BR-IG-/, "BR-AF-").replace(/^BR-IP-/, "BR-AG-");

/** Codes, die ZUGFeRD 2.6 schon kennt und das Programm der KoSIT noch nicht: Dazu warnt der Prüfer nur. */
const erstMitZugferd26 = ["en-09-adresse-9960", "en-10-kennung-0249", "en-10-kennung-0251", "en-11-befreiung-ES-IVA20", "en-11-befreiung-ES-N1"];

test("ZUGFeRD 2.6: in EN 16931, BASIC und EXTENDED beanstandet der Prüfer dieselben Rechnungen wie das zuständige Programm", async (t) => {
  const zugferd = lade("zugferd-faelle.json"), anders = [], falscheRegel = [], neueCodes = [];
  let abgelehnt = 0, angenommen = 0, verglichen = 0;
  assert.equal(verschiedene(zugferd), zugferd.faelle.length, "Ein Fall steht doppelt in der Sammlung");
  for (const fall of zugferd.faelle) {
    const [name, , , urteil] = fall, { befunde } = await checkBmf2026Erechnung({ xml: rechnung(fall, zugferd) }), beanstandet = befunde.filter((b) => b.stufe === "fehler");
    if (urteil) abgelehnt++; else angenommen++;
    if (!beanstandet.length && /^BR-CL-\d+/.test(urteil) && befunde.some((b) => b.code === "CODELISTE_NEU" && b.stufe === "warnung")) { neueCodes.push(name); continue; }
    if (Boolean(urteil) !== Boolean(beanstandet.length)) anders.push(name);
    if (!urteil) continue;
    // Falsche Codes, auch das Format eines Datums, meldet ZUGFeRD unter eigenen Nummern (FX-SCH-…). BR-DE-16 führt der Bericht zu BASIC nur als Hinweis. Und die BASIC-Regel für IGIC-Positionen heißt in der Fassung 1.3.17 irrtümlich BR-IP-05.
    const amtlich = urteil.split(" ").map((r) => (name === "ba-05-igic0" ? r.replace("BR-IP-05", "BR-IG-05") : r)).map(kern), codeliste = amtlich.some((r) => r.startsWith("FX-SCH-")), nurSchema = !codeliste && amtlich.some((r) => r.startsWith("cvc-"));
    // Nennt eine Meldung die eigene Nummer des Profils EXTENDED, muss genau sie im Bericht stehen. Für die französische Kennung heißen einige dort BR-FREXT-… und eine ohne b.
    if (name.startsWith("ex-") && !nurSchema) for (const nummer of beanstandet.flatMap((b) => [...b.meldung.matchAll(/BR-FXEXT-[A-Z-]*\d+(?:[ab]|-\d)?/g)].map((m) => m[0]))) {
      verglichen++;
      if (!urteil.replace(/BR-FREXT-/g, "BR-FXEXT-").split(" ").includes(name.includes("-fr-") ? nummer.replace(/^(BR-FXEXT-S-09)b$/, "$1") : nummer)) falscheRegel.push(`${name}: ${nummer}, gemessen ${urteil}`);
    }
    // „(CII-SR-470, im Profil EXTENDED BR-61)“: Hier zählt die zweite Nummer.
    for (const regel of new Set(beanstandet.map((b) => /(?:im Profil EXTENDED |\((?=BR-FXEXT-))([A-Z][\w-]+)/.exec(b.meldung)?.[1] ?? regelVon(b)))) {
      // Bei Verstößen gegen das Schema zählt, dass beide einen nennen: Das Programm unterscheidet Länge, Muster und Aufbau, der Prüfer nicht.
      // Mit Leerraum in der Steuerart nennt der Prüfer schon den Verstoß, den das Programm erst danach findet.
      if (!regel || (name === "ba-ort-rand-CTT-TypeCode" && regel === "BR-S-06") || nurSchema || (codeliste && /^(?:BR-CL|CII-DT|cvc)-/.test(regel)) || (regel === "BR-DE-16" && name.startsWith("ba-"))) continue;
      verglichen++;
      if (!amtlich.some((r) => r === kern(regel) || r.startsWith(`${regel}.`))) falscheRegel.push(`${name}: ${regel}, gemessen ${urteil}`);
    }
  }
  t.diagnostic(`${abgelehnt} abgelehnt, ${angenommen} angenommen, ${verglichen} Regelnummern verglichen, ${neueCodes.length} mit einem Code, der erst mit ZUGFeRD 2.6 gilt`);
  assert.ok(abgelehnt >= 1110 && angenommen >= 1065 && verglichen >= 890, "Die Fallsammlung ist unvollständig");
  assert.deepEqual(anders.sort(), [], "anderes Urteil als das zuständige Programm");
  assert.deepEqual(falscheRegel, [], "genannte Regel steht nicht im Bericht");
  assert.deepEqual(neueCodes.sort(), erstMitZugferd26);
});
