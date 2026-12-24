# fudaut-erechnung-bmf-mcp

Checks German e-invoices on your own computer: XRechnung, ZUGFeRD PDFs and EN 16931 invoices in UBL or CII. Use it on the command line, in a build pipeline or as an MCP server for an AI assistant. No network calls, MIT licence.

You can try the same checks in your browser. The file stays on your device:
https://www.fudaut.com/en/e-rechnung-check

English | [Deutsch](#deutsch)

## How reliable is a result?

The yardstick is the official validator from KoSIT, the public body behind XRechnung. An **error** from `check` is meant to match a rejection by that validator; in the test suite it does so in every case. The reverse does not hold: **no errors is not an official approval**, because this tool does not know every rule.

The test suite compares `check` with the official verdicts on 5,102 different invoices and credit notes (KoSIT validator 1.6.3, XRechnung configuration 3.0.2 of 31 August 2026). Almost all of them are variations of 14 basic invoices with details changed or removed.

| Official verdict | Invoices | Result of `check` |
|---|---:|---|
| rejected | 2,596 | at least one error each |
| rejected | 25 | no error, only a note or warning on the profile |
| accepted | 2,481 | no errors |

The 25 with a note or warning name a profile for which the official configuration has no scenario, or break its extra rules for clean vehicles (CVD).

The test suite also checks the rule numbers: wherever the official report lists individual rules, every number that `check` gives for an error must be among them.

The public [ZUGFeRD sample collection](https://github.com/ZUGFeRD/corpus) contains 150 PDFs with invoice XML (checked on 24 December 2026). `check` finds the XML in all of them. 38 stop with an error that gives the reason: MINIMUM and BASIC WL (14) are not e-invoices under German VAT law, and the old ZUGFeRD 1.0 (24) is one only if both parties agreed on it. For 80 of the other 112 the official configuration has a scenario, and the verdicts match in all 80.

A **warning** goes beyond the official validator. Example: a final invoice deducts a part payment as a negative line. In its circular of 15 October 2026 the Federal Ministry of Finance accepts two other ways until 30 June 2030: the total in BT-113 with the details in the note BT-22, or an embedded attachment that the invoice refers to.

**Not checked:** additional rules of Peppol BIS, ZUGFeRD EXTENDED and clean vehicle procurement (CVD), PDF/A conformance of the PDF itself, and whether the details are true. If you need an official result, run the [KoSIT validator](https://github.com/itplr-kosit/validator).

## Command line

Requires Node.js 20 or later and git. Messages are in German.

```bash
npx -y github:iisakovbusiness-wq/fudaut-erechnung-bmf-mcp check invoice.xml invoice.pdf
```

| Command | What it does |
|---|---|
| `check <file> …` | E-invoice as XML or PDF: structure, required fields, code lists, totals, VAT breakdown, XRechnung rules, part payments |
| `check-xmp <file.pdf> …` | Metadata of a ZUGFeRD PDF: version, profile, embedded XML. A missing version is the case JTL-Wawi tracks as WAWI-86919 |
| `check-storno <file.xml> …` | Credit notes and corrections, for example from Shopware 6: reversed signs, missing reference, rounding. No other rules |
| `parse-gaeb <file> …` | GAEB X83, X84 or X86: recalculates the totals, prints all items with `--json` |

| Exit code | Meaning |
|---:|---|
| 0 | no errors found |
| 1 | errors in the file or an empty file, with `--strict` also warnings |
| 2 | wrong call, file missing or larger than 20 MB |

With several files, the highest code counts. `--json` prints the full result, `--help` lists all options.

What does a rule number such as BR-CO-10 mean? This reference explains every rule that can get an XRechnung rejected in one sentence. 55 codes have their own page with causes, the fix and an XML example:
https://www.fudaut.com/en/e-rechnung-check/fehlercodes

## MCP server

```json
{
  "mcpServers": {
    "erechnung": {
      "command": "npx",
      "args": ["-y", "github:iisakovbusiness-wq/fudaut-erechnung-bmf-mcp"],
      "env": { "ERECHNUNG_ORDNER": "/absolute/path/to/invoices" }
    }
  }
}
```

The server offers the four commands as tools: `check_bmf_2026_erechnung`, `check_zugferd_pdfa3_xmp`, `check_shopware_storno_math` and `parse_gaeb_xml`. All of them only read. Paths outside `ERECHNUNG_ORDNER`, links that lead out of it and files over 20 MB are refused. The log on stderr holds the time, tool, file path and a short result such as the number of errors, but no invoice contents.

Docker:

```bash
docker build -t fudaut-erechnung-bmf-mcp .
docker run -i --rm -v /path/to/invoices:/data:ro -e ERECHNUNG_ORDNER=/data fudaut-erechnung-bmf-mcp
```

## Development

```bash
npm ci
npm test
```

The checks are in `src/`, sample invoices with fictional companies in `fixtures/`. [`scripts/erechnung/README.md`](scripts/erechnung/README.md) explains in German how to move to a new XRechnung release.

Built and maintained by Ilia Isakov, [Fudaut](https://www.fudaut.com/en). For checks inside your own invoicing process:
https://www.fudaut.com/en/e-rechnung-automatisieren

---

## Deutsch

Prüft E-Rechnungen auf dem eigenen Rechner: XRechnung, ZUGFeRD-PDF und Rechnungen nach EN 16931 in UBL oder CII. Das Programm läuft auf der Kommandozeile, in einer Build-Strecke oder als MCP-Server für einen KI-Assistenten und greift nicht auf das Netz zu.

Dieselbe Prüfung gibt es im Browser, die Datei bleibt auf dem Gerät:
https://www.fudaut.com/de/e-rechnung-check

```bash
npx -y github:iisakovbusiness-wq/fudaut-erechnung-bmf-mcp check rechnung.xml rechnung.pdf
```

**So ist ein Ergebnis zu lesen:** Maßstab ist das amtliche Prüfprogramm der KoSIT, der Stelle hinter der XRechnung. Ein **Fehler** bei `check` soll einer Ablehnung durch das amtliche Programm entsprechen, im Testlauf ist das ausnahmslos so. Umgekehrt ist **„kein Fehler“ keine amtliche Annahme**, denn das Programm kennt nicht jede Regel. Der Testlauf vergleicht `check` mit den amtlichen Urteilen über 5.102 verschiedene Rechnungen und Gutschriften, fast alle Abwandlungen von 14 Grundrechnungen: 2.596 abgelehnte haben jeweils mindestens einen Fehler, 2.481 angenommene keinen. Bei 25 weiteren abgelehnten steht nur ein Hinweis oder eine Warnung: Für ihr Profil gibt es kein amtliches Prüfszenario, oder sie verletzen Zusatzregeln für saubere Fahrzeuge (CVD). Auch die Regelnummern sind geprüft: Nennt der amtliche Bericht einzelne Regeln, muss jede Nummer darunter sein, die `check` zu einem Fehler angibt.

Eine **Warnung** geht darüber hinaus. Beispiel: Eine Schlussrechnung zieht eine Abschlagszahlung als Minusposition ab. Das BMF-Schreiben vom 15.10.2026 lässt bis zum 30.06.2030 zwei andere Wege gelten: die Summe in BT-113 mit den Einzelheiten in BT-22 oder einen eingebetteten Anhang, auf den die Rechnung hinweist.

**Nicht geprüft** werden Zusatzregeln von Peppol, ZUGFeRD EXTENDED und CVD, die PDF/A-Konformität der PDF-Datei und ob die Angaben stimmen.

Was bedeutet eine Regelnummer wie BR-CO-10? Dieses Verzeichnis erklärt jede Regel, an der eine XRechnung scheitern kann, in einem Satz. Zu 55 Codes gibt es eine eigene Seite mit Ursachen, Lösung und XML-Beispiel:
https://www.fudaut.com/de/e-rechnung-check/fehlercodes

Die vier Befehle, die Endecodes und die Einrichtung als MCP-Server stehen oben, `--help` zeigt alle Schalter auf Deutsch. Prüfung im eigenen Rechnungslauf:
https://www.fudaut.com/de/e-rechnung-automatisieren

## Licence, data sources and trademarks

MIT licence, see [`LICENSE`](LICENSE). Test invoices and code lists come from works of KoSIT, CEN, OASIS and UN/CEFACT, see [`NOTICE`](NOTICE).

JTL and JTL-Wawi are trademarks of JTL-Software-GmbH, Shopware of shopware AG, ZUGFeRD of AWV e.V. This project is not affiliated with, reviewed or certified by them, by KoSIT or by GAEB. All company, project and invoice details in `fixtures/` are fictional.
