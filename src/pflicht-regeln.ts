/**
 * Regeltabelle für pflichtangaben.ts: was eine Rechnung nach EN 16931 und XRechnung 3.0 enthalten muss, nicht enthalten darf
 * und welche Werte zulässig sind, je mit den Orten in UBL und CII (Pfadsprache: pfad.ts).
 * Kennungen und Bedingungen folgen den amtlichen Regeln der KoSIT-Prüfkonfiguration 3.0.2 vom 31.08.2026.
 */
type Paar = readonly [wo: string, was: string];
export interface Regel {
  code: string; regel: string; feld: string;
  /** Nur bei Rechnungen mit XRechnung-Kennung. */
  xr?: true;
  /** true: nur in der XRechnung-Erweiterung (Extension), false: nur außerhalb. */
  ext?: boolean;
  /** Verlangt die Norm, lehnt die amtliche Prüfung aber nicht ab. */
  stufe?: "warnung";
  /** `was` muss fehlen statt vorhanden sein. */
  verboten?: true;
  /** Die amtliche Regel fragt nur, ob die Angabe da ist; eine leere genügt ihr. Leere Elemente verbietet erst die XRechnung. */
  leerGilt?: "ubl" | "beide";
  /** Eigene Nummer, wenn die Angabe dasteht, aber leer ist. */
  leer?: string;
  /** Bei verbotenen Angaben die Nummer je Angabe. */
  je?: Readonly<Record<string, string>>;
  ubl?: Paar; cii?: Paar;
  de: string;
}

// Wiederkehrende Orte
export const HANDEL = "SupplyChainTradeTransaction";
export const VERTRAG = `${HANDEL}/ApplicableHeaderTradeAgreement`;
export const LIEFERUNG = `${HANDEL}/ApplicableHeaderTradeDelivery`;
export const ABRECHNUNG = `${HANDEL}/ApplicableHeaderTradeSettlement`;
export const UP = "InvoiceLine | CreditNoteLine";
export const CP = `${HANDEL}/IncludedSupplyChainTradeLineItem`;
export const up = (rest: string) => `InvoiceLine/${rest} | CreditNoteLine/${rest}`;
export const U_VERKAEUFER = "AccountingSupplierParty/Party", C_VERKAEUFER = `${VERTRAG}/SellerTradeParty`;
export const U_KAEUFER = "AccountingCustomerParty/Party", C_KAEUFER = `${VERTRAG}/BuyerTradeParty`;
export const U_VERTRETER = "TaxRepresentativeParty", C_VERTRETER = `${VERTRAG}/SellerTaxRepresentativeTradeParty`;
export const U_LIEFERORT = "Delivery/DeliveryLocation/Address", C_LIEFERORT = `${LIEFERUNG}/ShipToTradeParty/PostalTradeAddress`;
export const U_STEUER = "TaxTotal/TaxSubtotal", C_STEUER = `${ABRECHNUNG}/ApplicableTradeTax`;
export const C_ZAHLUNG = `${ABRECHNUNG}/SpecifiedTradeSettlementPaymentMeans`;
export const U_USTID = "PartyTaxScheme[TaxScheme/ID=VAT]/CompanyID", C_USTID = "SpecifiedTaxRegistration/ID[@schemeID=VA]";
export const NEIN = "false,0", JA = "true,1";

// Nachlass und Zuschlag, im Kopf wie in der Position
const U_NACHLASS = `AllowanceCharge[ChargeIndicator=${NEIN}]`, U_ZUSCHLAG = `AllowanceCharge[ChargeIndicator=${JA}]`;
const C_NACHLASS = `SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${NEIN}]`, C_ZUSCHLAG = `SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${JA}]`;
export const CP_ABRECHNUNG = `${CP}/SpecifiedLineTradeSettlement`;
const U_GRUND = "AllowanceChargeReason | AllowanceChargeReasonCode", C_GRUND = "Reason | ReasonCode";
const U_KATEGORIE = "TaxCategory[TaxScheme/ID=VAT]/ID", C_KATEGORIE = "CategoryTradeTax[TypeCode=VAT]/CategoryCode";

