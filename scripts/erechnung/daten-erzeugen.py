# Erzeugt src/amtliche-daten.ts aus der KoSIT-Konfiguration: Aufbau (XSD) und Codelisten (Regeln BR-CL-*).
# Aufgenommen werden die Gruppen, die in den amtlichen Beispielrechnungen (xrechnung-testsuite) vorkommen; andere Gruppen
# des Schemas kennt die Prüfung nur dem Namen nach und schaut nicht hinein. Gutschriften fehlen in den Beispielen, ihre
# Positionsgruppe ist deshalb von Hand genannt.
# Die ZUGFeRD-Profile BASIC und EXTENDED haben eigene Schemata, EXTENDED dazu Regeln, wie oft ein Feld an einem Ort stehen darf. Beides
# liegt in der Mustang-CLI: jar xf Mustang-CLI.jar schema/ZF_260 xslt/ZF_260. Neben der Regeldatei liegen dort auch die Codelisten beider Profile (FACTUR-X_…_codedb.xml).
# Aufruf: python3 -I daten-erzeugen.py <config-ordner> <testsuite-ordner> <ausgabe.ts> <Stand der Konfiguration> <Ordner schema/ZF_…> <Regeldatei FACTUR-X_EXTENDED.xslt> <Version von ZUGFeRD>
import glob, os, re, sys
import xml.etree.ElementTree as ET
K, SUITE, AUS, STAND, SCHEMATA, REGELN, ZUGFERD = sys.argv[1:8]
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
MENGEN = {("0", "1"): "?", ("0", "unbounded"): "*", ("1", "1"): "!", ("1", "unbounded"): "+", ("0", "2"): "2", ("0", "3"): "3"}
def menge(e):
    mi, ma = e.get("minOccurs", "1"), e.get("maxOccurs", "1")
    if (mi, ma) not in MENGEN: raise SystemExit(f"unerwartete Anzahl {mi} bis {ma}")
    return MENGEN[(mi, ma)]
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

# --- ZUGFeRD BASIC: dieselben Typnamen wie in CII, aber weniger Kinder, andere Anzahlen und nur drei Attribute
def zugferdschema(profil):
    typ, attr = {}, {}
    for d in sorted(glob.glob(f"{SCHEMATA}/{profil}/*.xsd")):
        for ct in ET.parse(d).getroot().findall(X + "complexType"):
            s = ct.find(X + "sequence")
            if s is not None: typ[ct.get("name")] = [(e.get("name"), menge(e), lokal(e.get("type") or "")) for e in s.findall(X + "element")]
            else: attr[ct.get("name")] = attribute(ct) if ct.find(X + "simpleContent") is not None else ""
    return typ, attr
btyp, battr = zugferdschema("BASIC")
btyp["BillingPeriodType"] = btyp["SpecifiedPeriodType"]
for t in btyp: btyp[t] = [(n, q, "BillingPeriodType" if n == "BillingSpecifiedPeriod" else ty) for n, q, ty in btyp[t]]
berr, offen = [], ["CrossIndustryInvoiceType"]
while offen:
    t = offen.pop(0)
    if t in berr: continue
    berr.append(t); offen += [ty for _, _, ty in btyp[t] if ty in ctyp]
fremd = [f"{t}.{n}" for t in berr for n, _, _ in btyp[t] if n not in {k[0] for k in ctyp[t]}]
if fremd: raise SystemExit("BASIC kennt Elemente, die in CII fehlen: " + " ".join(fremd))
print("BASIC", len(berr), "Typen,", sum(len(btyp[t]) for t in berr), "Kinder")

# --- ZUGFeRD EXTENDED: eigenes Schema. Das Datum in einem Belegbezug (FormattedDateTimeType) prüft aufbau.ts als Wert, nicht als Gruppe.
etyp, eattr = zugferdschema("EXTENDED"); etyp.pop("FormattedDateTimeType")
print("EXTENDED", len(etyp), "Typen,", sum(len(k) for k in etyp.values()), "Kinder")
# Alle Orte, die das Schema kennt, als Weg ab der Wurzel, je mit Kindern und erlaubter Anzahl
orte, offen = {}, [((), "CrossIndustryInvoiceType")]
while offen:
    weg, t = offen.pop(); orte[weg] = {n: q for n, q, _ in etyp.get(t, [])}
    offen += [((*weg, n), ty) for n, _, ty in etyp.get(t, [])]
