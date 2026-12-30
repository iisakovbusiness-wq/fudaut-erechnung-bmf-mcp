/** Vom Befund des Prüfers zur amtlichen Regelnummer. Ohne Daten und Serverzugriff, damit das Bauteil im Browser ihn mitladen kann. */
const NUMMER = /(?:PEPPOL-EN16931-R\d{3}(?:-\d)?|(?:UBL|CII)-(?:SR|CR|DT)-\d+|BR-[A-Z]{1,3}-\d+(?:-[ab](?![a-z]))?|BR-\d{2}|cvc-complex-type|cvc-datatype-valid)(?!\d)/;

/** Befunde, deren Meldung keine Regelnummer nennt. */
export const ZUORDNUNG: Readonly<Record<string, string>> = {
  EN16931_BR_CO_10_BT106_SUMME: "BR-CO-10",
  EN16931_BR_CO_13_BT109_ARITHMETIK: "BR-CO-13",
  EN16931_BR_CO_14_BT110_STEUERSUMME: "BR-CO-14",
  EN16931_BR_CO_15_BT112_BRUTTO: "BR-CO-15",
  EN16931_BR_CO_16_BT115_ZAHLBETRAG: "BR-CO-16",
  EN16931_STEUERBETRAG_RECHENFEHLER: "BR-CO-17",
  EN16931_UNGUELTIGES_ZAHLENFORMAT: "cvc-datatype-valid",
  USTG_STEUERNUMMER_FEHLT: "BR-DE-16",
  BMF_2026_UNUEBLICHER_TYPCODE: "BR-DE-17",
  BMF_2026_STORNO_BEZUGSRECHNUNG_FEHLT: "BR-DE-26",
  XR_BG16_ZAHLUNG: "BR-DE-1",
  XR_VERALTET: "BR-DE-21",
  XR_BT23_PROZESS: "PEPPOL-EN16931-R001",
  XR_BT49_ADRESSE: "PEPPOL-EN16931-R010",
  XR_BT34_ADRESSE: "PEPPOL-EN16931-R020",
  XR_DEX09_ZAHLBETRAG: "BR-DEX-09",
  EN16931_SUMMEN_FEHLEN: "cvc-complex-type",
  AUFBAU_REIHENFOLGE: "cvc-complex-type",
  AUFBAU_UNBEKANNT: "cvc-complex-type",
  AUFBAU_PFLICHTELEMENT: "cvc-complex-type",
  AUFBAU_ZU_OFT: "cvc-complex-type",
  AUFBAU_ATTRIBUT: "cvc-complex-type",
  AUFBAU_WAEHRUNG: "cvc-complex-type",
  AUFBAU_INHALT: "cvc-complex-type",
  AUFBAU_FORMAT: "cvc-datatype-valid",
  BASIC_FELD: "cvc-complex-type",
};

export function regelVon(befund: { code: string; meldung: string; stufe?: string }): string | undefined {
  // Zitate aus der Datei weglassen, dort kann ein Wert wie eine Regelnummer aussehen. Vom ersten bis zum letzten Anführungszeichen, denn der Wert kann selbst welche tragen.
  const genannt = NUMMER.exec(befund.meldung.replace(/„[^]*“|"[^]*"/g, ""))?.[0];
  // Was beim Aufbau nur eine Warnung ist, meldet das amtliche Programm nicht, auch nicht als Schemafehler.
  return genannt ?? (befund.code.startsWith("AUFBAU_") && befund.stufe && befund.stufe !== "fehler" ? undefined : ZUORDNUNG[befund.code]);
}