export const PFLICHT: readonly Regel[] = [
  { code: "EN16931_BR05", regel: "BR-05", feld: "BT-5", ubl: ["", "DocumentCurrencyCode"], cii: [ABRECHNUNG, "InvoiceCurrencyCode"], de: "Die Währung der Rechnung fehlt." },
  { code: "EN16931_BR08", regel: "BR-08", feld: "BG-5", ubl: [U_VERKAEUFER, "PostalAddress"], cii: [C_VERKAEUFER, "PostalTradeAddress"], de: "Die Anschrift des Verkäufers fehlt." },
  { code: "EN16931_BR09", regel: "BR-09", feld: "BT-40", ubl: [`${U_VERKAEUFER}/PostalAddress`, "Country/IdentificationCode"], cii: [`${C_VERKAEUFER}/PostalTradeAddress`, "CountryID"], de: "In der Anschrift des Verkäufers fehlt der Ländercode." },
  { code: "EN16931_BR10", regel: "BR-10", feld: "BG-8", ubl: [U_KAEUFER, "PostalAddress"], cii: [C_KAEUFER, "PostalTradeAddress"], de: "Die Anschrift des Käufers fehlt." },
  { code: "EN16931_BR11", regel: "BR-11", feld: "BT-55", ubl: [`${U_KAEUFER}/PostalAddress`, "Country/IdentificationCode"], cii: [`${C_KAEUFER}/PostalTradeAddress`, "CountryID"], de: "In der Anschrift des Käufers fehlt der Ländercode." },
  { code: "EN16931_BR17", regel: "BR-17", feld: "BT-59", leerGilt: "beide", ubl: ["PayeeParty", "PartyName/Name"], cii: ["//PayeeTradeParty", "Name"], de: "Der Name des abweichenden Zahlungsempfängers fehlt." },
  { code: "EN16931_BR18", regel: "BR-18", feld: "BT-62", ubl: [U_VERTRETER, "PartyName/Name"], cii: [C_VERTRETER, "Name"], de: "Der Name des Steuervertreters fehlt." },
  { code: "EN16931_BR19", regel: "BR-19", feld: "BG-12", ubl: [U_VERTRETER, "PostalAddress"], cii: [C_VERTRETER, "PostalTradeAddress"], de: "Die Anschrift des Steuervertreters fehlt." },
  { code: "EN16931_BR20", regel: "BR-20", feld: "BT-69", ubl: [`${U_VERTRETER}/PostalAddress`, "Country/IdentificationCode"], cii: [`${C_VERTRETER}/PostalTradeAddress`, "CountryID"], de: "In der Anschrift des Steuervertreters fehlt der Ländercode." },
  { code: "EN16931_BR56", regel: "BR-56", feld: "BT-63", leerGilt: "ubl", ubl: [U_VERTRETER, U_USTID], cii: [C_VERTRETER, C_USTID], de: "Die USt-IdNr. des Steuervertreters fehlt." },
  { code: "EN16931_BR_CO26", regel: "BR-CO-26", feld: "BT-29/BT-30/BT-31", ubl: [U_VERKAEUFER, `${U_USTID} | PartyIdentification/ID[@schemeID!=SEPA] | PartyLegalEntity/CompanyID`], cii: [C_VERKAEUFER, `ID | GlobalID | SpecifiedLegalOrganization/ID | ${C_USTID}`], de: "Der Verkäufer hat weder Kennung noch Registernummer noch USt-IdNr." },
  { code: "EN16931_BR57", regel: "BR-57", feld: "BT-80", ubl: [U_LIEFERORT, "Country/IdentificationCode"], cii: [C_LIEFERORT, "CountryID"], de: "In der Lieferanschrift fehlt der Ländercode." },
  { code: "EN16931_BR55", regel: "BR-55", feld: "BT-25", leerGilt: "ubl", ubl: ["BillingReference", "InvoiceDocumentReference/ID"], cii: [`${ABRECHNUNG}/InvoiceReferencedDocument`, "IssuerAssignedID"], de: "Der Verweis auf eine frühere Rechnung hat keine Rechnungsnummer." },
  { code: "EN16931_BR52", regel: "BR-52", feld: "BT-122", ubl: ["AdditionalDocumentReference", "ID"], cii: ["//AdditionalReferencedDocument", "IssuerAssignedID"], de: "Eine Anlage oder ein Objektverweis hat keine Kennung." },
  { code: "EN16931_CII_DT015", regel: "CII-DT-015", je: { URIID: "CII-DT-015", Name: "CII-DT-021", AttachmentBinaryObject: "CII-DT-022" }, feld: "BG-24", verboten: true, cii: ["//AdditionalReferencedDocument[TypeCode!=916]", "URIID | Name | AttachmentBinaryObject"], de: "Name, Adresse und Datei einer Anlage gehören zur Belegart 916." },
  { code: "EN16931_CII_DT018", regel: "CII-DT-018", je: { TypeCode: "CII-DT-018", URIID: "CII-DT-015", Name: "CII-DT-021", AttachmentBinaryObject: "CII-DT-022", ReferenceTypeCode: "CII-DT-024" }, feld: "BT-13/BT-12/BT-25", verboten: true, cii: ["//BuyerOrderReferencedDocument | //SellerOrderReferencedDocument | //ContractReferencedDocument | //DespatchAdviceReferencedDocument | //ReceivingAdviceReferencedDocument | //InvoiceReferencedDocument", "TypeCode | URIID | Name | AttachmentBinaryObject | ReferenceTypeCode"], de: "Der Verweis auf Bestellung, Vertrag, Lieferschein oder Vorrechnung trägt nur die Nummer." },
  { code: "EN16931_CII_DT024", regel: "CII-DT-024", feld: "BT-18/BT-128", verboten: true, cii: ["//AdditionalReferencedDocument[TypeCode!=130]", "ReferenceTypeCode"], de: "Ein Kennungsschema gehört nur zum Rechnungsobjekt mit der Belegart 130." },
  { code: "EN16931_CII_DT027", regel: "CII-DT-027", feld: "BT-26", verboten: true, cii: ["//BuyerOrderReferencedDocument | //SellerOrderReferencedDocument | //ContractReferencedDocument | //DespatchAdviceReferencedDocument | //ReceivingAdviceReferencedDocument | //AdditionalReferencedDocument", "FormattedIssueDateTime"], de: "Ein Belegdatum ist nur beim Verweis auf eine frühere Rechnung vorgesehen." },
  { code: "EN16931_UBL_CR666", regel: "UBL-CR-666", je: { Attachment: "UBL-CR-666", DocumentDescription: "UBL-CR-673" }, feld: "BT-18", verboten: true, ubl: ["//AdditionalDocumentReference[DocumentTypeCode=130]", "Attachment | DocumentDescription"], de: "Die Kennung des Rechnungsobjekts (Belegart 130) trägt weder Datei noch Beschreibung." },
  { code: "EN16931_ANLAGE_ART", regel: "UBL-DT-06", feld: "BT-125", leerGilt: "ubl", ubl: ["//EmbeddedDocumentBinaryObject", "@mimeCode"], de: "Bei einer eingebetteten Anlage fehlt der Dateityp (mimeCode)." },
  { code: "EN16931_ANLAGE_ART", regel: "BT-125", feld: "BT-125", stufe: "warnung", cii: ["//AttachmentBinaryObject", "@mimeCode"], de: "Bei einer eingebetteten Anlage fehlt der Dateityp (mimeCode)." },
  { code: "EN16931_ANLAGE_NAME", regel: "UBL-DT-07", feld: "BT-125", leerGilt: "ubl", ubl: ["//EmbeddedDocumentBinaryObject", "@filename"], de: "Bei einer eingebetteten Anlage fehlt der Dateiname." },
  { code: "EN16931_ANLAGE_NAME", regel: "BT-125", feld: "BT-125", stufe: "warnung", cii: ["//AttachmentBinaryObject", "@filename"], de: "Bei einer eingebetteten Anlage fehlt der Dateiname." },
  { code: "EN16931_UBL_SR53", regel: "UBL-SR-53", feld: "BT-31/BT-32/BT-48", leerGilt: "ubl", ubl: ["//PartyTaxScheme", "CompanyID"], de: "Eine Steuerangabe nennt keine Nummer." },
  { code: "EN16931_UBL_SR53_ART", regel: "UBL-SR-53", feld: "BT-31/BT-32/BT-48", leerGilt: "ubl", ubl: ["//PartyTaxScheme", "TaxScheme/ID"], de: "Bei einer Steuernummer fehlt die Steuerart, zum Beispiel VAT." },
  { code: "EN16931_BR_CO19", regel: "BR-CO-19", feld: "BG-14", ubl: ["InvoicePeriod", "StartDate | EndDate | DescriptionCode"], cii: [`${ABRECHNUNG}/BillingSpecifiedPeriod`, "StartDateTime | EndDateTime"], de: "Der Abrechnungszeitraum hat weder Beginn noch Ende." },

  // Zahlung
  { code: "EN16931_BR49", regel: "BR-49", feld: "BT-81", ubl: ["PaymentMeans", "PaymentMeansCode"], cii: [C_ZAHLUNG, "TypeCode"], de: "Bei den Zahlungsangaben fehlt der Code der Zahlungsart." },
  { code: "EN16931_BR61", regel: "BR-61", leer: "BR-50", feld: "BT-84", ubl: ["PaymentMeans[PaymentMeansCode=30,58]", "PayeeFinancialAccount/ID"], de: "Für die Überweisung fehlt die Kontoverbindung (IBAN)." },
  { code: "EN16931_BR61", regel: "CII-SR-470", leer: "BR-50", feld: "BT-84", cii: [`${C_ZAHLUNG}[TypeCode=30,58]`, "PayeePartyCreditorFinancialAccount/IBANID | PayeePartyCreditorFinancialAccount/ProprietaryID"], de: "Für die Überweisung fehlt die Kontoverbindung (IBAN)." },

  // Steueraufschlüsselung
  { code: "EN16931_BR_CO18", regel: "BR-CO-18", feld: "BG-23", ubl: ["", U_STEUER], cii: [ABRECHNUNG, "ApplicableTradeTax"], de: "Die Steueraufschlüsselung fehlt." },
  { code: "EN16931_BR45", regel: "BR-45", feld: "BT-116", ubl: [U_STEUER, "TaxableAmount"], cii: [C_STEUER, "BasisAmount"], de: "In der Steueraufschlüsselung fehlt die Bemessungsgrundlage." },
  { code: "EN16931_BR46", regel: "BR-46", feld: "BT-117", ubl: [U_STEUER, "TaxAmount"], cii: [C_STEUER, "CalculatedAmount"], de: "In der Steueraufschlüsselung fehlt der Steuerbetrag." },
  { code: "EN16931_BR47", regel: "BR-47", feld: "BT-118", ubl: [U_STEUER, "TaxCategory[TaxScheme/ID=VAT]/ID"], cii: [ABRECHNUNG + "/ApplicableTradeTax", ".[TypeCode=VAT]/CategoryCode"], de: "In der Steueraufschlüsselung fehlt die Umsatzsteuerkategorie." },
  { code: "EN16931_BR48", regel: "BR-48", feld: "BT-119", ubl: [`${U_STEUER}[TaxCategory/ID!=O]`, "TaxCategory/Percent"], cii: [`${C_STEUER}[CategoryCode!=O]`, "RateApplicablePercent"], de: "In der Steueraufschlüsselung fehlt der Steuersatz." },
  { code: "XR_BR_DE14", regel: "BR-DE-14", feld: "BT-119", xr: true, ubl: [`${U_STEUER}[TaxCategory/ID=O]`, "TaxCategory/Percent"], cii: [`${C_STEUER}[CategoryCode=O]`, "RateApplicablePercent"], de: "XRechnung verlangt den Steuersatz auch bei nicht steuerbaren Umsätzen (0)." },

  // Positionen
  { code: "EN16931_BR21", regel: "BR-21", feld: "BT-126", ubl: [UP, "ID"], cii: [CP, "AssociatedDocumentLineDocument/LineID"], de: "Einer Position fehlt die Positionsnummer." },
  { code: "EN16931_BR22", regel: "BR-22", feld: "BT-129", ubl: [UP, "InvoicedQuantity | CreditedQuantity"], cii: [CP, "SpecifiedLineTradeDelivery/BilledQuantity"], de: "Einer Position fehlt die Menge." },
  { code: "EN16931_BR23", regel: "BR-23", feld: "BT-130", leerGilt: "beide", ubl: [`${up("InvoicedQuantity")} | ${up("CreditedQuantity")}`, "@unitCode"], cii: [`${CP}/SpecifiedLineTradeDelivery/BilledQuantity`, "@unitCode"], de: "Bei der Menge einer Position fehlt die Einheit." },
  { code: "EN16931_BR24", regel: "BR-24", feld: "BT-131", ubl: [UP, "LineExtensionAmount"], cii: [CP, "SpecifiedLineTradeSettlement/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount"], de: "Einer Position fehlt der Nettobetrag." },
  { code: "EN16931_BR25", regel: "BR-25", feld: "BT-153", ubl: [UP, "Item/Name"], cii: [CP, "SpecifiedTradeProduct/Name"], de: "Einer Position fehlt die Bezeichnung." },
  { code: "EN16931_BR26", regel: "BR-26", feld: "BT-146", ubl: [UP, "Price/PriceAmount"], cii: [CP, "SpecifiedLineTradeAgreement/NetPriceProductTradePrice/ChargeAmount"], de: "Einer Position fehlt der Nettopreis." },
  { code: "EN16931_BR_CO04", regel: "BR-CO-04", feld: "BT-151", ubl: [UP, "Item/ClassifiedTaxCategory[TaxScheme/ID=VAT]/ID"], cii: [CP, "SpecifiedLineTradeSettlement/ApplicableTradeTax[TypeCode=VAT]/CategoryCode"], de: "Einer Position fehlt die Umsatzsteuerkategorie." },
  { code: "EN16931_BR_CO20", regel: "BR-CO-20", feld: "BG-26", ubl: [up("InvoicePeriod"), "StartDate | EndDate"], cii: [`${CP}/SpecifiedLineTradeSettlement/BillingSpecifiedPeriod`, "StartDateTime | EndDateTime"], de: "Der Zeitraum einer Position hat weder Beginn noch Ende." },
  { code: "EN16931_BR54_NAME", regel: "BR-54", feld: "BT-160", leerGilt: "beide", ubl: [up("Item/AdditionalItemProperty"), "Name"], cii: [`${CP}/SpecifiedTradeProduct/ApplicableProductCharacteristic`, "Description"], de: "Einer Artikeleigenschaft fehlt der Name." },
  { code: "EN16931_BR54_WERT", regel: "BR-54", feld: "BT-161", leerGilt: "beide", ubl: [up("Item/AdditionalItemProperty"), "Value"], cii: [`${CP}/SpecifiedTradeProduct/ApplicableProductCharacteristic`, "Value"], de: "Einer Artikeleigenschaft fehlt der Wert." },
  { code: "EN16931_BT159", regel: "CII-SR-090", feld: "BT-159", cii: ["//OriginTradeCountry", "ID"], de: "Beim Ursprungsland eines Artikels fehlt der Ländercode." },
  { code: "EN16931_BT159", regel: "BT-159", feld: "BT-159", stufe: "warnung", ubl: [up("Item/OriginCountry"), "IdentificationCode"], de: "Beim Ursprungsland eines Artikels fehlt der Ländercode." },
  { code: "EN16931_BR62_SCHEMA", regel: "BR-62", feld: "BT-34", cii: [`${C_VERKAEUFER}/URIUniversalCommunication[!URIID]`, "URIID/@schemeID"], de: "Die elektronische Adresse des Verkäufers ist angelegt, aber leer." },
  { code: "EN16931_BR63_SCHEMA", regel: "BR-63", feld: "BT-49", cii: [`${C_KAEUFER}/URIUniversalCommunication[!URIID]`, "URIID/@schemeID"], de: "Die elektronische Adresse des Käufers ist angelegt, aber leer." },
  { code: "EN16931_BR64", regel: "BR-64", feld: "BT-157", leerGilt: "ubl", ubl: [up("Item/StandardItemIdentification/ID"), "@schemeID"], cii: [`${CP}/SpecifiedTradeProduct/GlobalID`, "@schemeID"], de: "Bei der Artikelkennung (z. B. GTIN) fehlt das Kennungsschema." },
  { code: "EN16931_BR65", regel: "BR-65", feld: "BT-158", leerGilt: "ubl", ubl: [up("Item/CommodityClassification/ItemClassificationCode"), "@listID"], cii: [`${CP}/SpecifiedTradeProduct/DesignatedProductClassification/ClassCode`, "@listID"], de: "Bei der Warenklassifikation fehlt die Codeliste." },
  { code: "EN16931_CII_SR463", regel: "CII-SR-463", feld: "BG-20/BG-21", cii: ["//SpecifiedTradeAllowanceCharge", "ChargeIndicator/Indicator"], de: "Es fehlt die Angabe, ob ein Betrag Nachlass oder Zuschlag ist." },
  { code: "EN16931_BR31", regel: "BR-31", feld: "BT-92", ubl: [U_NACHLASS, "Amount"], cii: [`${ABRECHNUNG}/${C_NACHLASS}`, "ActualAmount"], de: "Beim Nachlass auf die Rechnung fehlt der Betrag." },
  { code: "EN16931_BR32", regel: "BR-32", feld: "BT-95", ubl: [U_NACHLASS, U_KATEGORIE], cii: [`${ABRECHNUNG}/${C_NACHLASS}`, C_KATEGORIE], de: "Beim Nachlass auf die Rechnung fehlt die Umsatzsteuerkategorie." },
  { code: "EN16931_BR33", regel: "BR-33/BR-CO-21", feld: "BT-97/BT-98", ubl: [U_NACHLASS, U_GRUND], cii: [`${ABRECHNUNG}/${C_NACHLASS}`, C_GRUND], de: "Beim Nachlass auf die Rechnung fehlt der Grund (Text oder Code)." },
  { code: "EN16931_BR36", regel: "BR-36", feld: "BT-99", ubl: [U_ZUSCHLAG, "Amount"], cii: [`${ABRECHNUNG}/${C_ZUSCHLAG}`, "ActualAmount"], de: "Beim Zuschlag auf die Rechnung fehlt der Betrag." },
  { code: "EN16931_BR37", regel: "BR-37", feld: "BT-102", ubl: [U_ZUSCHLAG, U_KATEGORIE], cii: [`${ABRECHNUNG}/${C_ZUSCHLAG}`, C_KATEGORIE], de: "Beim Zuschlag auf die Rechnung fehlt die Umsatzsteuerkategorie." },
  { code: "EN16931_BR38", regel: "BR-38/BR-CO-22", feld: "BT-104/BT-105", ubl: [U_ZUSCHLAG, U_GRUND], cii: [`${ABRECHNUNG}/${C_ZUSCHLAG}`, C_GRUND], de: "Beim Zuschlag auf die Rechnung fehlt der Grund (Text oder Code)." },
  { code: "EN16931_BR41", regel: "BR-41", feld: "BT-136", ubl: [up(U_NACHLASS), "Amount"], cii: [`${CP_ABRECHNUNG}/${C_NACHLASS}`, "ActualAmount"], de: "Beim Nachlass auf eine Position fehlt der Betrag." },
  { code: "EN16931_BR42", regel: "BR-42/BR-CO-23", feld: "BT-139/BT-140", ubl: [up(U_NACHLASS), U_GRUND], cii: [`${CP_ABRECHNUNG}/${C_NACHLASS}`, C_GRUND], de: "Beim Nachlass auf eine Position fehlt der Grund (Text oder Code)." },
  { code: "EN16931_BR43", regel: "BR-43", feld: "BT-141", ubl: [up(U_ZUSCHLAG), "Amount"], cii: [`${CP_ABRECHNUNG}/${C_ZUSCHLAG}`, "ActualAmount"], de: "Beim Zuschlag auf eine Position fehlt der Betrag." },
  { code: "EN16931_BR44", regel: "BR-44/BR-CO-24", feld: "BT-144/BT-145", ubl: [up(U_ZUSCHLAG), U_GRUND], cii: [`${CP_ABRECHNUNG}/${C_ZUSCHLAG}`, C_GRUND], de: "Beim Zuschlag auf eine Position fehlt der Grund (Text oder Code)." },

  // Deutsche Zusatzregeln der XRechnung
  { code: "XR_BR_DE15", regel: "BR-DE-15", feld: "BT-10", xr: true, ubl: ["", "BuyerReference"], cii: [VERTRAG, "BuyerReference"], de: "Die Käuferreferenz fehlt, bei Behörden ist das meist die Leitweg-ID." },
  { code: "XR_BR_DE03", regel: "BR-DE-3", feld: "BT-37", xr: true, ubl: [`${U_VERKAEUFER}/PostalAddress`, "CityName"], cii: [`${C_VERKAEUFER}/PostalTradeAddress`, "CityName"], de: "In der Anschrift des Verkäufers fehlt der Ort." },
  { code: "XR_BR_DE04", regel: "BR-DE-4", feld: "BT-38", xr: true, ubl: [`${U_VERKAEUFER}/PostalAddress`, "PostalZone"], cii: [`${C_VERKAEUFER}/PostalTradeAddress`, "PostcodeCode"], de: "In der Anschrift des Verkäufers fehlt die Postleitzahl." },
  { code: "XR_BR_DE08", regel: "BR-DE-8", feld: "BT-52", xr: true, ubl: [`${U_KAEUFER}/PostalAddress`, "CityName"], cii: [`${C_KAEUFER}/PostalTradeAddress`, "CityName"], de: "In der Anschrift des Käufers fehlt der Ort." },
  { code: "XR_BR_DE09", regel: "BR-DE-9", feld: "BT-53", xr: true, ubl: [`${U_KAEUFER}/PostalAddress`, "PostalZone"], cii: [`${C_KAEUFER}/PostalTradeAddress`, "PostcodeCode"], de: "In der Anschrift des Käufers fehlt die Postleitzahl." },
  { code: "XR_BR_DE10", regel: "BR-DE-10", feld: "BT-77", xr: true, ubl: [U_LIEFERORT, "CityName"], cii: [C_LIEFERORT, "CityName"], de: "In der Lieferanschrift fehlt der Ort." },
  { code: "XR_BR_DE11", regel: "BR-DE-11", feld: "BT-78", xr: true, ubl: [U_LIEFERORT, "PostalZone"], cii: [C_LIEFERORT, "PostcodeCode"], de: "In der Lieferanschrift fehlt die Postleitzahl." },
  { code: "XR_BR_DE24", regel: "BR-DE-24-a", feld: "BG-18", xr: true, ubl: ["PaymentMeans[PaymentMeansCode=48,54,55]", "CardAccount"], cii: [`${C_ZAHLUNG}[TypeCode=48,54,55]`, "ApplicableTradeSettlementFinancialCard"], de: "Als Zahlungsart ist eine Karte angegeben, die Kartendaten fehlen." },
  { code: "XR_BR_DE25", regel: "BR-DE-25-a", feld: "BG-19", xr: true, ubl: ["PaymentMeans[PaymentMeansCode=59]", "PaymentMandate"], cii: [`${ABRECHNUNG}[SpecifiedTradeSettlementPaymentMeans/TypeCode=59]`, "SpecifiedTradePaymentTerms/DirectDebitMandateID | CreditorReferenceID | SpecifiedTradeSettlementPaymentMeans/PayerPartyDebtorFinancialAccount/IBANID"], de: "Als Zahlungsart ist die Lastschrift angegeben, die Angaben dazu fehlen." },
  { code: "XR_BR_DE30", regel: "BR-DE-30", feld: "BT-90", xr: true, ubl: [".[PaymentMeans/PaymentMandate]", "AccountingSupplierParty/Party/PartyIdentification/ID[@schemeID=SEPA] | PayeeParty/PartyIdentification/ID[@schemeID=SEPA]"], cii: [`${ABRECHNUNG}[SpecifiedTradePaymentTerms/DirectDebitMandateID | SpecifiedTradeSettlementPaymentMeans/PayerPartyDebtorFinancialAccount/IBANID]`, "CreditorReferenceID"], de: "Für die Lastschrift fehlt die Gläubiger-Identifikationsnummer." },
  { code: "XR_BR_DE31", regel: "BR-DE-31", feld: "BT-91", xr: true, ubl: ["PaymentMeans/PaymentMandate", "PayerFinancialAccount/ID"], cii: [`${ABRECHNUNG}[SpecifiedTradePaymentTerms/DirectDebitMandateID | CreditorReferenceID]`, "SpecifiedTradeSettlementPaymentMeans/PayerPartyDebtorFinancialAccount/IBANID"], de: "Für die Lastschrift fehlt das belastete Konto (IBAN)." },
  { code: "XR_R061", regel: "PEPPOL-EN16931-R061", feld: "BT-89", xr: true, ubl: ["PaymentMeans[PaymentMeansCode=49,59]", "PaymentMandate/ID"], cii: [`${ABRECHNUNG}[SpecifiedTradeSettlementPaymentMeans/TypeCode=49,59]`, "SpecifiedTradePaymentTerms/DirectDebitMandateID"], de: "Für die Lastschrift fehlt die Mandatsreferenz." },
  { code: "XR_BR_DE23B", regel: "BR-DE-23-b", feld: "BG-18/BG-19", xr: true, verboten: true, ubl: ["PaymentMeans[PaymentMeansCode=30,58]", "CardAccount | PaymentMandate"], cii: [`${C_ZAHLUNG}[TypeCode=30,58]`, "ApplicableTradeSettlementFinancialCard | PayerPartyDebtorFinancialAccount/IBANID"], de: "Zu einer Überweisung gehören keine Karten- oder Lastschriftangaben." },
  { code: "XR_BR_DE23B", regel: "BR-DE-23-b", feld: "BG-18/BG-19", xr: true, verboten: true, cii: [`${ABRECHNUNG}[SpecifiedTradeSettlementPaymentMeans/TypeCode=30,58]`, "SpecifiedTradePaymentTerms/DirectDebitMandateID | CreditorReferenceID"], de: "Zu einer Überweisung gehören keine Karten- oder Lastschriftangaben." },
  { code: "XR_BR_DE24B", regel: "BR-DE-24-b", feld: "BG-17/BG-19", xr: true, verboten: true, ubl: ["PaymentMeans[PaymentMeansCode=48,54,55]", "PayeeFinancialAccount | PaymentMandate"], cii: [`${C_ZAHLUNG}[TypeCode=48,54,55]`, "PayeePartyCreditorFinancialAccount | PayerPartyDebtorFinancialAccount/IBANID"], de: "Zu einer Kartenzahlung gehören keine Überweisungs- oder Lastschriftangaben." },
  { code: "XR_BR_DE24B", regel: "BR-DE-24-b", feld: "BG-17/BG-19", xr: true, verboten: true, cii: [`${ABRECHNUNG}[SpecifiedTradeSettlementPaymentMeans/TypeCode=48,54,55]`, "SpecifiedTradePaymentTerms/DirectDebitMandateID | CreditorReferenceID"], de: "Zu einer Kartenzahlung gehören keine Überweisungs- oder Lastschriftangaben." },
  { code: "XR_BR_DE25B", regel: "BR-DE-25-b", feld: "BG-17/BG-18", xr: true, verboten: true, ubl: ["PaymentMeans[PaymentMeansCode=59]", "PayeeFinancialAccount | CardAccount"], cii: [`${C_ZAHLUNG}[TypeCode=59]`, "PayeePartyCreditorFinancialAccount | PayeeSpecifiedCreditorFinancialInstitution | PayerSpecifiedDebtorFinancialInstitution | ApplicableTradeSettlementFinancialCard"], de: "Zu einer Lastschrift gehören keine Überweisungs- oder Kartenangaben." },
  { code: "XR_R043", regel: "PEPPOL-EN16931-R043", feld: "BG-20/BG-21", xr: true, ubl: [`AllowanceCharge | ${up("AllowanceCharge")}`, ".[ChargeIndicator=true,false]"], de: "Ob ein Betrag Nachlass oder Zuschlag ist, muss als false oder true dastehen." },
  { code: "XR_R043", regel: "PEPPOL-EN16931-R043-1", feld: "BG-20/BG-21", xr: true, cii: ["//SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator]", ".[ChargeIndicator/Indicator=true,false]"], de: "Ob ein Betrag Nachlass oder Zuschlag ist, muss als false oder true dastehen." },
  { code: "XR_R044", regel: "PEPPOL-EN16931-R044", feld: "BT-147", xr: true, ubl: ["//Price/AllowanceCharge", ".[ChargeIndicator=false]"], cii: ["//GrossPriceProductTradePrice/AppliedTradeAllowanceCharge", ".[ChargeIndicator/Indicator=false]"], de: "Am Preis einer Position ist nur ein Rabatt erlaubt (Kennzeichen false)." },
  { code: "XR_R041", regel: "PEPPOL-EN16931-R041", feld: "BT-93/BT-100", xr: true, ubl: [`AllowanceCharge[MultiplierFactorNumeric] | ${up("AllowanceCharge[MultiplierFactorNumeric]")}`, "BaseAmount"], cii: ["//SpecifiedTradeAllowanceCharge[CalculationPercent]", "BasisAmount"], de: "Bei einem Nachlass oder Zuschlag in Prozent fehlt der Grundbetrag." },
  { code: "XR_R042", regel: "PEPPOL-EN16931-R042", feld: "BT-94/BT-101", xr: true, ubl: [`AllowanceCharge[BaseAmount] | ${up("AllowanceCharge[BaseAmount]")}`, "MultiplierFactorNumeric"], cii: ["//SpecifiedTradeAllowanceCharge[BasisAmount]", "CalculationPercent"], de: "Bei einem Nachlass oder Zuschlag mit Grundbetrag fehlt der Prozentsatz." },

  { code: "XR_KONTAKT_DOPPELT", regel: "CII-SR-465", feld: "BT-41", xr: true, verboten: true, cii: [`${C_VERKAEUFER}/DefinedTradeContact[PersonName]`, "DepartmentName"], de: "Beim Ansprechpartner stehen Person und Abteilung. XRechnung erlaubt nur eine der beiden Angaben." },
  { code: "XR_KONTAKT_DOPPELT", regel: "CII-SR-466", feld: "BT-56", xr: true, verboten: true, cii: [`${C_KAEUFER}/DefinedTradeContact[PersonName]`, "DepartmentName"], de: "Beim Ansprechpartner stehen Person und Abteilung. XRechnung erlaubt nur eine der beiden Angaben." },
  { code: "XR_UNTERPOSITION", regel: "UBL-CR-646", feld: "BG-25", xr: true, ext: false, verboten: true, ubl: ["InvoiceLine", "SubInvoiceLine"], de: "Unterpositionen sind nur in der XRechnung-Erweiterung (Extension) erlaubt." },

  // Forderungen Dritter in der XRechnung-Erweiterung
  { code: "XR_DEX10", regel: "BR-DEX-10", feld: "BT-DEX-001", ext: true, ubl: ["PrepaidPayment", "ID"], de: "Bei einer Forderung Dritter fehlt die Art." },
  { code: "XR_DEX11", regel: "BR-DEX-11", feld: "BT-DEX-002", ext: true, ubl: ["PrepaidPayment", "PaidAmount"], de: "Bei einer Forderung Dritter fehlt der Betrag." },
  { code: "XR_DEX12", regel: "BR-DEX-12", feld: "BT-DEX-003", ext: true, ubl: ["PrepaidPayment", "InstructionID"], de: "Bei einer Forderung Dritter fehlt die Beschreibung." },
  { code: "XR_DEX03", regel: "BR-DEX-03", feld: "BG-DEX-06", ext: true, ubl: ["//SubInvoiceLine", "Item/ClassifiedTaxCategory"], de: "Einer Unterposition fehlt die Umsatzsteuerkategorie." },
];

