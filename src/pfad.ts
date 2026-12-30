/**
 * Kleine Pfadsprache für die Regeltabelle in pflichtangaben.ts, bewusst nah an XPath:
 *   A/B/C          Kinder nach Namen, der Namensraum spielt keine Rolle
 *   //A/B          A in beliebiger Tiefe
 *   A/@x           Attribut
 *   .[B=X]         der Ausgangspunkt selbst, wenn die Bedingung gilt
 *   A[B/C=X,Y]     nur A, bei denen B/C einen der Werte hat; != verneint, ohne Wert zählt das Vorhandensein, ! davor das Fehlen.
 *                  Bei Elementen zählen Leerraum am Rand und Groß- oder Kleinschreibung nicht, ein Attribut muss Zeichen für Zeichen stimmen
 *   A[B==X]        wie A[B=X], aber Zeichen für Zeichen, auch bei Elementen
 *   A[B?]          wie A[B], ein leeres B zählt mit
 *   A | B          beide Wege
 */
import { ohneRand, type XmlNode } from "./xml.js";

/** wert ist ohne Leerraum am Rand, roh genau so, wie es in der Datei steht. */
export interface Treffer { knoten: XmlNode; wert: string; roh: string; attribut?: true }
interface Bedingung { pfad: Weg[]; werte: string[] | null; genau: boolean; verneint: boolean; auchLeer: boolean }
interface Schritt { name: string; tief: boolean; bedingungen: Bedingung[] }
type Weg = Schritt[];

function zerlege(text: string, trenner: string): string[] {
  const teile = [""];
  let tiefe = 0;
  for (const z of text) {
    if (z === "[") tiefe++;
    if (z === "]") tiefe--;
    if (z === trenner && tiefe === 0) teile.push("");
    else teile[teile.length - 1] += z;
  }
  return teile;
}

function bedingung(text: string): Bedingung {
  const m = /^(!?)([^=!?]+)(\??)(?:(!?)=(.*))?$/.exec(text);
  if (!m) throw new Error("Bedingung nicht lesbar: " + text);
  const [, fehlt, pfad = "", leer, ungleich, werte] = m;
  const genau = werte?.startsWith("=") ?? false;
  return { pfad: wege(pfad), werte: werte === undefined ? null : werte.slice(genau ? 1 : 0).split(","), genau, verneint: Boolean(fehlt || ungleich), auchLeer: leer === "?" };
}

function weg(text: string): Weg {
  const tief = /^\/\//.test(text); // wie in XPath: „//Name“ sucht in jeder Tiefe
  return zerlege(tief ? text.slice(2) : text, "/").filter(Boolean).map((teil, i) => {
    const [name = "", ...rest] = teil.split("[");
    return { name, tief: tief && i === 0, bedingungen: rest.length ? [...teil.slice(name.length).matchAll(/\[([^\]]*)\]/g)].map(([, b = ""]) => bedingung(b)) : [] };
  });
}

const speicher = new Map<string, Weg[]>();
function wege(text: string): Weg[] {
  let w = speicher.get(text);
  if (!w) speicher.set(text, (w = zerlege(text, "|").map((t) => weg(t.trim()))));
  return w;
}

function erfuellt(k: XmlNode, b: Bedingung): boolean {
  const funde = b.pfad.flatMap((w) => folge(k, w));
  const ja = b.werte ? funde.some((t) => (t.attribut || b.genau ? b.werte!.includes(t.roh) : b.werte!.some((w) => w.toUpperCase() === t.wert.toUpperCase()))) : b.auchLeer ? funde.length > 0 : funde.some(belegt);
  return ja !== b.verneint;
}

function nachfahren(k: XmlNode, name: string): XmlNode[] {
  return k.children.flatMap((c) => [...(c.localName === name ? [c] : []), ...nachfahren(c, name)]);
}

function folge(start: XmlNode, w: Weg): Treffer[] {
  let stand = [start];
  for (const s of w) {
    if (s.name.startsWith("@")) {
      const name = s.name.slice(1);
      return stand.flatMap((k) => (k.attrs[name] === undefined ? [] : [{ knoten: k, wert: ohneRand(k.attrs[name]), roh: k.attrs[name], attribut: true as const }]));
    }
    stand = stand.flatMap((k) => (s.name === "." ? [k] : s.tief ? nachfahren(k, s.name) : k.children.filter((c) => c.localName === s.name)))
      .filter((k) => s.bedingungen.every((b) => erfuellt(k, b)));
  }
  return stand.map((knoten) => ({ knoten, wert: knoten.text, roh: knoten.roh ?? knoten.text }));
}

/** Ein Treffer zählt als belegt, wenn er Text oder Unterelemente trägt. Ein leeres Element ist keine Angabe. */
export function belegt(t: Treffer): boolean {
  return t.wert !== "" || (!t.attribut && t.knoten.children.length > 0);
}

/** Alle Treffer des Pfads ab `start`; der leere Pfad liefert `start` selbst. */
export function suche(start: XmlNode, pfad: string): Treffer[] {
  return pfad ? wege(pfad).flatMap((w) => folge(start, w)) : [{ knoten: start, wert: "", roh: "" }];
}

export function hat(start: XmlNode, pfad: string): boolean {
  return suche(start, pfad).some(belegt);
}

export function erster(start: XmlNode, pfad: string): string | null {
  return suche(start, pfad).find((t) => t.wert !== "")?.wert ?? null;
}
