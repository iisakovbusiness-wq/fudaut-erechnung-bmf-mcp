/**
 * Vergleicht das Prüfergebnis mit dem Urteil des amtlichen KoSIT-Validators (XRechnung-Konfiguration 3.0.2 vom 31.08.2026).
 * scripts/erechnung/amtliche-faelle.json speichert jede Rechnung als kleine Änderung an einer von 14 Grundrechnungen, dazu das amtliche Urteil:
 * leer = angenommen, sonst die Regeln aus dem amtlichen Bericht. Grundlage ist die XRechnung-Testsuite der KoSIT (Apache License 2.0), siehe NOTICE.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { regelVon } from "../dist/fehlercode-links.js";
import { checkBmf2026Erechnung } from "../dist/index.js";

const daten = JSON.parse(fs.readFileSync(new URL("../scripts/erechnung/amtliche-faelle.json", import.meta.url), "utf8"));

function rechnung([, basis, aenderungen]) {
  let text = daten.basen[basis];
  for (const [stelle, weg, neu] of [...aenderungen].reverse()) text = text.slice(0, stelle) + neu + text.slice(stelle + weg);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${text}`;
}

test("KoSIT-Vergleich: jede amtlich abgelehnte Rechnung hat Fehler, jede angenommene keinen, und jede genannte Regel steht im amtlichen Bericht", async (t) => {
  const uebersehen = [], fehlalarm = [], ohneHinweis = [], falscheRegel = [];
  let abgelehnt = 0, angenommen = 0, nurHinweis = 0, verglichen = 0;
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