# Bindende Regeln je Ort zur Anzahl eines Kindes. Was schon das Schema verlangt, entfällt; Pflichtattribute stehen in pflicht-regeln.ts.
zusatz = {}
for t in ET.parse(REGELN).getroot().iter(XSL + "template"):
    for fa in t.iter(SVRL + "failed-assert"):
        text = " ".join("".join(x.itertext()) for x in fa.iter(SVRL + "text"))
        m = re.search(r"Element '\w+:(\w+)' (?:must occur (exactly|at least) 1|may occur at maximum (\d))", " ".join(text.split()))
        if not m: continue
        if {**fa.attrib, **{a.get("name"): "".join(a.itertext()).strip() for a in fa.iter(XSL + "attribute")}}.get("flag") != "fatal": raise SystemExit("Häufigkeitsregel, die nur warnt: " + text)
        weg = tuple(re.sub(r"\w+:|\"", "", s) for s in re.findall(r"/((?:[^/\[]|\[[^\]]*\])+)", t.get("match")))
        if weg[0] != "CrossIndustryInvoice" or "|" in t.get("match"): raise SystemExit("Ort nicht lesbar: " + t.get("match"))
        weg = weg[1:]; ist = orte.get(tuple(s.split("[")[0] for s in weg), {}).get(m[1])
        if ist is None: raise SystemExit(f"{m[1]} steht nicht im Schema: " + "/".join(weg))
        zahl = {"exactly": "!", "at least": "+"}.get(m[2]) or {"1": "?", "3": "3"}[m[3]]
        if zahl != ist and not (zahl in "?3" and ist in "!?"): zusatz.setdefault(weg, set()).add(m[1] + zahl)
# Gilt eine Angabe an jedem Ort mit derselben Endung, genügt die Endung
def endung(weg, soll):
    nackt = [s.split("[")[0] for s in weg]
    for n in range(1, len(weg)):
        gleich = [o for o in orte if list(o[-n:]) == nackt[-n:]]
        if all(any(soll in s and [x.split("[")[0] for x in w] == list(o) and w[-n:] == weg[-n:] for w, s in zusatz.items()) for o in gleich): return "/".join(weg[-n:])
    raise SystemExit("keine eindeutige Endung: " + "/".join(weg))
kurz = {}
for weg, angaben in zusatz.items():
    for soll in angaben: kurz.setdefault(endung(weg, soll), set()).add(soll)
eorte = {}
for ort, angaben in sorted(kurz.items()): eorte.setdefault(" ".join(sorted(angaben)), []).append(ort)
print("EXTENDED strenger als sein Schema:", sum(len(s) for s in zusatz.values()), "Angaben an", len(zusatz), "Orten, gekürzt auf", len(kurz))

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
# CODES trägt je Liste alles, was UBL oder CII kennt. Was in einer Fassung davon nicht gilt, steht mit „-“ in abweichend, was dort dazukommt, mit „+“.
abweichend = {}
def merke(fassung, name, gilt, alle):
    anders = ["-" + x for x in sorted(alle - gilt)] + ["+" + x for x in sorted(gilt - alle)]
    if anders: abweichend[f"{fassung}.{name}"] = " ".join(anders); print("  abweichend", fassung, name, " ".join(anders)[:160])
def beide(regel, name):
    a, b = set(liste(u[regel])), set(liste(c[regel]))
    merke("UBL", name, a, a | b); merke("CII", name, b, a | b)
    return sorted(a | b, key=lambda x: (len(x), x))
