# Erzeugt src/amtliche-daten.ts aus der KoSIT-Konfiguration: Aufbau (XSD) und Codelisten (Regeln BR-CL-*).
# Aufgenommen werden die Gruppen, die in den amtlichen Beispielrechnungen (xrechnung-testsuite) vorkommen; andere Gruppen
# des Schemas kennt die Prüfung nur dem Namen nach und schaut nicht hinein. Gutschriften fehlen in den Beispielen, ihre
# Positionsgruppe ist deshalb von Hand genannt.
# Aufruf: python3 -I daten-erzeugen.py <config-ordner> <testsuite-ordner> <ausgabe.ts> <Stand der Konfiguration>
import glob, re, sys
import xml.etree.ElementTree as ET
K, SUITE, AUS, STAND = sys.argv[1:5]
gruppen = set()
beispiele = glob.glob(SUITE + "/**/*.xml", recursive=True)
for d in beispiele:
    for e in ET.parse(d).getroot().iter():
        if len(e): gruppen.add(e.tag.split("}")[-1])
gruppen.add("CreditNoteLine")
print(len(beispiele), "Beispiele,", len(gruppen), "Gruppen")
X = "{http://www.w3.org/2001/XMLSchema}"
def lies(p): return ET.parse(K + "/" + p).getroot()
def regeldatei(name): return ET.parse(glob.glob(K + "/**/" + name, recursive=True)[0]).getroot()
def menge(e):
    mi, ma = e.get("minOccurs", "1"), e.get("maxOccurs", "1")
    if ma not in ("1", "unbounded"): raise SystemExit("unerwartetes maxOccurs " + ma)
    return {("0", "1"): "?", ("0", "unbounded"): "*", ("1", "1"): "!", ("1", "unbounded"): "+"}[(mi, ma)]
def lokal(q): return q.split(":")[-1]

# --- UBL 2.1
cac = lies("resources/ubl/2.1/xsd/common/UBL-CommonAggregateComponents-2.1.xsd")
cbc = lies("resources/ubl/2.1/xsd/common/UBL-CommonBasicComponents-2.1.xsd")
typen, elemente = {}, {}
for e in cac.findall(X + "element"): elemente[e.get("name")] = lokal(e.get("type"))
# Gruppen (cac) bekommen ein / vorangestellt. Condition und Location gibt es als Gruppe und als einfaches Feld (cbc).
def kinder(ct): return [(("/" if e.get("ref").startswith("cac:") else "") + lokal(e.get("ref")), menge(e)) for e in ct.find(X + "sequence").findall(X + "element")]
for ct in cac.findall(X + "complexType"): typen[ct.get("name")] = kinder(ct)
for d in ("Invoice", "CreditNote"):
    m = lies(f"resources/ubl/2.1/xsd/maindoc/UBL-{d}-2.1.xsd")
    typen[d + "Type"] = kinder(next(c for c in m.findall(X + "complexType") if c.get("name") == d + "Type")); elemente[d] = d + "Type"
# Datentyp je einfachem Element: Kette bis zum Grundtyp verfolgen
udt = lies("resources/ubl/2.1/xsd/common/UBL-UnqualifiedDataTypes-2.1.xsd"); cct = lies("resources/ubl/2.1/xsd/common/CCTS_CCT_SchemaModule-2.1.xsd"); qdt = lies("resources/ubl/2.1/xsd/common/UBL-QualifiedDataTypes-2.1.xsd")
basis = {}
for w in (cbc, udt, cct, qdt):
    for ct in w.findall(X + "complexType"):
        r = ct.find(f"{X}simpleContent/{X}extension"); r = r if r is not None else ct.find(f"{X}simpleContent/{X}restriction")
        if r is not None: basis.setdefault(ct.get("name"), lokal(r.get("base")))
def grund(t):
    n = 0
    while t in basis and basis[t] != t and n < 9: t = basis[t]; n += 1
    return t
einfach = {e.get("name"): grund(lokal(e.get("type"))) for e in cbc.findall(X + "element")}
# Erreichbar von Rechnung und Gutschrift
erreicht, offen = [], ["InvoiceType", "CreditNoteType"]
while offen:
    t = offen.pop(0)
    if t in erreicht: continue
    erreicht.append(t)
    offen += [elemente[k[1:]] for k, _ in typen[t] if k.startswith("/") and k[1:] in gruppen]
