"""Gegenbeispiele für den E-Rechnungs-Prüfer und ihr amtliches Urteil (amtliche-faelle.json).

  python faelle.py auspacken <ordner>    schreibt jede Rechnung als XML-Datei
  python faelle.py urteile <berichte>    übernimmt die Urteile aus den Berichten des KoSIT-Validators

Aufbau eines Falls: Name, Grundrechnung, Änderungen (Stelle, gelöschte Zeichen, neuer Text), Urteil.
Urteil leer = angenommen, „kein Szenario“ = das Programm kennt die Fassung nicht, „ohne Regel“ = abgelehnt, ohne eine Regel zu nennen,
sonst alle Regeln aus dem Bericht, durch Leerzeichen getrennt: erst die Fehler, dann Warnungen und Hinweise.
Ablauf mit allen Befehlen: README.md.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

DATEI = Path(__file__).with_name("amtliche-faelle.json")

def rechnung(daten: dict, fall: list) -> str:
    text = daten["basen"][fall[1]]
    for stelle, weg, neu in reversed(fall[2]):
        text = text[:stelle] + neu + text[stelle + weg:]
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + text

def als_text(daten: dict) -> str:
    """Eine Zeile je Grundrechnung und je Fall, damit eine Änderung im Vergleich zweier Stände lesbar bleibt. Unsichtbare Zeichen stehen als \\u-Folge da."""
    zeile = lambda wert: re.sub("[^ -~\u00a1-\u017f\u20ac\u2026]", lambda z: json.dumps(z[0])[1:-1], json.dumps(wert, ensure_ascii=False, separators=(",", ":")))
    basen = ",\n".join(f"{zeile(name)}:{zeile(text)}" for name, text in daten["basen"].items())
    return (f'{{\n"quelle":{zeile(daten["quelle"])},\n"aufbau":{zeile(daten["aufbau"])},\n"basen":{{\n{basen}\n}},\n'
            '"faelle":[\n' + ",\n".join(zeile(fall) for fall in daten["faelle"]) + "\n]}\n")

def urteil(bericht: Path) -> str:
    wurzel = ET.parse(bericht).getroot()
    if not any(e.tag.endswith("}reject") for e in wurzel.iter()):
        return ""
    if any(e.tag.endswith("}noScenarioMatched") for e in wurzel.iter()):
        return "kein Szenario"
    # Abgelehnt wird auch wegen Meldungen, die der Bericht nur als Warnung oder Hinweis führt
    meldungen = [m.get("code") for stufe in ("error", "warning", "information") for m in wurzel.iter() if m.tag.endswith("}message") and m.get("level") == stufe]
    return " ".join(dict.fromkeys(code for code in meldungen if code)) or "ohne Regel"

def main(befehl: str, ordner: Path) -> int:
    daten = json.loads(DATEI.read_text(encoding="utf-8"))
    namen = [fall[0].replace("/", "+") for fall in daten["faelle"]]
    if befehl == "auspacken":
        ordner.mkdir(parents=True, exist_ok=True)
        for name, fall in zip(namen, daten["faelle"]):
            (ordner / f"{name}.xml").write_text(rechnung(daten, fall), encoding="utf-8", newline="\n")
        print(len(namen), "Rechnungen geschrieben")
        return 0
    neu = {name: urteil(ordner / f"{name}-report.xml") for name in namen if (ordner / f"{name}-report.xml").exists()}
    if len(neu) < len(namen):
        print(len(namen) - len(neu), "Berichte fehlen, nichts geändert:", ", ".join(n for n in namen if n not in neu)[:400])
        return 1
    anders = [(name, fall[3], neu[name]) for name, fall in zip(namen, daten["faelle"]) if fall[3] != neu[name]]
    for name, fall in zip(namen, daten["faelle"]):
        fall[3] = neu[name]
    DATEI.write_text(als_text(daten), encoding="utf-8", newline="\n")
    print(len(anders), "Urteile geändert")
    for name, vorher, nachher in anders:
        print(f"  {name}: {vorher or 'angenommen'} -> {nachher or 'angenommen'}")
    return 0

if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("auspacken", "urteile"):
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], Path(sys.argv[2])))