listen = {
    "typUbl": liste(u["BR-CL-01"], 0), "typUblGutschrift": liste(u["BR-CL-01"], 1), "typCii": liste(c["BR-CL-01"]),
    **{name: beide(regel, name) for name, regel in {
        "waehrung": "BR-CL-04", "land": "BR-CL-14", "zahlart": "BR-CL-16", "steuer": "BR-CL-18", "nachlass": "BR-CL-19", "zuschlag": "BR-CL-20", "befreiung": "BR-CL-22",
        "einheit": "BR-CL-23", "kennung": "BR-CL-10", "adresse": "BR-CL-25", "klassifikation": "BR-CL-13", "notiz": "BR-CL-08", "objekt": "BR-CL-07"}.items()},
    "ustLand": sorted(set(liste(u["BR-CO-09"])) | set(liste(c["BR-CO-09"]))),
}
for k, w in listen.items(): print("  ", k, len(w), len(" ".join(w)))
mime = re.findall(r"@mimeCode = '([^']+)'", u["BR-CL-24"][0]); print("   mime", mime)
# ZUGFeRD führt eigene Listen, nur mit Nummern statt Namen: Es gilt die Liste, die unserer am ähnlichsten ist. Rechnungsobjekt und Anlagentyp stehen in pflicht-regeln.ts.
for profil in ("BASIC", "EXTENDED"):
    nummern = [{e.get("value") for e in cl if e.get("value")} for cl in ET.parse(os.path.join(os.path.dirname(REGELN), f"FACTUR-X_{profil}_codedb.xml")).getroot().iter() if cl.tag.split("}")[-1] == "cl"]
    for name in ("waehrung", "land", "zahlart", "steuer", "nachlass", "zuschlag", "befreiung", "einheit", "kennung", "adresse", "notiz"):
        alle = set(listen[name]); gleich = lambda m: len(m & alle) / len(m | alle); gilt = max(nummern, key=gleich)
        if gleich(gilt) < .8: raise SystemExit(f"{profil}: keine passende Liste für {name}, höchstens {gleich(gilt):.2f}")
        merke(profil, name, gilt, alle)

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
     f"// 2 und 3 höchstens so oft. CII_BASIC und CII_EXTENDED: dasselbe für diese Profile, aus den Schemata von ZUGFeRD {ZUGFERD} (Mustang-CLI).",
     "// CII_EXTENDED_ORTE: was EXTENDED an einem Ort strenger verlangt als sein Schema. Ein Ort ist das Ende des Wegs zum Element, eine Bedingung steht in der Schreibweise von pfad.ts.",
     "// CODES_ABWEICHEND: was in einer Fassung (UBL, CII, BASIC, EXTENDED) von CODES abweicht, - gilt dort nicht, + kommt dort dazu.",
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
obj("CII_BASIC", {t.removesuffix("Type"): kette([(("/" if ty in ctyp else "") + n, q) for n, q, ty in btyp[t]]) for t in berr})
bnamen = {}
for t in berr:
    for n, _, ty in btyp[t]:
        if ty not in ctyp: bnamen.setdefault(n, set()).add(battr.get(ty, ""))
if any(len(w) > 1 for w in bnamen.values()): raise SystemExit("BASIC: Attribute hängen vom Elternelement ab")
obj("CII_BASIC_ATTRIBUTE", attributliste({(n, next(iter(w))) for n, w in bnamen.items()}))
obj("CII_EXTENDED", {t.removesuffix("Type"): kette([(("/" if ty in etyp else "") + n, q) for n, q, ty in etyp[t]]) for t in sorted(etyp)})
evon = {}
for t in etyp:
    for n, _, ty in etyp[t]: evon.setdefault(n, set()).add(ty.removesuffix("Type") if ty in etyp else ctypaus(ty))
if any(len(w) > 1 for w in evon.values()): raise SystemExit("EXTENDED: Bauart hängt vom Elternelement ab " + str({n: w for n, w in evon.items() if len(w) > 1}))
gruppe = {n for t in etyp for n, _, ty in etyp[t] if ty in etyp}
# Nur, was von CII_TYP abweicht; ohne Eintrag heißt der Typ wie das Element, ein Wert ist dann Text („s“)
obj("CII_EXTENDED_TYP", {n: v for n, (v,) in sorted((n, tuple(w)) for n, w in evon.items()) if v != ((eind | mehr).get(n) or (n if n in gruppe else "s"))})
ename = {}
for t in etyp:
    for n, _, ty in etyp[t]:
        if ty not in etyp: ename.setdefault(n, set()).add(eattr.get(ty, ""))
obj("CII_EXTENDED_ATTRIBUTE", attributliste({(n if len(ename[n]) == 1 else f"{t.removesuffix('Type')}.{n}", eattr.get(ty, "")) for t in etyp for n, _, ty in etyp[t] if ty not in etyp}))
obj("CII_EXTENDED_ORTE", {k: " | ".join(v) for k, v in sorted(eorte.items())})
obj("CODES", {k: " ".join(v) for k, v in listen.items()} | {"mime": " ".join(mime)})
obj("CODES_ABWEICHEND", abweichend)
open(AUS, "w", encoding="utf-8", newline="\n").write("\n".join(z))
import gzip
r = open(AUS, "rb").read(); print("Ausgabe", len(r), "Bytes, gepackt", len(gzip.compress(r)))