print("UBL erreichbar", len(erreicht), "Typen,", sum(len(typen[t]) for t in erreicht), "Kinder")

# Erlaubte Attribute je Grundtyp
def attribute(ct): return " ".join(a.get("name") for a in ct.iter(X + "attribute"))
grundattribute = {ct.get("name"): attribute(ct) for ct in cct.findall(X + "complexType")}
for ct in udt.findall(X + "complexType"): # Prozent, Satz und Name erben von Zahl und Text
    grundattribute.setdefault(ct.get("name"), grundattribute.get(lokal(next(e.get("base") for e in ct.iter() if e.get("base"))), ""))

# --- CII D16B
ram = lies("resources/cii/16b/xsd/CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B.xsd")
rsm = lies("resources/cii/16b/xsd/CrossIndustryInvoice_100pD16B.xsd")
ctyp = {}
for w in (ram, rsm):
    for ct in w.findall(X + "complexType"):
        ctyp[ct.get("name")] = [(e.get("name"), menge(e), lokal(e.get("type"))) for e in ct.find(X + "sequence").findall(X + "element")]
cq = lies("resources/cii/16b/xsd/CrossIndustryInvoice_QualifiedDataType_100pD16B.xsd"); cu = lies("resources/cii/16b/xsd/CrossIndustryInvoice_UnqualifiedDataType_100pD16B.xsd")
cbas, cattr, cfest = {}, {}, {}
for w in (cq, cu):
    for ct in w.findall(X + "complexType"):
        fest = "|".join(f'{a.get("name")}={a.get("fixed")}' for a in ct.iter(X + "attribute") if a.get("fixed"))
        if fest: cfest[ct.get("name")] = fest
        r = ct.find(f"{X}simpleContent/{X}extension")
        if r is not None: cbas[ct.get("name")] = r.get("base")
        else: cbas[ct.get("name")] = "WAHL:" + "|".join(e.get("name") for e in ct.iter(X + "element"))
        cattr[ct.get("name")] = "" if cbas[ct.get("name")].startswith("WAHL:") else attribute(ct)
# Unterelemente, die das Schema kennt und bindende Regeln (CII-DT-016 bis 030, 068 bis 096) in jeder E-Rechnung verbieten
XSL = "{http://www.w3.org/1999/XSL/Transform}"; SVRL = "{http://purl.oclc.org/dsdl/svrl}"
# Den Zeitraum gibt es auch an anderer Stelle, dort gilt das Verbot nicht: BillingSpecifiedPeriod bekommt einen eigenen Typ.
ctyp["BillingPeriodType"] = ctyp["SpecifiedPeriodType"]
for t in ctyp: ctyp[t] = [(n, q, "BillingPeriodType" if n == "BillingSpecifiedPeriod" else ty) for n, q, ty in ctyp[t]]
STELLEN = {"//ram:BillingSpecifiedPeriod": "BillingPeriodType", "//ram:PostalTradeAddress": "TradeAddressType", "//ram:*[ends-with(name(), 'ReferencedDocument')]": "ReferencedDocumentType"}
verboten = {}
for t in regeldatei("EN16931-CII-validation.xsl").iter(XSL + "template"):
    typ = STELLEN.get(" ".join((t.get("match") or "").split()))
    for fa in t.iter(SVRL + "failed-assert") if typ else ():
        eigenschaften = {a.get("name"): "".join(a.itertext()).strip() for a in fa.iter(XSL + "attribute")}
        m = re.fullmatch(r"not\s*\(\s*ram:(\w+)\s*\)", eigenschaften.get("test", ""))
        if m and (fa.get("flag") or eigenschaften.get("flag")) == "fatal": verboten[(typ, m[1])] = fa.get("id") or eigenschaften["id"]
for typ in {t for t, _ in verboten}: ctyp[typ] = [k for k in ctyp[typ] if (typ, k[0]) not in verboten]
print("CII verboten", len(verboten), sorted(n for _, n in verboten))
cerr, offen = [], ["CrossIndustryInvoiceType"]
while offen:
    t = offen.pop(0)
    if t in cerr: continue
    cerr.append(t); offen += [k for n, _, k in ctyp[t] if k in ctyp and n in gruppen]
