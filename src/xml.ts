/**
 * Deterministischer, XXE-sicherer XML-Baum-Parser für Browser und Node ohne externe Abhängigkeiten.
 * Bewahrt Zeilennummern, Namensräume (xmlns) und Reihenfolge für UBL 2.1, UN/CEFACT CII, Adobe XMP und GAEB DA XML.
 */

export interface XmlAttribute {
  name: string;
  prefix: string;
  localName: string;
  ns: string;
  value: string;
}

export interface XmlNode {
  name: string;
  prefix: string;
  localName: string;
  ns: string;
  attrs: Record<string, string>;
  attrList: XmlAttribute[];
  children: XmlNode[];
  text: string;
  /** Der ungekürzte Text, nur wenn Leerraum am Rand stand: Das amtliche Programm zählt ihn bei Nachkommastellen und Skonto mit. Auch ein Feld, in dem nur Leerraum steht, trägt ihn. */
  roh?: string;
  line: number;
}

export class XmlParseError extends Error {
  public readonly line: number;
  public readonly code: string;
  constructor(code: string, message: string, line: number) {
    super(message);
    this.name = "XmlParseError";
    this.code = code;
    this.line = line;
  }
}

export const MAX_XML_BYTES = 20 * 1024 * 1024;
const MAX_DEPTH = 64;

const PREDEFINED_ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

// Namen nach XML 1.0. Der Doppelpunkt trennt nur das Präfix ab, deshalb höchstens einer.
const NAMENSANFANG = "A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}";
const TEILNAME = `[${NAMENSANFANG}][${NAMENSANFANG}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040]*`;
const NAME = `(?:${TEILNAME}:)?${TEILNAME}`;
const TAGNAME = new RegExp(`${NAME}(?=\\s|$)`, "uy");
const ATTRIBUT = new RegExp(`\\s+(${NAME})\\s*=\\s*(?:"([^"<]*)"|'([^'<]*)')`, "uy");
const VERBOTENES_ZEICHEN = new RegExp("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]");

const utf8Encoder = new TextEncoder();

/** Ohne Leerraum am Rand, so wie XML ihn kennt: Leerzeichen, Tabulator, Zeilenumbruch. trim() nähme auch das geschützte Leerzeichen weg, das zum Wert gehört. */
export function ohneRand(text: string): string {
  let von = 0, bis = text.length;
  while (von < bis && " \t\n\r".includes(text[von]!)) von++;
  while (bis > von && " \t\n\r".includes(text[bis - 1]!)) bis--;
  return text.slice(von, bis);
}

function countNewlines(str: string, start: number, end: number): number {
  let n = 0;
  for (let i = start; i < end; i++) {
    if (str.charCodeAt(i) === 10) n++;
  }
  return n;
}

function nichtWohlgeformt(was: string, line: number): never {
  throw new XmlParseError("XML_NICHT_WOHLGEFORMT", `${was} (Zeile ${line}). Damit ist die Datei kein gültiges XML, Prüfprogramme brechen an dieser Stelle ab.`, line);
}

/** Löst Zeichenverweise auf. Ein „&“, das keiner ist, macht die Datei ungültig; stehen lassen hieße, sie für lesbar zu erklären. */
export function decodeXmlEntities(input: string, line = 1): string {
  if (!input.includes("&")) return input;
  return input.replace(/&(?:#x([0-9a-fA-F]+);|#(\d+);|([^\s&;<]+);)?/g, (full: string, hex: string | undefined, dez: string | undefined, entity: string | undefined, stelle: number) => {
    const zeile = line + countNewlines(input, 0, stelle);
    if (full === "&") {
      throw new XmlParseError("XML_UND_ZEICHEN", `In Zeile ${zeile} steht ein einzelnes „&“. In XML muss es &amp; heißen, sonst kann kein Prüfprogramm die Datei lesen.`, zeile);
    }
    if (entity !== undefined) {
      const std = Object.hasOwn(PREDEFINED_ENTITIES, entity) ? PREDEFINED_ENTITIES[entity] : undefined;
      if (std !== undefined) return std;
      throw new XmlParseError("XML_UNBEKANNTE_ENTITAET", `Nicht vordefinierte XML-Entität "&${entity};" in Zeile ${zeile} ist aus Sicherheitsgründen nicht erlaubt.`, zeile);
    }
    const nummer = hex ? Number.parseInt(hex, 16) : Number(dez);
    const zeichen = nummer <= 0x10ffff && !(nummer >= 0xd800 && nummer <= 0xdfff) ? String.fromCodePoint(nummer) : "\u0000";
    if (VERBOTENES_ZEICHEN.test(zeichen)) nichtWohlgeformt(`Der Zeichenverweis ${full} steht für kein erlaubtes Zeichen`, zeile);
    return zeichen;
  });
}

