# E-Rechnungs-Prüfer: Daten und amtliche Vergleichsfälle

Maßstab für den Prüfer unter `src` ist das amtliche Prüfprogramm der KoSIT, der Stelle hinter der XRechnung. Für die Profile BASIC und EXTENDED gibt es dort kein Programm, Maßstab sind die Regeln von ZUGFeRD selbst.
**„Fehler“ soll einer Ablehnung durch das zuständige Programm entsprechen.** Alles andere ist Warnung oder Hinweis. Umgekehrt ist „kein Fehler“ keine amtliche Annahme, denn der Prüfer kennt nicht jede Regel.

| Datei | Zweck |
|---|---|
| `daten-erzeugen.py` | erzeugt `src/amtliche-daten.ts` (Aufbau und Codelisten) aus Schema und Regeln der KoSIT, dazu die Feldtabellen der Profile BASIC und EXTENDED aus dem Schema von ZUGFeRD |
| `amtliche-faelle.json` | 5.102 verschiedene Rechnungen und Gutschriften, jede mit dem Urteil des amtlichen Programms und allen Regeln aus seinem Bericht; fast alle sind Abwandlungen von 14 Grundrechnungen |
| `zugferd-faelle.json` | 2.195 weitere Rechnungen, die meisten zu EN 16931, BASIC und EXTENDED nach ZUGFeRD 2.6, jede mit dem Urteil des zuständigen Programms. Namen mit `ex-ort-`, `ba-ort-` und `ex-rand-`: ein Feld gefüllt, leer, doppelt oder mit Leerzeichen, je Feldname an einem Ort des Schemas |
| `faelle.py` | packt die Rechnungen aus und übernimmt neue Urteile |
| `zugferd-stellen.py`, `zugferd-stellen.mts` | bauen zu jeder Stelle, an der EXTENDED einen Code verlangt, eigene Rechnungen und vergleichen den Prüfer dort mit dem Regelwerk |

`npm test` vergleicht den Prüfer mit allen Urteilen. Auch jede Regelnummer, die er zu einem Fehler nennt, muss im amtlichen Bericht stehen. Nichts zu vergleichen ist, wo das Programm keine Einzelregeln nennt (Verstoß gegen das Schema, Abbruch). ZUGFeRD hat zum Teil eigene Nummern, die Zuordnung und die wenigen Ausnahmen stehen im Test.

## Neue Fassung der XRechnung einspielen (in der Regel zweimal im Jahr)

Drei Archive in diesen Ordner laden und entpacken: `validator.jar`, `config/` und `suite/` (nicht einchecken). Alle Befehle laufen von hier aus, weil das amtliche Programm Pfade mit `..` ablehnt.

- https://github.com/itplr-kosit/validator/releases
- https://github.com/itplr-kosit/validator-configuration-xrechnung/releases
- https://github.com/itplr-kosit/xrechnung-testsuite/releases

```bash
# 1. Aufbau und Codelisten neu erzeugen (Datum = Stand der KoSIT-Fassung, Zahl = Version von ZUGFeRD).
#    Die Schemata von BASIC und EXTENDED und die Regeln zu EXTENDED stecken in der Mustang-CLI, siehe unten.
jar xf Mustang-CLI.jar schema/ZF_260 xslt/ZF_260/FACTUR-X_EXTENDED.xslt xslt/ZF_260/FACTUR-X_BASIC_codedb.xml xslt/ZF_260/FACTUR-X_EXTENDED_codedb.xml
python3 -I daten-erzeugen.py config suite ../../src/amtliche-daten.ts 31.08.2026 schema/ZF_260 xslt/ZF_260/FACTUR-X_EXTENDED.xslt 2.6

# 2. Vergleichsfälle auspacken und amtlich prüfen lassen (je Paket 100 Dateien, zusammen rund zehn Minuten).
#    Das Programm endet mit der Zahl der abgelehnten Dateien, deshalb „|| true“.
python3 faelle.py auspacken faelle
ls faelle/*.xml | xargs -n 100 sh -c 'java -jar validator.jar -s config/scenarios.xml -r config -o berichte "$@" || true' _
python3 faelle.py urteile berichte

# 3. Prüfer dagegen laufen lassen; der Test nennt jede Abweichung mit Namen
npm test
```

Ändert sich ein Urteil, steht in `src/pflicht-regeln.ts` (Pflichtfelder, Codelisten), `steuerpruefung.ts` (Steuerkategorien), `leerraum.ts` (Leerraum um Codes), `minusnull.ts` (Null mit Minuszeichen) oder
`zusammenhang.ts` (alles Übrige), welche Regel anzupassen ist. Welche Codes je Fassung abweichen, steht als `CODES_ABWEICHEND` in `amtliche-daten.ts` und kommt mit `daten-erzeugen.py`. Die Nummer steht in der Meldung oder in `fehlercode-links.ts`; Verstöße gegen das Schema heißen dort `cvc-complex-type` und `cvc-datatype-valid`.

