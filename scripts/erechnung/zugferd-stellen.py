"""Baut zu jeder Stelle, an der das Profil EXTENDED von ZUGFeRD einen Code verlangt, eigene Prüffälle: erster und letzter zulässiger Wert,
ein falscher Wert und, wo der Code in einem Attribut steht, dieselbe Rechnung ohne das Attribut.

  python3 -I zugferd-stellen.py <Ordner mit FACTUR-X_EXTENDED.xslt und FACTUR-X_EXTENDED_codedb.xml> <Zielordner>

Von Hand gesuchte Stellen sind nie alle: Am 29.12.2026 fehlten nach der Handauswahl noch neun Codestellen und 25 Attribute.
Schreibt <Zielordner>/stellen.json und <Zielordner>/faelle und legt <Zielordner>/urteile an. Wer urteilt und wie verglichen wird, steht in README.md.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

UN = "urn:un:unece:uncefact:data:standard:"
NS = {"rsm": f"{UN}CrossIndustryInvoice:100", "ram": f"{UN}ReusableAggregateBusinessInformationEntity:100",
      "udt": f"{UN}UnqualifiedDataType:100", "qdt": f"{UN}QualifiedDataType:100"}
FALSCH = "ZZ9"
# BR-FXEXT-27 (Artikelmerkmale) und BR-CO-09 (Land der USt-IdNr.) halten den Wert gegen eine Liste im Regeltext selbst. Für sie baut dieses Skript keine Fälle, zugferd-faelle.json hat sie (ex-cl-merkmal-…, ex-cl-land-…).
LISTE_IM_REGELTEXT = 2
# Inhalt eines Feldes, dessen Attribut geprüft wird und das in der Grundrechnung fehlt
INHALT = {"@format": "20261229", "@unitCode": "1", "@schemeID": "4000001123452", "@mimeCode": "QUJD", "@listID": "1234"}

def voll(name: str) -> str:
    vor, kurz = name.split(":")
    return "{%s}%s" % (NS[vor], kurz)

def teile(pfad: str) -> list[str]:
    stueck, aus, tief = "", [], 0
    for z in pfad.replace("&quot;", '"').lstrip("/"):
        if z == "/" and not tief:
            aus.append(stueck)
            stueck = ""
            continue
        tief += (z == "[") - (z == "]")
        stueck += z
    return aus + [stueck]

def stellen(ordner: Path) -> dict:
    """Jede Regel, die einen Wert gegen eine Codeliste hält: Kennung, Pfad samt Bedingungen, Text oder Attribut, Nummer der Liste."""
    regeln = (ordner / "FACTUR-X_EXTENDED.xslt").read_text(encoding="utf-8")
    listen = {cl.get("id"): [w.get("value") for w in cl.iter() if w.tag.endswith("enumeration")]
              for cl in ET.parse(ordner / "FACTUR-X_EXTENDED_codedb.xml").getroot().iter() if cl.tag.endswith("cl")}
    gefunden = []
    for pfad, rumpf in re.findall(r'<xsl:template match="([^"]+)"[^>]*>(.*?)</xsl:template>', regeln, re.S):
        wert = dict(re.findall(r'<xsl:variable name="(codeValue\d+)" select="([^"]+)"', rumpf))
        for test, kennung in re.findall(r'<xsl:when test="([^"]*)"\s*/>\s*<xsl:otherwise>\s*<svrl:failed-assert[^>]*>\s*<xsl:attribute name="id">([^<]+)</xsl:attribute>', rumpf):
            m = re.search(r"\$(codeValue\d+)\)=0 or document\('[^']+'\)/codedb/cl\[@id=(\d+)\]", test)
            if m:
                gefunden.append({"id": kennung, "pfad": pfad, "wert": wert[m[1]], "liste": m[2]})
    tests = re.findall(r'<xsl:when test="([^"]*)"', regeln)
    verweise = sum("document(" in t for t in tests)
    if not gefunden or len(gefunden) != verweise:
        sys.exit(f"Das Regelwerk verweist {verweise} Mal auf eine Codeliste, erkannt sind {len(gefunden)} Stellen: Muster in stellen() anpassen.")
    eigene = sum("document(" not in t and re.search(r"contains\(' [^']+ '", t) is not None for t in tests)
    if eigene != LISTE_IM_REGELTEXT:
        print(f"ACHTUNG: {eigene} Regeln tragen ihre Codeliste im Regeltext, bekannt sind {LISTE_IM_REGELTEXT}. Neue von Hand in pflicht-regeln.ts nachbauen.")
    return {"stellen": gefunden, "listen": listen}

def rechnung(grund: str, stelle: dict, wert: str | None) -> ET.Element:
    """Legt fehlende Ebenen an, erfüllt die Bedingungen im Pfad und setzt den Wert. Ohne Wert fehlt das Attribut."""
    wurzel = ET.fromstring(grund)
    k = wurzel
    for t in teile(stelle["pfad"])[1:]:
        name, *bedingungen = re.split(r"(?=\[)", t)
        el = None if bedingungen else k.find(name, NS)
        if el is None:
            el = ET.SubElement(k, voll(name))
            if name.endswith("AttachmentBinaryObject"):
                el.set("filename", "anlage.pdf")
        for b in bedingungen:
            if m := re.fullmatch(r'\[ram:ChargeIndicator/udt:Indicator="(\w+)"\]', b):
                ET.SubElement(ET.SubElement(el, voll("ram:ChargeIndicator")), voll("udt:Indicator")).text = m[1]
            elif m := re.fullmatch(r'\[ram:TypeCode="(\w+)"\]', b):
                ET.SubElement(el, voll("ram:TypeCode")).text = m[1]
            elif m := re.fullmatch(r'\[@listID="(\w+)"\]', b):
                el.set("listID", m[1])
            elif b != "[not (@listID)]":
                raise ValueError(b)
        k = el
    if stelle["wert"] == ".":
        for c in list(k):
            k.remove(c)
        k.text = wert
        return wurzel
    k.attrib.pop(stelle["wert"][1:], None)
    if wert is not None:
        k.set(stelle["wert"][1:], wert)
    if not (k.text or "").strip():
        k.text = INHALT[stelle["wert"]]
    return wurzel

def main() -> None:
    regelordner, ziel = Path(sys.argv[1]), Path(sys.argv[2])
    if ziel.exists() and any(ziel.iterdir()):
        sys.exit(f"{ziel} ist nicht leer.")
    for kurz, lang in NS.items():
        ET.register_namespace(kurz, lang)
    grund = json.loads(Path(__file__).with_name("zugferd-faelle.json").read_text(encoding="utf-8"))["basen"]["ex"]
    daten = stellen(regelordner)
    (ziel / "faelle").mkdir(parents=True)
    (ziel / "urteile").mkdir()  # Saxon schreibt nur in einen vorhandenen Ordner
    zahl, ohne_fall = 0, []
    for s in daten["stellen"]:
        liste = daten["listen"][s["liste"]]
        assert liste and FALSCH not in liste, s["id"]
        arten = {"erster": liste[0], "letzter": liste[-1], "falsch": FALSCH, **({} if s["wert"] == "." else {"ohne": None})}
        try:
            bau = {art: ET.tostring(rechnung(grund, s, wert), encoding="unicode") for art, wert in arten.items()}
        except ValueError as bedingung:
            ohne_fall.append(f"{s['id']} {bedingung}")
            continue
        for art, text in bau.items():
            (ziel / "faelle" / f"{s['id']}-{art}.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n{text}', encoding="utf-8", newline="")
            zahl += 1
    daten["ohneFall"] = ohne_fall
    (ziel / "stellen.json").write_text(json.dumps(daten), encoding="utf-8")
    print(f"{len(daten['stellen'])} Codestellen, {zahl} Rechnungen; ohne Fall, weil die Bedingung den Wert schon nennt: {len(ohne_fall)}")
    for x in ohne_fall:
        print("  ", x)

if __name__ == "__main__":
    main()