export interface Codepruefung {
  code: string; regel: string; feld: string; liste: string; ubl?: string; cii?: string; de: string;
  /** In welchen Fassungen die amtliche Prüfung den Verstoß nur anmerkt (customLevel in scenarios.xml). */
  mild?: (xr: boolean, ext: boolean) => boolean;
}
const BETEILIGTE = ["SellerTradeParty", "BuyerTradeParty", "PayeeTradeParty", "SellerTaxRepresentativeTradeParty"] as const;
export const WERTE: readonly Codepruefung[] = [
  { code: "EN16931_BR_CL04", regel: "BR-CL-04", feld: "BT-5", liste: "waehrung", ubl: "DocumentCurrencyCode", cii: `${ABRECHNUNG}/InvoiceCurrencyCode`, de: "kein Währungscode nach ISO 4217" },
  { code: "EN16931_BR_CL04", regel: "BR-CL-05", feld: "BT-6", liste: "waehrung", ubl: "TaxCurrencyCode", cii: `${ABRECHNUNG}/TaxCurrencyCode`, de: "kein Währungscode nach ISO 4217" },
  { code: "EN16931_BR_CL03", regel: "BR-CL-03", feld: "@currencyID", liste: "waehrung", ubl: ["Amount", "TaxAmount", "TaxableAmount", "LineExtensionAmount", "PriceAmount", "BaseAmount", "TaxExclusiveAmount", "TaxInclusiveAmount", "AllowanceTotalAmount", "ChargeTotalAmount", "PrepaidAmount", "PayableRoundingAmount", "PayableAmount"].map((n) => `//${n}/@currencyID`).join(" | "), cii: "//TaxTotalAmount/@currencyID", de: "kein Währungscode nach ISO 4217" },
  { code: "EN16931_BR_CL14", regel: "BR-CL-14", feld: "BT-40/BT-55/BT-80", liste: "land", ubl: "//Country/IdentificationCode", cii: "//CountryID", de: "kein Ländercode nach ISO 3166-1" },
  { code: "EN16931_BR_CL14", regel: "BR-CL-15", feld: "BT-159", liste: "land", ubl: "//OriginCountry/IdentificationCode", cii: "//OriginTradeCountry/ID", de: "kein Ländercode nach ISO 3166-1" },
  { code: "EN16931_BR_CL16", regel: "BR-CL-16", feld: "BT-81", liste: "zahlart", ubl: "PaymentMeans/PaymentMeansCode", cii: `${C_ZAHLUNG}/TypeCode`, de: "kein Code für eine Zahlungsart (UNTDID 4461)" },
  { code: "EN16931_BR_CL17", regel: "BR-CL-17", feld: "BT-95/BT-102/BT-118", liste: "steuer", ubl: "//TaxCategory/ID", cii: "//CategoryTradeTax/CategoryCode", de: "keine Umsatzsteuerkategorie (UNTDID 5305)" },
  { code: "EN16931_BR_CL17", regel: "BR-CL-18", feld: "BT-151", liste: "steuer", ubl: "//ClassifiedTaxCategory/ID", cii: "//ApplicableTradeTax/CategoryCode", de: "keine Umsatzsteuerkategorie (UNTDID 5305)" },
  { code: "EN16931_BR_CL19", regel: "BR-CL-19", feld: "BT-98/BT-140", liste: "nachlass", ubl: `//AllowanceCharge[ChargeIndicator=${NEIN}]/AllowanceChargeReasonCode`, cii: `//SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${NEIN}]/ReasonCode`, de: "kein Code für einen Nachlassgrund (UNTDID 5189)" },
  { code: "EN16931_BR_CL20", regel: "BR-CL-20", feld: "BT-105/BT-145", liste: "zuschlag", ubl: `//AllowanceCharge[ChargeIndicator=${JA}]/AllowanceChargeReasonCode`, cii: `//SpecifiedTradeAllowanceCharge[ChargeIndicator/Indicator=${JA}]/ReasonCode`, de: "kein Code für einen Zuschlagsgrund (UNTDID 7161)" },
  { code: "EN16931_BR_CL22", regel: "BR-CL-22", feld: "BT-121", liste: "befreiung", ubl: "//TaxExemptionReasonCode", cii: "//ExemptionReasonCode", de: "kein Code für eine Steuerbefreiung (VATEX)" },
  { code: "EN16931_BR_CL23", regel: "BR-CL-23", feld: "BT-130/BT-150", liste: "einheit", ubl: "//InvoicedQuantity/@unitCode | //CreditedQuantity/@unitCode | //BaseQuantity/@unitCode", cii: "//BilledQuantity/@unitCode | //BasisQuantity/@unitCode", de: "keine Einheit nach UN/ECE Rec 20/21. Stück ist H87, Stunde HUR, pauschal LS", mild: (xr) => xr },
  { code: "EN16931_BR_CL24", regel: "BR-CL-24", feld: "BT-125", liste: "mime", ubl: "//EmbeddedDocumentBinaryObject/@mimeCode", cii: "//AttachmentBinaryObject/@mimeCode", de: "kein zulässiger Dateityp für eine Anlage" },
  { code: "EN16931_BR_CL25", regel: "BR-CL-25", feld: "BT-34/BT-49", liste: "adresse", ubl: "//EndpointID/@schemeID", cii: "//URIUniversalCommunication/URIID/@schemeID", de: "kein Schema für elektronische Adressen (EAS). Für E-Mail gilt EM" },
  { code: "EN16931_BR_CL10", regel: "BR-CL-10", feld: "BT-29/BT-46/BT-60", liste: "kennung", ubl: "//PartyIdentification/ID[@schemeID!=SEPA]/@schemeID", cii: BETEILIGTE.map((n) => `//${n}/GlobalID/@schemeID`).join(" | "), de: "kein Kennungsschema nach ISO 6523. Für eine GLN gilt 0088" },
  { code: "EN16931_BR_CL10", regel: "BR-CL-11", feld: "BT-30/BT-47/BT-61", liste: "kennung", ubl: "//PartyLegalEntity/CompanyID/@schemeID", cii: [...BETEILIGTE, "ShipToTradeParty", "SpecifiedLegalOrganization"].map((n) => `//${n}/ID/@schemeID`).join(" | "), de: "kein Kennungsschema nach ISO 6523. Für eine GLN gilt 0088" },
  { code: "EN16931_BR_CL10", regel: "BR-CL-26", feld: "BT-71", liste: "kennung", ubl: "//DeliveryLocation/ID/@schemeID", cii: "//ShipToTradeParty/GlobalID/@schemeID", de: "kein Kennungsschema nach ISO 6523. Für eine GLN gilt 0088" },
  { code: "EN16931_BR_CL10", regel: "BR-CL-21", feld: "BT-157", liste: "kennung", ubl: "//StandardItemIdentification/ID/@schemeID", cii: "//SpecifiedTradeProduct/GlobalID/@schemeID", de: "kein Kennungsschema nach ISO 6523. Für eine GTIN gilt 0160", mild: (xr, ext) => xr && !ext },
  { code: "EN16931_BR_CL13", regel: "BR-CL-13", feld: "BT-158", liste: "klassifikation", ubl: "//ItemClassificationCode/@listID", cii: "//ClassCode/@listID", de: "keine Liste für Warenklassifikationen (UNTDID 7143)" },
  { code: "EN16931_BR_CL06", regel: "BR-CL-06", feld: "BT-8", liste: "=3 35 432", ubl: "//InvoicePeriod/DescriptionCode", de: "kein Code für den Zeitpunkt der Steuerentstehung (3, 35 oder 432)" },
  { code: "EN16931_BR_CL06", regel: "BR-CL-06", feld: "BT-8", liste: "=5 29 72", cii: "//DueDateTypeCode", de: "kein Code für den Zeitpunkt der Steuerentstehung (5, 29 oder 72)" },
  { code: "EN16931_BR_CL07", regel: "BR-CL-07", feld: "BT-18/BT-128", liste: "objekt", ubl: `AdditionalDocumentReference[DocumentTypeCode=130]/ID/@schemeID | ${up("DocumentReference[DocumentTypeCode=130]/ID/@schemeID")}`, cii: "//ReferenceTypeCode", de: "kein Kennungsschema für ein Rechnungsobjekt (UNTDID 1153)" },
  { code: "EN16931_BR_CL08", regel: "BR-CL-08", feld: "BT-21", liste: "notiz", cii: "//SubjectCode", de: "kein Betreffcode für eine Bemerkung (UNTDID 4451)" },
  { code: "EN16931_BR_CL01", regel: "BR-CL-01", feld: "BT-3", liste: "typUbl", ubl: "InvoiceTypeCode", de: "kein Code für eine Rechnungsart (UNTDID 1001)" },
  { code: "EN16931_BR_CL01", regel: "BR-CL-01", feld: "BT-3", liste: "typUblGutschrift", ubl: "CreditNoteTypeCode", de: "kein Code für eine Gutschrift (UNTDID 1001)" },
  { code: "EN16931_BR_CL01", regel: "BR-CL-01", feld: "BT-3", liste: "typCii", cii: "ExchangedDocument/TypeCode", de: "kein Code für eine Rechnungsart (UNTDID 1001)" },
  { code: "EN16931_CII_DT018_ART", regel: "CII-DT-018", feld: "BG-24", liste: "=50 130 916", cii: "//AdditionalReferencedDocument/TypeCode", de: "keine zulässige Belegart. Es gelten 50 (Los), 130 (Rechnungsobjekt) und 916 (Anlage)" },
  { code: "EN16931_CII_DT037", regel: "CII-DT-037", feld: "BG-23/BG-30", liste: "=VAT", cii: "//ApplicableTradeTax/TypeCode | //CategoryTradeTax/TypeCode", de: "keine zulässige Steuerart. Eine E-Rechnung kennt nur VAT" },
];
/** Regel, Ort, Angabe; "xr" = nur in der XRechnung ein Fehler, sonst eine Warnung. */
type Einmal = readonly [regel: string, wo: string, was: string, nur?: "xr"];
/** Angaben, die das UBL-Schema mehrfach erlaubt, die Norm aber nur einmal. Was schon das Schema überall nur einmal zulässt, meldet aufbau.ts. */
const UBL_EINMAL: readonly Einmal[] = [
  ["UBL-SR-01", "", "ContractDocumentReference/ID"], ["UBL-SR-02", "", "ReceiptDocumentReference/ID"], ["UBL-SR-03", "", "DespatchDocumentReference/ID"], ["UBL-SR-04", "", "AdditionalDocumentReference[DocumentTypeCode=130]/ID"],
  ["UBL-SR-05", "", "PaymentTerms/Note"], ["UBL-SR-08", "", "InvoicePeriod"], ["UBL-SR-24", "", "Delivery"], ["UBL-SR-39", "", "ProjectReference/ID"], ["UBL-SR-56", "", "OriginatorDocumentReference/ID"],
  ["UBL-SR-09", U_VERKAEUFER, "PartyLegalEntity/RegistrationName"], ["UBL-SR-10", U_VERKAEUFER, "PartyName/Name"], ["UBL-SR-11", U_VERKAEUFER, "PartyLegalEntity/CompanyID"], ["UBL-SR-12", U_VERKAEUFER, U_USTID], ["UBL-SR-13", U_VERKAEUFER, "PartyTaxScheme[TaxScheme/ID!=VAT]/CompanyID"], ["UBL-SR-14", U_VERKAEUFER, "PartyLegalEntity/CompanyLegalForm"],
  ["UBL-SR-15", U_KAEUFER, "PartyLegalEntity/RegistrationName"], ["UBL-SR-16", U_KAEUFER, "PartyIdentification/ID"], ["UBL-SR-17", U_KAEUFER, "PartyLegalEntity/CompanyID"], ["UBL-SR-18", U_KAEUFER, U_USTID], ["UBL-SR-40", U_KAEUFER, "PartyName/Name"],
  ["UBL-SR-19", "PayeeParty", "PartyName/Name"], ["UBL-SR-20", "PayeeParty", "PartyIdentification/ID[@schemeID!=SEPA]"], ["UBL-SR-21", "PayeeParty", "PartyLegalEntity/CompanyID"], ["UBL-SR-22", U_VERTRETER, "PartyName/Name"], ["UBL-SR-23", U_VERTRETER, "PartyTaxScheme/CompanyID"], ["UBL-SR-25", "Delivery", "DeliveryParty/PartyName/Name"],
  ["UBL-SR-26", "PaymentMeans", "PaymentID"], ["UBL-SR-29", "", "//PartyIdentification/ID[@schemeID=SEPA]"], ["UBL-SR-45", "", "PaymentMeans/PaymentDueDate"], ["UBL-SR-54", "", "PaymentMeans/CardAccount"], ["UBL-SR-55", "", "PaymentMeans/PaymentMandate"],
  ["UBL-SR-30", `//AllowanceCharge[ChargeIndicator=${NEIN}]`, "AllowanceChargeReason"], ["UBL-SR-31", `//AllowanceCharge[ChargeIndicator=${JA}]`, "AllowanceChargeReason"], ["UBL-SR-32", U_STEUER, "TaxCategory/TaxExemptionReason"], ["UBL-SR-33", "AdditionalDocumentReference", "DocumentDescription"], ["UBL-SR-51", "//PostalAddress | //Address", "AddressLine"],
  ["UBL-SR-34", UP, "Note"], ["UBL-SR-35", UP, "OrderLineReference/LineID"], ["UBL-SR-36", UP, "InvoicePeriod"], ["UBL-SR-37", UP, "Price/AllowanceCharge/Amount"], ["UBL-SR-48", UP, "Item/ClassifiedTaxCategory"], ["UBL-SR-50", UP, "Item/Description"], ["UBL-SR-52", UP, "DocumentReference"], ["BR-DEX-03", "//SubInvoiceLine", "Item/ClassifiedTaxCategory"],
];

