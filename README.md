# fudaut-erechnung-bmf-mcp

Checks German e-invoices on your own computer: XRechnung, ZUGFeRD PDFs and EN 16931 invoices in UBL or CII. Use it on the command line, in a build pipeline or as an MCP server for an AI assistant. No network calls, MIT licence.

You can try the same checks in your browser. The file stays on your device:
https://www.fudaut.com/en/e-rechnung-check

English | [Deutsch](#deutsch)

## How reliable is a result?

The yardstick depends on the format:

- XRechnung and other invoices under EN 16931: the official validator from KoSIT, the public body behind XRechnung.
- The ZUGFeRD profiles BASIC and EXTENDED, which that validator does not cover: the rules of ZUGFeRD 2.6 (Factur-X 1.10.0, in force from 4 January 2027), run with the free [Mustang CLI](https://github.com/ZUGFeRD/mustangproject) 2.27.0.

An **error** from `check` is meant to match a rejection by the program for that format; in the test suite it does so in every case. The reverse does not hold: **no errors is not an official approval**, because this tool does not know every rule.

The test suite compares `check` with the official verdicts on 5,102 different invoices and credit notes (KoSIT validator 1.6.3, XRechnung configuration 3.0.2 of 31 August 2026). Almost all of them are variations of 14 basic invoices with details changed or removed.

| Official verdict | Invoices | Result of `check` |
|---|---:|---|
| rejected | 2,597 | at least one error each |
| rejected | 24 | no error, only a note or warning on the profile |
| accepted | 2,481 | no errors |

The 24 with a note or warning name a profile for which the official configuration has no scenario, or break its extra rules for clean vehicles (CVD).

A second set holds 2,195 more invoices, variations of six invoices of our own, most of them in the ZUGFeRD profiles EN 16931, BASIC and EXTENDED: 1,122 rejected, 1,073 accepted. `check` agrees on 2,190 of them. The other five are rejected, but `check` only gives a warning: they use codes that joined the EU code lists on 15 November 2026. ZUGFeRD 2.6 allows them, the KoSIT configuration does not yet.

A one-off comparison on 29 and 30 December 2026 covered more than 53,000 different altered invoices, more than 40,000 of them made from sample invoices by other authors. The gaps it revealed are closed, except for the rare cases listed in [`scripts/erechnung/README.md`](scripts/erechnung/README.md) (in German); 70 of these invoices still get a different result. A random sample of 4,036 other changes, drawn after the last correction, agreed in 4,032 cases. The other four are accepted invoices for which `check` reports an error.

The test suite also checks the rule numbers: wherever the report lists individual rules, the number that `check` gives for an error must be among them. ZUGFeRD 2.6 has numbers of its own in BASIC and EXTENDED. The test treats BR-FXEXT-…, BR-IG-… and BR-IP-… as the matching rules of EN 16931 and does not compare numbers for wrong codes (FX-SCH-…). The few exceptions are named in the [test](test/official-verdicts.test.mjs).

The public [ZUGFeRD sample collection](https://github.com/ZUGFeRD/corpus) contains 150 PDFs with invoice XML (checked on 29 December 2026). `check` finds the XML in all of them. 38 stop with an error that gives the reason: MINIMUM and BASIC WL (14) are not e-invoices under German VAT law, and the old ZUGFeRD 1.0 (24) is one only if both parties agreed on it. Of the remaining 112 files, 80 have a scenario in the official configuration and 24 use BASIC or EXTENDED; the verdicts match in all 104. The KoSIT validator rejects the other eight without checking any rules: seven name XRechnung 1.2 or 2.1 (`check` gives a warning), one declares a wrong character encoding (`check` gives an error).

Most **warnings** go beyond the official validator. Example: a final invoice deducts a part payment as a negative line. In its circular of 15 October 2026 the Federal Ministry of Finance accepts two other ways until 30 June 2030: the total in BT-113 with the details in the note BT-22, or an embedded attachment that the invoice refers to. Some warnings announce a rejection that `check` does not count as an error, such as an outdated XRechnung version or a code that the KoSIT configuration does not know yet. With `--strict`, warnings also give exit code 1.

**Not checked:** additional rules of Peppol BIS, of the French version of EXTENDED and of clean vehicle procurement (CVD); ZUGFeRD's own, stricter rules for the EN 16931 profile; PDF/A conformance of the PDF itself; and whether the details are true. A few rare gaps are listed in [`scripts/erechnung/README.md`](scripts/erechnung/README.md) (in German). If you need an official result, run the [KoSIT validator](https://github.com/itplr-kosit/validator). It has no scenario for BASIC and EXTENDED, so use the Mustang CLI there.

## Command line

Requires Node.js 20 or later and git. Messages are in German.

```bash
npx -y github:iisakovbusiness-wq/fudaut-erechnung-bmf-mcp check invoice.xml invoice.pdf
```

| Command | What it does |
|---|---|
| `check <file> …` | E-invoice as XML or PDF: structure, required fields, code lists, totals, VAT breakdown, XRechnung rules, part payments |
| `check-xmp <file.pdf> …` | Metadata of a ZUGFeRD PDF: version, profile, embedded XML. PDFs from older versions of JTL-Wawi can lack the version; according to JTL this is fixed from 2.1.6 and 2.2.4 on (WAWI-90702) |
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

Which ZUGFeRD version and which profile does a file use? This page shows how to tell from the file name and the identifier, and compares all versions and profiles:
https://www.fudaut.com/en/e-rechnung-check/zugferd-versionen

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

The checks are in `src/`, sample invoices with fictional companies in `fixtures/`. [`scripts/erechnung/README.md`](scripts/erechnung/README.md) explains in German how to move to a new release of XRechnung or ZUGFeRD.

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

**So ist ein Ergebnis zu lesen:** Maßstab ist für die XRechnung und andere Rechnungen nach EN 16931 das amtliche Prüfprogramm der KoSIT, der Stelle hinter der XRechnung. Die ZUGFeRD-Profile BASIC und EXTENDED prüft dieses Programm nicht, dort zählen die Regeln von ZUGFeRD 2.6 (Factur-X 1.10.0, gültig ab 04.01.2027), ausgeführt mit der freien [Mustang-CLI](https://github.com/ZUGFeRD/mustangproject) 2.27.0. Ein **Fehler** bei `check` soll einer Ablehnung durch das zuständige Programm entsprechen, im Testlauf ist das ausnahmslos so. Umgekehrt ist **„kein Fehler“ keine amtliche Annahme**, denn `check` kennt nicht jede Regel.

Der Testlauf vergleicht `check` mit den amtlichen Urteilen über 5.102 verschiedene Rechnungen und Gutschriften (Prüfprogramm 1.6.3, Konfiguration XRechnung 3.0.2 vom 31.08.2026), fast alle Abwandlungen von 14 Grundrechnungen: 2.597 abgelehnte haben jeweils mindestens einen Fehler, 2.481 angenommene keinen. Bei 24 weiteren abgelehnten steht nur ein Hinweis oder eine Warnung: Für ihr Profil gibt es kein amtliches Prüfszenario, oder sie verletzen Zusatzregeln für saubere Fahrzeuge (CVD).

Dazu kommen 2.195 weitere Rechnungen, Abwandlungen von sechs eigenen, die meisten in den ZUGFeRD-Profilen EN 16931, BASIC und EXTENDED: 1.122 abgelehnt, 1.073 angenommen. Bei 2.190 davon stimmt das Ergebnis überein. Die übrigen fünf sind abgelehnt, `check` warnt aber nur: Sie nutzen Codes, die seit dem 15.11.2026 in den Codelisten der EU-Kommission stehen. ZUGFeRD 2.6 lässt sie zu, die Prüfkonfiguration der KoSIT noch nicht.

Ein einmaliger Vergleich am 29. und 30.12.2026 umfasste mehr als 53.000 verschiedene veränderte Rechnungen, mehr als 40.000 davon aus Beispielrechnungen anderer Herausgeber. Die Lücken, die er zeigte, sind geschlossen, bis auf die seltenen Fälle in [`scripts/erechnung/README.md`](scripts/erechnung/README.md); 70 dieser Rechnungen bekommen noch ein anderes Ergebnis. Eine Zufallsprobe mit 4.036 anderen Veränderungen, gezogen nach der letzten Korrektur, stimmte in 4.032 Fällen überein. Die übrigen vier sind angenommene Rechnungen, zu denen `check` einen Fehler meldet.

Auch die Regelnummern sind geprüft: Nennt der Bericht einzelne Regeln, muss die Nummer darunter sein, die `check` zu einem Fehler angibt. ZUGFeRD 2.6 hat in BASIC und EXTENDED zum Teil eigene Nummern. BR-FXEXT-…, BR-IG-… und BR-IP-… zählt der Testlauf als die entsprechende Regel der EN 16931, bei falschen Codes (FX-SCH-…) vergleicht er die Nummern nicht. Die wenigen Ausnahmen nennt der [Test](test/official-verdicts.test.mjs).

In der öffentlichen [Beispielsammlung von ZUGFeRD](https://github.com/ZUGFeRD/corpus) enthalten 150 PDF ein Rechnungs-XML (Stand 29.12.2026). `check` findet es in allen. 38 davon sind keine E-Rechnung oder nur nach Absprache eine: MINIMUM, BASIC WL und das alte ZUGFeRD 1.0. Bei den 104 PDF, für die es einen Maßstab gibt, stimmt das Urteil überein. Die übrigen acht lehnt das Prüfprogramm der KoSIT ab, ohne die Regeln zu prüfen.

Die meisten **Warnungen** gehen über die amtliche Prüfung hinaus. Beispiel: Eine Schlussrechnung zieht eine Abschlagszahlung als Minusposition ab. Das BMF-Schreiben vom 15.10.2026 lässt bis zum 30.06.2030 zwei andere Wege gelten: die Summe in BT-113 mit den Einzelheiten in BT-22 oder einen eingebetteten Anhang, auf den die Rechnung hinweist. Manche kündigen eine Ablehnung an, die `check` nicht als Fehler zählt, etwa bei einer veralteten XRechnung-Version oder einem Code, den die Prüfkonfiguration der KoSIT noch nicht kennt. Mit `--strict` führen auch Warnungen zum Endecode 1.

**Nicht geprüft** werden Zusatzregeln von Peppol, der französischen Fassung von EXTENDED und für saubere Fahrzeuge (CVD), die eigenen, strengeren Regeln von ZUGFeRD für das Profil EN 16931, dazu die PDF/A-Konformität der PDF-Datei und ob die Angaben stimmen. Seltene Lücken nennt [`scripts/erechnung/README.md`](scripts/erechnung/README.md). Wer ein amtliches Ergebnis braucht, nimmt das [Prüfprogramm der KoSIT](https://github.com/itplr-kosit/validator). Für BASIC und EXTENDED hat es kein Szenario, dort hilft die Mustang-CLI.

Was bedeutet eine Regelnummer wie BR-CO-10? Dieses Verzeichnis erklärt jede Regel, an der eine XRechnung scheitern kann, in einem Satz. Zu 55 Codes gibt es eine eigene Seite mit Ursachen, Lösung und XML-Beispiel:
https://www.fudaut.com/de/e-rechnung-check/fehlercodes

Welche ZUGFeRD-Version und welches Profil steckt in einer Datei? Diese Seite zeigt, woran man es am Dateinamen und an der Kennung erkennt, und vergleicht alle Versionen und Profile:
https://www.fudaut.com/de/e-rechnung-check/zugferd-versionen

Die vier Befehle, die Endecodes und die Einrichtung als MCP-Server stehen oben, `--help` zeigt alle Schalter auf Deutsch. Prüfung im eigenen Rechnungslauf:
https://www.fudaut.com/de/e-rechnung-automatisieren

## Licence, data sources and trademarks

MIT licence, see [`LICENSE`](LICENSE). The first set of test invoices, the schemas and the code lists come from works of KoSIT, CEN, OASIS, UN/CEFACT, FeRD, FNFE-MPE and the European Commission, see [`NOTICE`](NOTICE). The second set of test invoices is our own.

JTL and JTL-Wawi are trademarks of JTL-Software-GmbH, Shopware of shopware AG, ZUGFeRD of AWV e.V. Factur-X and all other names belong to their owners. This project is not affiliated with, reviewed or certified by them, by KoSIT or by GAEB. All company, project and invoice details in `fixtures/` are fictional.