## Neue Fassung von ZUGFeRD einspielen

Für die Profile BASIC und EXTENDED gibt es kein Programm der KoSIT. Maßstab sind dort die Regeln von ZUGFeRD selbst, ausgeführt mit der freien Mustang-CLI (https://github.com/ZUGFeRD/mustangproject/releases).
EXTENDED rechnet milder als die Norm: Je Position, Nachlass und Zuschlag ist ein Cent Abweichung erlaubt, und einige Regeln entfallen. Im Code steht das im Feld `spielraum` (`invoiceModel.ts`) und am Schalter `streng`.
BASIC kennt weniger Felder als die Norm, EXTENDED mehr. Ihr Aufbau steht als `CII_BASIC` und `CII_EXTENDED` in `amtliche-daten.ts`, dazu in `CII_EXTENDED_ORTE`, was EXTENDED je Ort verlangt oder nur einmal zulässt. Alles kommt mit `daten-erzeugen.py` (oben, Schritt 1) neu.

Nicht nachgebaut sind die Zusatzregeln der französischen Fassung von EXTENDED (Kennung auf `-ctc-fr`). Dort meldet der Prüfer oft keinen Fehler, obwohl das Programm ablehnt.

```bash
python3 faelle.py auspacken zugferd --zugferd
ls zugferd/{en,xr,ubl}-*.xml | xargs -n 100 sh -c 'java -jar validator.jar -s config/scenarios.xml -r config -o berichte-zugferd "$@" || true' _
for f in zugferd/{ba,ex}-*.xml; do java -jar Mustang-CLI.jar --action validate --disable-file-logging --source "$f" > "berichte-zugferd/$(basename "$f" .xml)-mustang.xml"; done
python3 faelle.py urteile berichte-zugferd --zugferd
npm test

# Jede Codestelle in EXTENDED, auch die neuen, die in keiner Rechnung oben vorkommen; rund eine Minute. Nennt der Vergleich eine Stelle,
# gehört sie in pflicht-regeln.ts (Feld „extended“) und eine Rechnung dazu in zugferd-faelle.json.
unzip -j Mustang-CLI.jar 'xslt/ZF_260/FACTUR-X_EXTENDED*' -d regeln
python3 -I zugferd-stellen.py regeln stellen
java -cp Mustang-CLI.jar net.sf.saxon.Transform -s:stellen/faelle -xsl:regeln/FACTUR-X_EXTENDED.xslt -o:stellen/urteile
node --experimental-strip-types zugferd-stellen.mts stellen
```

ZUGFeRD übernimmt neue Codes früher als das Programm der KoSIT. Solche Codes stehen in `codelisten.ts` (`neuSeitZugferd26`): In EN 16931 warnt der Prüfer nur, in der XRechnung bleiben sie ein Fehler. Nimmt die KoSIT sie auf, kommen sie mit `daten-erzeugen.py` in die Codelisten und dort heraus.

## Was der Prüfer nicht prüft

Zusatzregeln von Peppol und CVD (Fahrzeugbeschaffung), die Zusatzregeln der französischen Fassung von EXTENDED, die eigenen, strengeren Regeln von ZUGFeRD für das Profil EN 16931, die PDF/A-3-Konformität als Ganzes und die Echtheit von Steuernummern.

Dazu kommen seltene Abweichungen, gemessen am 30.12.2026. Aus Rechnungsprogrammen ist keine davon bekannt.

Das zuständige Programm lehnt ab, der Prüfer meldet keinen Fehler:

- ein Kommentar mitten in einem Datum einer XRechnung oder, in CII, mitten in der Kennung (BT-24)
- XRechnung in UBL: eine Zeitzone wie `+14:00` am Zeitraum, wenn der Zeitraum einer Position dadurch nicht mehr in den der Rechnung passt
- CII: ein `xsi:type`, der an einem Codefeld den Typ eines anderen Codefelds nennt
- EN 16931: Codes, die ZUGFeRD 2.6 schon kennt und das Programm der KoSIT noch nicht. Hier steht eine Warnung, siehe oben
- BASIC und EXTENDED: eine Datei in UTF-16, die Mustang-CLI liest sie nicht

Der Prüfer meldet einen Fehler, das Programm nimmt die Rechnung an:

- EXTENDED: nur Leerraum in der Rechnungsnummer, einer Positionsnummer, einer Bezeichnung, einer Belegnummer oder im Namen von Verkäufer oder Käufer
- EXTENDED, bei manchen Rechnungen: eine leere Umsatzsteuerkategorie an einem Nachlass oder Zuschlag auf die Rechnung oder in der Aufschlüsselung
- EXTENDED: ein leerer Dateityp oder Dateiname an einer Anlage
- EXTENDED: ein falscher Ländercode in der Anschrift zur Registernummer eines Beteiligten an einer Position, etwa des Herstellers
- CII: ein Zeitraum, der vor seinem Beginn endet, wenn vor dem Datum des Beginns ein Leerzeichen steht
