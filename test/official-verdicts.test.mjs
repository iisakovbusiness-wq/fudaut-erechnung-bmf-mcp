/**
 * Vergleicht das Prüfergebnis mit dem Urteil des amtlichen KoSIT-Validators (XRechnung-Konfiguration 3.0.2 vom 31.08.2026).
 * scripts/erechnung/amtliche-faelle.json speichert jede Rechnung als kleine Änderung an einer von 14 Grundrechnungen, dazu das amtliche Urteil:
 * leer = angenommen, sonst die erste verletzte Regel. Grundlage ist die XRechnung-Testsuite der KoSIT (Apache License 2.0), siehe NOTICE.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkBmf2026Erechnung } from "../dist/index.js";

const daten = JSON.parse(fs.readFileSync(new URL("../scripts/erechnung/amtliche-faelle.json", import.meta.url), "utf8"));

function rechnung([, basis, aenderungen]) {
  let text = daten.basen[basis];
  for (const [stelle, weg, neu] of [...aenderungen].reverse()) text = text.slice(0, stelle) + neu + text.slice(stelle + weg);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${text}`;
}

test("KoSIT-Vergleich: jede amtlich abgelehnte Rechnung hat Fehler, jede angenommene keinen", async (t) => {
  const uebersehen = [], fehlalarm = [], ohneHinweis = [];
  let abgelehnt = 0, angenommen = 0, nurHinweis = 0;
  for (const fall of daten.faelle) {
    const [name, , , urteil] = fall;
    const res = await checkBmf2026Erechnung({ xml: rechnung(fall) });
    // Für die Kennung gibt es kein amtliches Prüfszenario, oder es verlangt die Zusatzregeln für saubere Fahrzeuge (CVD): Das Ergebnis muss darauf hinweisen
    if (urteil === "kein Szenario" || urteil.startsWith("BR-DE-CVD")) {
      nurHinweis++;
      if (res.ok && !res.befunde.some((b) => b.feld === "BT-24")) ohneHinweis.push(`${name}: ${urteil}`);
      continue;
    }
    if (urteil) { abgelehnt++; if (res.ok) uebersehen.push(`${name}: ${urteil}`); }
    else { angenommen++; if (!res.ok) fehlalarm.push(`${name}: ${res.befunde.find((b) => b.stufe === "fehler")?.code}`); }
  }
  t.diagnostic(`${abgelehnt} abgelehnt, ${angenommen} angenommen, ${nurHinweis} mit Hinweis an der Kennung`);
  assert.ok(abgelehnt > 2100 && angenommen > 2300 && nurHinweis > 70, "Die Fallsammlung ist unvollständig");
  assert.deepEqual(uebersehen, [], "amtlich abgelehnt, hier ohne Fehler");
  assert.deepEqual(fehlalarm, [], "amtlich angenommen, hier mit Fehler");
  assert.deepEqual(ohneHinweis, [], "ohne Hinweis auf das fehlende Prüfszenario");
});