function splitQName(qname: string): { prefix: string; localName: string } {
  const idx = qname.indexOf(":");
  if (idx < 0) return { prefix: "", localName: qname };
  return { prefix: qname.slice(0, idx), localName: qname.slice(idx + 1) };
}

const WURZELRAUM: ReadonlyMap<string, string> = new Map([["xml", "http://www.w3.org/XML/1998/namespace"], ["xmlns", "http://www.w3.org/2000/xmlns/"]]);

/**
 * Parst ein XML-Dokument in den Wurzelknoten und hält sich dabei an XML 1.0 mit Namensräumen: Was ein Prüfprogramm nicht
 * lesen kann, wird auch hier abgelehnt. DOCTYPE und eigene Entitäten bleiben gesperrt (XXE, Billion Laughs).
 */
export function parseXmlDocument(rawInput: string): XmlNode {
  if (utf8Encoder.encode(rawInput).byteLength > MAX_XML_BYTES) {
    throw new XmlParseError("XML_ZU_GROSS", "XML-Dokument überschreitet die Grenze von 20 MB.", 1);
  }
  const xml = (rawInput.startsWith("\uFEFF") ? rawInput.slice(1) : rawInput).replace(/\r\n?/g, "\n");
  const len = xml.length;
  const verboten = VERBOTENES_ZEICHEN.exec(xml);
  if (verboten) {
    nichtWohlgeformt(`Die Datei enthält ein unsichtbares Steuerzeichen, U+${verboten[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`, 1 + countNewlines(xml, 0, verboten.index));
  }

  let pos = 0;
  let line = 1;
  const stack: Array<{ node: XmlNode; raum: ReadonlyMap<string, string>; textParts: string[] }> = [];
  let root: XmlNode | null = null;

  while (pos < len) {
    // Text bis zum nächsten Tag
    const lt = xml.indexOf("<", pos), textEnde = lt < 0 ? len : lt;
    if (textEnde > pos) {
      const chunk = xml.slice(pos, textEnde), offen = stack.at(-1);
      if (offen) {
        if (chunk.includes("]]>")) nichtWohlgeformt("Die Zeichenfolge ]]> steht im Text", line + countNewlines(chunk, 0, chunk.indexOf("]]>")));
        offen.textParts.push(decodeXmlEntities(chunk, line));
      } else if (chunk.trim()) {
        if (root === null && lt < 0) throw new XmlParseError("XML_KEIN_WURZELELEMENT", "Diese Datei enthält Text, aber keine XML-Rechnung. Prüfen Sie, ob Sie die richtige Datei gewählt haben.", line);
        nichtWohlgeformt(root ? "Hinter dem Ende der Rechnung steht noch Text" : "Vor dem ersten Element steht Text", line + countNewlines(chunk, 0, chunk.search(/\S/)));
      }
      line += countNewlines(xml, pos, textEnde);
      pos = textEnde;
      if (lt < 0) break;
    }

    // Kommentar <!-- ... -->
    if (xml.startsWith("<!--", pos)) {
      const end = xml.indexOf("--", pos + 4);
      if (end < 0) throw new XmlParseError("XML_KOMMENTAR_OFFEN", `Ungeschlossener XML-Kommentar ab Zeile ${line}.`, line);
      if (xml[end + 2] !== ">") nichtWohlgeformt("Ein Kommentar enthält zwei Bindestriche hintereinander", line + countNewlines(xml, pos, end));
      line += countNewlines(xml, pos, end + 3);
      pos = end + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xml.startsWith("<![CDATA[", pos)) {
      const end = xml.indexOf("]]>", pos + 9), offen = stack.at(-1);
      if (end < 0) throw new XmlParseError("XML_CDATA_OFFEN", `Ungeschlossener CDATA-Abschnitt ab Zeile ${line}.`, line);
      if (!offen) nichtWohlgeformt("Ein CDATA-Abschnitt steht außerhalb der Rechnung", line);
      offen.textParts.push(xml.slice(pos + 9, end));
      line += countNewlines(xml, pos, end + 3);
      pos = end + 3;
      continue;
    }

    // Processing Instruction <? ... ?>
    if (xml.startsWith("<?", pos)) {
      const end = xml.indexOf("?>", pos + 2);
      if (end < 0) throw new XmlParseError("XML_PI_OFFEN", `Ungeschlossene Processing Instruction ab Zeile ${line}.`, line);
      if (pos > 0 && /^<\?xml[\s?]/i.test(xml.slice(pos, pos + 6))) nichtWohlgeformt("Die Kopfzeile <?xml …?> steht nicht ganz am Anfang der Datei", line);
      line += countNewlines(xml, pos, end + 2);
      pos = end + 2;
      continue;
    }

    // DOCTYPE und andere Deklarationen <! ... >
    if (xml.startsWith("<!", pos)) {
      if (/<!ENTITY\b/i.test(xml.slice(pos))) {
        throw new XmlParseError("XML_SICHERHEIT_ENTITY_VERBOTEN", `XML-DOCTYPE mit <!ENTITY-Deklaration in Zeile ${line} wurde aus Sicherheitsgründen (XXE-Schutz) abgewiesen.`, line);
      }
      throw new XmlParseError("XML_DOCTYPE_VERBOTEN", `Die Datei enthält in Zeile ${line} eine DOCTYPE-Angabe. Sie wird aus Sicherheitsgründen nicht gelesen, auch das amtliche Prüfprogramm lehnt sie ab.`, line);
    }

    // Schließendes Tag </name>
    if (xml.startsWith("</", pos)) {
      const gt = xml.indexOf(">", pos + 2);
      if (gt < 0) throw new XmlParseError("XML_SCHLUSSTAG_OFFEN", `Ungeschlossenes End-Tag ab Zeile ${line}.`, line);
      const closeName = xml.slice(pos + 2, gt).trimEnd();
      const top = stack.pop();
      if (!top) {
        throw new XmlParseError("XML_UNERWARTETES_SCHLUSSTAG", `Unerwartetes schließendes Tag </${closeName}> in Zeile ${line}.`, line);
      }
      if (top.node.name !== closeName) {
        throw new XmlParseError(
          "XML_TAG_WIDERSPRUCH",
          `Tag <${top.node.name}> (Zeile ${top.node.line}) wurde mit </${closeName}> (Zeile ${line}) geschlossen.`,
          line,
        );
      }
      const text = top.textParts.join("");
      top.node.text = ohneRand(text);
      if (top.node.text !== text && (top.node.text || !top.node.children.length)) top.node.roh = text;
      line += countNewlines(xml, pos, gt + 1);
      pos = gt + 1;
      continue;
    }

    // Öffnendes oder selbstschließendes Tag <name attr="val" ...>
    const tagStartLine = line;
    let cursor = pos + 1;
    let quote: string | null = null;
    while (cursor < len) {
      const ch = xml[cursor]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === "\"" || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        break;
      }
      cursor++;
    }
    if (cursor >= len) {
      throw new XmlParseError("XML_STARTTAG_OFFEN", `Ungeschlossenes Start-Tag ab Zeile ${tagStartLine}.`, tagStartLine);
    }

    const selfClosing = xml[cursor - 1] === "/" && cursor - 1 > pos;
    const tag = xml.slice(pos + 1, selfClosing ? cursor - 1 : cursor);
    line += countNewlines(xml, pos, cursor + 1);
    pos = cursor + 1;

    if (!tag.trim()) {
      throw new XmlParseError("XML_LEERES_TAG", `Leeres Tag <> in Zeile ${tagStartLine}.`, tagStartLine);
    }
    TAGNAME.lastIndex = 0;
    const tagName = TAGNAME.exec(tag)?.[0];
    if (!tagName) {
      throw new XmlParseError("XML_UNGUELTIGER_TAGNAME", `Ungültiger Tagname in Zeile ${tagStartLine}. Ein „<“ im Text muss &lt; heißen.`, tagStartLine);
    }

    const parent = stack.at(-1);
    let raum = parent?.raum ?? WURZELRAUM;
    const rawAttrs: Array<{ name: string; value: string }> = [];
    let gelesen = tagName.length;
    ATTRIBUT.lastIndex = gelesen;
    for (let m = ATTRIBUT.exec(tag); m !== null; m = ATTRIBUT.exec(tag)) {
      gelesen = ATTRIBUT.lastIndex;
      const name = m[1]!, value = decodeXmlEntities((m[2] ?? m[3] ?? "").replace(/[\t\n]/g, " "), tagStartLine);
      rawAttrs.push({ name, value });
      if (name === "xmlns" || name.startsWith("xmlns:")) raum = new Map(raum).set(name.slice(6), value);
    }
    if (tag.slice(gelesen).trim()) nichtWohlgeformt(`Im Tag <${tagName}> ist ein Attribut falsch geschrieben: ${tag.slice(gelesen).trim().slice(0, 40)}`, tagStartLine);

    const namensraum = (prefix: string): string => {
      const ns = raum.get(prefix);
      if (prefix && !ns) nichtWohlgeformt(`Das Präfix „${prefix}“ in <${tagName}> ist nirgends erklärt, xmlns:${prefix} fehlt`, tagStartLine);
      return ns ?? "";
    };
    const { prefix, localName } = splitQName(tagName);
    const ns = namensraum(prefix);

    const attrs: Record<string, string> = {};
    const attrList: XmlAttribute[] = [];
    for (const { name, value } of rawAttrs) {
      const ap = splitQName(name), aNs = ap.prefix ? namensraum(ap.prefix) : "";
      if (attrList.some((a) => a.localName === ap.localName && a.ns === aNs)) nichtWohlgeformt(`<${tagName}> trägt das Attribut ${name} zweimal`, tagStartLine);
      attrs[name] = value;
      attrList.push({ name, prefix: ap.prefix, localName: ap.localName, ns: aNs, value });
    }

    const node: XmlNode = { name: tagName, prefix, localName, ns, attrs, attrList, children: [], text: "", line: tagStartLine };

    if (parent) {
      parent.node.children.push(node);
    } else {
      if (root !== null) {
        throw new XmlParseError("XML_MEHRERE_WURZELN", `Mehrere Wurzelelemente in Zeile ${tagStartLine}.`, tagStartLine);
      }
      root = node;
    }

    if (!selfClosing) {
      if (stack.length + 1 > MAX_DEPTH) {
        throw new XmlParseError("XML_ZU_TIEF", `XML-Verschachtelungstiefe überschreitet ${MAX_DEPTH} in Zeile ${tagStartLine}.`, tagStartLine);
      }
      stack.push({ node, raum, textParts: [] });
    }
  }

  const offen = stack.at(-1)?.node;
  if (offen) {
    throw new XmlParseError("XML_NICHT_GESCHLOSSEN", `Element <${offen.name}> aus Zeile ${offen.line} wurde nicht geschlossen.`, offen.line);
  }
  if (!root) {
    throw new XmlParseError("XML_LEER", "Das XML-Dokument enthält kein Wurzelelement.", 1);
  }
  return root;
}

