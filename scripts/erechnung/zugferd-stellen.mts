// Hält den eigenen Prüfer an jeder Stelle, die im Profil EXTENDED einen Code verlangt, gegen das Regelwerk von ZUGFeRD.
//   node --experimental-strip-types zugferd-stellen.mts <Zielordner aus zugferd-stellen.py>     Exit 1, sobald eine Stelle abweicht
// Erwartet darin stellen.json, faelle/<Regel>-{erster,letzter,falsch,ohne}.xml und unter gleichem Namen die Berichte in urteile/.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { pruefeRechnungsXml } from "../../dist/bmf2026.js";

type Stelle = { id: string; pfad: string; wert: string; liste: string };
const ordner = process.argv[2] ?? "";
const { stellen } = JSON.parse(readFileSync(path.join(ordner, "stellen.json"), "utf8")) as { stellen: Stelle[] };

/** Fehler des eigenen Prüfers. Mit Wortlaut, aber ohne den angemahnten Wert, fällt auch auf, wenn eine Meldung nur anders lautet. */
const eigene = async (datei: string, wortlaut = false) =>
  (await pruefeRechnungsXml(readFileSync(path.join(ordner, "faelle", datei)))).ergebnis.befunde.filter((b) => b.stufe === "fehler").map((b) => (wortlaut ? `${b.code} ${b.meldung.replace(/„[^“]*“/g, "„…“")}` : b.code));
const regelwerk = (datei: string) => [...readFileSync(path.join(ordner, "urteile", datei), "utf8").matchAll(/<svrl:failed-assert[^>]*id="([^"]+)"/g)].map((m) => m[1]!);
/** Was in a steht und nicht in b, Doppeltes einzeln gezählt. */
const dazu = (a: readonly string[], b: readonly string[]) => {
  const rest = [...b];
  return a.filter((x) => { const i = rest.indexOf(x); if (i < 0) return true; rest.splice(i, 1); return false; });
};

let gemeldet = 0, ohneGleich = 0;
const uebersehen: string[] = [], zuStreng: string[] = [], unklar: string[] = [];
for (const s of stellen) {
  const datei = (art: string) => `${s.id}-${art}.xml`;
  if (!existsSync(path.join(ordner, "faelle", datei("erster")))) continue;
  const ort = `${s.id}, Liste ${s.liste}: ${s.pfad.replaceAll("&quot;", '"').split("/").slice(3).map((t) => t.replace(/^\w+:/, "")).join("/")}${s.wert === "." ? "" : `/${s.wert}`}`;
  const amtlich = Object.fromEntries(["erster", "letzter", "falsch"].map((art) => [art, regelwerk(datei(art))])) as Record<"erster" | "letzter" | "falsch", string[]>;
  const erster = await eigene(datei("erster"));
  if (!amtlich.falsch.includes(s.id) || amtlich.erster.includes(s.id) || amtlich.letzter.includes(s.id)) unklar.push(ort);
  else {
    if (dazu(await eigene(datei("falsch"), true), await eigene(datei("erster"), true)).length) gemeldet++;
    else uebersehen.push(`falscher Wert, ${ort}`);
    // Ein anderer zulässiger Wert kann andere Regeln auslösen (Währung, Steuerkategorie). Zu streng ist der Prüfer nur, wenn das Regelwerk schweigt.
    const mehr = dazu(await eigene(datei("letzter")), erster);
    if (mehr.length && !dazu(amtlich.letzter, amtlich.erster).length) zuStreng.push(`letzter Wert, ${ort}: ${mehr.join("; ").slice(0, 200)}`);
  }
  if (s.wert === ".") continue;
  const verlangt = dazu(regelwerk(datei("ohne")), amtlich.erster).length > 0, wir = dazu(await eigene(datei("ohne")), erster);
  if (verlangt === wir.length > 0) ohneGleich++;
  else if (verlangt) uebersehen.push(`Attribut fehlt, ${ort}`);
  else zuStreng.push(`Attribut fehlt, ${ort}: ${wir.join("; ").slice(0, 200)}`);
}
console.log(`${gemeldet} Codestellen gemeldet, ${ohneGleich} fehlende Attribute gleich beurteilt, ${uebersehen.length} übersehen, ${zuStreng.length} zu streng, ${unklar.length} ohne eindeutiges Urteil des Regelwerks`);
for (const [was, liste] of [["ÜBERSEHEN", uebersehen], ["ZU STRENG", zuStreng], ["OHNE URTEIL", unklar]] as const) for (const zeile of liste) console.log(`  ${was}: ${zeile}`);
process.exitCode = gemeldet && !uebersehen.length && !zuStreng.length ? 0 : 1;