print("CII erreichbar", len(cerr), "Typen,", sum(len(ctyp[t]) for t in cerr), "Kinder")

# --- Codelisten aus den Regeln BR-CL-*
def regeltests(datei):
    aus = {}
    for t in regeldatei(datei).iter(XSL + "template"):
        for fa in t.iter(SVRL + "failed-assert"):
            w = next((a.text or "" for a in fa.findall(XSL + "attribute") if a.get("name") == "test"), "")
            aus.setdefault(fa.get("id"), []).append(" ".join(w.split()))
    return aus
u, c = regeltests("EN16931-UBL-validation.xsl"), regeltests("EN16931-CII-validation.xsl")
def liste(tests, nr=0):
    funde = [x for w in tests for x in re.findall(r"contains\(\s*'\s*([^']+?)\s*'\s*,", w)]
    return funde[nr].split()
def beide(regel, name=None):
    a, b = liste(u[regel]), liste(c[regel])
    if set(a) != set(b): print("  verschieden", regel, "nur UBL", sorted(set(a) - set(b))[:12], "nur CII", sorted(set(b) - set(a))[:12])
    return sorted(set(a) | set(b), key=lambda x: (len(x), x))
listen = {
    "typUbl": liste(u["BR-CL-01"], 0), "typUblGutschrift": liste(u["BR-CL-01"], 1), "typCii": liste(c["BR-CL-01"]),
    "waehrung": beide("BR-CL-04"), "land": beide("BR-CL-14"), "zahlart": beide("BR-CL-16"), "steuer": beide("BR-CL-18"),
    "nachlass": beide("BR-CL-19"), "zuschlag": beide("BR-CL-20"), "befreiung": beide("BR-CL-22"), "einheit": beide("BR-CL-23"),
    "kennung": beide("BR-CL-10"), "adresse": beide("BR-CL-25"), "klassifikation": beide("BR-CL-13"),
    "notiz": beide("BR-CL-08"), "objekt": beide("BR-CL-07"),
    "ustLand": sorted(set(liste(u["BR-CO-09"])) | set(liste(c["BR-CO-09"]))),
}
for k, w in listen.items(): print("  ", k, len(w), len(" ".join(w)))
mime = re.findall(r"@mimeCode = '([^']+)'", u["BR-CL-24"][0]); print("   mime", mime)

# --- Ausgabe
def kette(k): return "".join(n + q for n, q in k)
alias = sorted((k, v) for k, v in elemente.items() if v in erreicht and k in gruppen and v != k + "Type" and any("/" + k == n for t in erreicht for n, _ in typen[t]))
namen = {n for t in erreicht for n, _ in typen[t] if n in einfach}
art = {"b": ["boolean"], "t": ["DateType", "date"], "d": ["AmountType", "QuantityType", "MeasureType", "NumericType", "PercentType", "RateType", "decimal"], "x": ["BinaryObjectType"], "z": ["time", "TimeType"]}
arten = {k: sorted(n for n in namen if einfach[n] in v) for k, v in art.items()}
betraege = sorted(n for n in namen if einfach[n] == "AmountType")
rest = {einfach[n] for n in namen} - {x for v in art.values() for x in v}; print("   uebrige UBL-Grundtypen", rest)
cname = {}
for t in cerr:
    for n, q, ty in ctyp[t]: cname.setdefault(n, set()).add(ty)
def ctypaus(ty):
    if ty in ctyp: return ty.removesuffix("Type") if ty in cerr else "s"
    b = cbas.get(ty, ty)
    if b.startswith("WAHL:"): return "#" + b[5:]
    b = b.split(":")[-1]
    return {"decimal": "d", "boolean": "b", "date": "t", "base64Binary": "x"}.get(b, "s")