/** Erstes direktes Kind mit passendem localName. */
export function childByLocal(node: XmlNode | null | undefined, localName: string): XmlNode | undefined {
  if (!node) return undefined;
  return node.children.find((c) => c.localName === localName);
}

/** Alle direkten Kinder mit passendem localName. */
export function childrenByLocal(node: XmlNode | null | undefined, localName: string): XmlNode[] {
  if (!node) return [];
  return node.children.filter((c) => c.localName === localName);
}

/** Pfad aus mehreren localNames nacheinander auflösen. */
export function pathByLocal(node: XmlNode | null | undefined, ...localNames: string[]): XmlNode | undefined {
  let cur: XmlNode | undefined = node ?? undefined;
  for (const name of localNames) {
    if (!cur) return undefined;
    cur = cur.children.find((c) => c.localName === name);
  }
  return cur;
}

/** Textinhalt entlang eines localName-Pfads (oder null). */
export function textAtPath(node: XmlNode | null | undefined, ...localNames: string[]): string | null {
  const target = pathByLocal(node, ...localNames);
  return target ? target.text : null;
}

/** Alle Nachfahren mit passendem localName in Dokumentreihenfolge. */
export function descendantsByLocal(node: XmlNode | null | undefined, localName: string): XmlNode[] {
  if (!node) return [];
  const out: XmlNode[] = [];
  const visit = (n: XmlNode): void => {
    for (const c of n.children) {
      if (c.localName === localName) out.push(c);
      visit(c);
    }
  };
  visit(node);
  return out;
}

/** Sammelt gesamten sichtbaren Text eines Teilbaums (z. B. für HTML-artige GAEB-Langtexte). */
export function collectPlainText(node: XmlNode | null | undefined): string {
  if (!node) return "";
  if (node.children.length === 0) return node.text;
  const parts: string[] = [];
  if (node.text) parts.push(node.text);
  for (const c of node.children) {
    const childTxt = collectPlainText(c);
    if (childTxt) {
      const blockTag = c.localName === "p" || c.localName === "br" || c.localName === "div" || c.localName === "li";
      parts.push(blockTag ? `${childTxt}\n` : childTxt);
    }
  }
  return parts
    .join(" ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/** Attributwert anhand localName (optional gefiltert nach Namespace-URI). */
export function attrByLocal(node: XmlNode | null | undefined, localName: string, nsUri?: string): string | null {
  if (!node) return null;
  for (const a of node.attrList) {
    if (a.localName === localName && (nsUri === undefined || a.ns === nsUri)) {
      return a.value;
    }
  }
  return null;
}
