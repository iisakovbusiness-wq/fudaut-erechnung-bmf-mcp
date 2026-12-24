# E-Rechnungs-Prüfer: Daten und amtliche Vergleichsfälle

Maßstab für den Prüfer unter `src` ist das amtliche Prüfprogramm der KoSIT, der Stelle hinter der XRechnung:
**„Fehler“ heißt, das amtliche Programm lehnt die Rechnung ab.** Alles andere ist Warnung oder Hinweis. Umgekehrt ist „kein Fehler“ keine amtliche Annahme, denn der Prüfer kennt nicht jede Regel.

| Datei | Zweck |
|---|---|
| `daten-erzeugen.py` | erzeugt `src/amtliche-daten.ts` (Aufbau und Codelisten) aus Schema und Regeln der KoSIT |
| `amtliche-faelle.json` | 5.102 verschiedene Rechnungen und Gutschriften, jede mit dem Urteil des amtlichen Programms und allen Regeln aus seinem Bericht; fast alle sind Abwandlungen von 14 Grundrechnungen |
| `faelle.py` | packt die Rechnungen aus und übernimmt neue Urteile |

`npm test` vergleicht den Prüfer mit allen Urteilen. Auch jede Regelnummer, die er zu einem Fehler nennt, muss im amtlichen Bericht stehen. Nur wo das amtliche Programm keine Einzelregeln nennt (Verstoß gegen das Schema, Abbruch), ist nichts zu vergleichen.

## Neue Fassung der XRechnung einspielen (in der Regel zweimal im Jahr)

Drei Archive in diesen Ordner laden und entpacken: `validator.jar`, `config/` und `suite/` (nicht einchecken). Alle Befehle laufen von hier aus, weil das amtliche Programm Pfade mit `..` ablehnt.

- https://github.com/itplr-kosit/validator/releases
- https://github.com/itplr-kosit/validator-configuration-xrechnung/releases
- https://github.com/itplr-kosit/xrechnung-testsuite/releases

```bash
# 1. Aufbau und Codelisten neu erzeugen (Datum = Stand der KoSIT-Fassung)
python3 daten-erzeugen.py config suite ../../src/amtliche-daten.ts 31.08.2026

# 2. Vergleichsfälle auspacken und amtlich prüfen lassen (je Paket 100 Dateien, zusammen rund zehn Minuten).
#    Das Programm endet mit der Zahl der abgelehnten Dateien, deshalb „|| true“.
python3 faelle.py auspacken faelle
ls faelle/*.xml | xargs -n 100 sh -c 'java -jar validator.jar -s config/scenarios.xml -r config -o berichte "$@" || true' _
python3 faelle.py urteile berichte

# 3. Prüfer dagegen laufen lassen; der Test nennt jede Abweichung mit Namen
npm test
```

Ändert sich ein Urteil, steht in `src/pflicht-regeln.ts` (Pflichtfelder, Codelisten), `steuerpruefung.ts` (Steuerkategorien), `leerraum.ts` (Leerraum um Codes) oder
`zusammenhang.ts` (alles Übrige), welche Regel anzupassen ist. Die Nummer steht in der Meldung oder in `fehlercode-links.ts`; Verstöße gegen das Schema heißen dort `cvc-complex-type` und `cvc-datatype-valid`.

## Was der Prüfer nicht prüft

Zusatzregeln von Peppol, ZUGFeRD EXTENDED und CVD (Fahrzeugbeschaffung), die PDF/A-3-Konformität als Ganzes und die Echtheit von Steuernummern.
Kommentare mitten in einem Datum oder in der Kennung (BT-24) und `xsi:type` an einzelnen Feldern lehnt das amtliche Programm ab, ebenso eine Zeitzone am Ende eines Zeitraums in UBL (`2026-12-31Z`). Der Prüfer meldet nichts davon. Aus Rechnungsprogrammen ist keines davon bekannt.