eind = {n: ctypaus(next(iter(ty))) for n, ty in cname.items() if len({ctypaus(x) for x in ty}) == 1}
mehr = {f"{t.removesuffix('Type')}.{n}": ctypaus(ty) for t in cerr for n, q, ty in ctyp[t] if n not in eind}
print("   CII mehrdeutige Kindnamen", len({k.split('.')[1] for k in mehr}), list(mehr.items())[:6])
# Attribute: Textfelder tragen überall languageID und languageLocaleID und stehen deshalb nicht in der Liste
def attributliste(paare):
    aus = {}
    for name, erlaubt in sorted(paare):
        if erlaubt not in ("", "languageID languageLocaleID"): aus.setdefault(erlaubt, []).append(name)
    return {k: " ".join(v) for k, v in sorted(aus.items(), key=lambda x: -len(x[1]))}
uattr = attributliste({(n, grundattribute.get(einfach[n], "")) for n in namen})
jename = {}
for t in cerr:
    for n, q, ty in ctyp[t]:
        if ty not in ctyp: jename.setdefault(n, set()).add(cattr[ty])
jefest = {}
for t in cerr:
    for n, q, ty in ctyp[t]: jefest.setdefault(n, set()).add(cfest.get(ty, ""))
festwerte = {}
for n, w in sorted({(n if len(jefest[n]) == 1 else f"{t.removesuffix('Type')}.{n}", cfest[ty]) for t in cerr for n, q, ty in ctyp[t] if ty in cfest}): festwerte.setdefault(w, []).append(n)
cattribut = attributliste({(n if len(jename[n]) == 1 else f"{t.removesuffix('Type')}.{n}", cattr[ty]) for t in cerr for n, q, ty in ctyp[t] if ty not in ctyp})
ohne = sorted({n for n in namen if not grundattribute.get(einfach[n]) and n not in sum((arten[k] for k in "btz"), [])})
if ohne: raise SystemExit("UBL-Felder ohne Attribute, die weder Datum noch Zeit noch Kennzeichen sind: " + " ".join(ohne))
z = ["// Erzeugt mit scripts/erechnung/daten-erzeugen.py, nicht von Hand ändern.",
     f"// Quelle: KoSIT-Prüfkonfiguration XRechnung 3.0.2 vom {STAND} mit den Schemadateien UBL 2.1 (OASIS) und CII D16B (UN/CEFACT)",
     "// sowie den Codelisten der Regeln BR-CL-*. Zeichen hinter einem Namen: ! genau einmal, ? höchstens einmal, + mindestens einmal, * beliebig oft;",
     "// / vor einem Namen: Gruppe mit Unterelementen. ATTRIBUTE: erlaubte Attribute je Element, Textfelder erlauben nur languageID und languageLocaleID. CII_FEST: Attributwerte, die das Schema vorgibt. CII_VERBOTEN: Elemente, die das Schema kennt, eine amtliche Regel aber verbietet.", ""]
def obj(name, d): z.append(f"export const {name}: Readonly<Record<string, string>> = {{"); z.extend(f'  "{k}": "{v}",' for k, v in d.items()); z.append("};"); z.append("")
obj("UBL_AUFBAU", {t.removesuffix("Type"): kette(typen[t]) for t in erreicht})
obj("UBL_TYP", {k: v.removesuffix("Type") for k, v in alias})
obj("UBL_ART", {k: " ".join(v) for k, v in arten.items()} | {"betrag": " ".join(betraege)})
obj("UBL_ATTRIBUTE", uattr)
obj("CII_AUFBAU", {t.removesuffix("Type"): kette([(("/" if ty in ctyp else "") + n, q) for n, q, ty in ctyp[t]]) for t in cerr})
obj("CII_TYP", {k: v for k, v in (eind | mehr).items() if v != k and v != "s"})
obj("CII_ATTRIBUTE", cattribut)
obj("CII_FEST", {w: " ".join(namen) for w, namen in festwerte.items()})
obj("CII_VERBOTEN", {f"{typ.removesuffix('Type')}.{name}": regel for (typ, name), regel in sorted(verboten.items(), key=lambda x: x[1])})
obj("CODES", {k: " ".join(v) for k, v in listen.items()} | {"mime": " ".join(mime)})
open(AUS, "w", encoding="utf-8", newline="\n").write("\n".join(z))
import gzip, os
r = open(AUS, "rb").read(); print("Ausgabe", len(r), "Bytes, gepackt", len(gzip.compress(r)))