/** Kopfbeträge in CII, je Nummer der amtlichen Regel. */
const SUMMENFELDER = {
  477: "LineTotalAmount", 478: "ChargeTotalAmount", 479: "AllowanceTotalAmount", 480: "TaxBasisTotalAmount", 481: "RoundingAmount", 482: "GrandTotalAmount", 483: "InformationAmount",
  484: "TotalPrepaidAmount", 485: "TotalDiscountAmount", 486: "TotalAllowanceChargeAmount", 487: "DuePayableAmount", 488: "RetailValueExcludingTaxInformationAmount", 489: "TotalDepositFeeInformationAmount",
  490: "ProductValueExcludingTobaccoTaxInformationAmount", 491: "TotalRetailValueInformationAmount", 492: "GrossLineTotalAmount", 493: "NetLineTotalAmount", 494: "NetIncludingTaxesLineTotalAmount",
} as const;
/** Beträge nur zur Information: keine Angabe nach EN 16931, deshalb ohne Vorgabe zu Nachkommastellen. */
export const INFOBETRAEGE: ReadonlySet<string> = new Set([483, 485, 486, 488, 489, 490, 491, 492, 493, 494].map((nr) => SUMMENFELDER[nr as keyof typeof SUMMENFELDER]));
const SUMMEN = `${ABRECHNUNG}/SpecifiedTradeSettlementHeaderMonetarySummation`, C_PREIS = `${CP}/SpecifiedLineTradeAgreement`;
/** Dasselbe für CII. Angaben ohne eigene Regel (BT-…) lehnt die amtliche Prüfung mit einem Verarbeitungsfehler ab. */
const CII_EINMAL: readonly Einmal[] = [
  ["CII-SR-009/010", "", "ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID"], ["CII-SR-469", "", "//ApplicableHeaderTradeSettlement/PaymentReference"], ["CII-SR-461", "", `${ABRECHNUNG}/ApplicableTradeTax/TaxPointDate`],
  ["CII-SR-452", ABRECHNUNG, "SpecifiedTradePaymentTerms", "xr"], ["CII-SR-453", ABRECHNUNG, "SpecifiedTradePaymentTerms/Description", "xr"],
  ["BT-116", C_STEUER, "BasisAmount"], ["BT-117", C_STEUER, "CalculatedAmount"], ["BR-56", C_VERTRETER, C_USTID],
  ["CII-SR-455", C_VERKAEUFER, "DefinedTradeContact"], ["CII-SR-456", C_KAEUFER, "DefinedTradeContact"], ["CII-SR-459", C_VERKAEUFER, "URIUniversalCommunication"], ["CII-SR-460", C_KAEUFER, "URIUniversalCommunication"],
  ...Object.entries(SUMMENFELDER).map(([nr, name]) => [`CII-SR-${nr}`, SUMMEN, name] as const),
  ["CII-SR-471", "//SpecifiedTradeAllowanceCharge", "RateApplicablePercent"], ["CII-SR-472", "//SpecifiedTradeAllowanceCharge", "CategoryTradeTax"], ["CII-SR-473", "//SpecifiedTradeAllowanceCharge", "ActualAmount"], ["CII-SR-440", "//GrossPriceProductTradePrice/AppliedTradeAllowanceCharge", "ActualAmount"],
  ["CII-SR-439/441", C_PREIS, "NetPriceProductTradePrice/ChargeAmount"], ["BT-148", C_PREIS, "GrossPriceProductTradePrice/ChargeAmount", "xr"], ["BT-147", C_PREIS, "GrossPriceProductTradePrice/AppliedTradeAllowanceCharge", "xr"], ["BT-153", CP, "SpecifiedTradeProduct/Name"],
  ["CII-SR-069", "//ApplicableProductCharacteristic", "Description"], ["CII-SR-072", "//ApplicableProductCharacteristic", "Value"], ["CII-SR-454", CP_ABRECHNUNG, "ApplicableTradeTax", "xr"], ["BT-131", CP_ABRECHNUNG, "SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount"],
];
export const EINMAL = { UBL: UBL_EINMAL, CII: CII_EINMAL } as const;
