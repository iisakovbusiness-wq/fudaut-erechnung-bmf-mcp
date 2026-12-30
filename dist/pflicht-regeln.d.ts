/**
 * Regeltabelle für pflichtangaben.ts: was eine Rechnung nach EN 16931 und XRechnung 3.0 enthalten muss, nicht enthalten darf
 * und welche Werte zulässig sind, je mit den Orten in UBL und CII (Pfadsprache: pfad.ts).
 * Kennungen und Bedingungen folgen den amtlichen Regeln der KoSIT-Prüfkonfiguration 3.0.2 vom 31.08.2026.
 */
type Paar = readonly [wo: string, was: string];
export interface Regel {
    code: string;
    regel: string;
    feld: string;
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
    ubl?: Paar;
    cii?: Paar;
    /** Eigene Fassung der Regel im Profil ZUGFeRD EXTENDED (BR-FXEXT-BR-26, BR-FXEXT-BR-54); ohne `cii` gilt die Regel nur dort. */
    extended?: Paar;
    /** Nummer derselben Regel im Profil EXTENDED, wenn sie dort anders heißt. */
    nummerExtended?: string;
    /** Sonst nur eine Warnung, im Profil EXTENDED ein Fehler. */
    fehlerExtended?: true;
    de: string;
}
export declare const HANDEL = "SupplyChainTradeTransaction";
export declare const VERTRAG = "SupplyChainTradeTransaction/ApplicableHeaderTradeAgreement";
export declare const LIEFERUNG = "SupplyChainTradeTransaction/ApplicableHeaderTradeDelivery";
export declare const ABRECHNUNG = "SupplyChainTradeTransaction/ApplicableHeaderTradeSettlement";
export declare const UP = "InvoiceLine | CreditNoteLine";
export declare const CP = "SupplyChainTradeTransaction/IncludedSupplyChainTradeLineItem";
export declare const up: (rest: string) => string;
export declare const U_VERKAEUFER = "AccountingSupplierParty/Party", C_VERKAEUFER = "SupplyChainTradeTransaction/ApplicableHeaderTradeAgreement/SellerTradeParty";
export declare const U_KAEUFER = "AccountingCustomerParty/Party", C_KAEUFER = "SupplyChainTradeTransaction/ApplicableHeaderTradeAgreement/BuyerTradeParty";
export declare const U_VERTRETER = "TaxRepresentativeParty", C_VERTRETER = "SupplyChainTradeTransaction/ApplicableHeaderTradeAgreement/SellerTaxRepresentativeTradeParty";
export declare const U_LIEFERORT = "Delivery/DeliveryLocation/Address", C_LIEFERORT = "SupplyChainTradeTransaction/ApplicableHeaderTradeDelivery/ShipToTradeParty/PostalTradeAddress";
export declare const U_STEUER = "TaxTotal/TaxSubtotal", C_STEUER = "SupplyChainTradeTransaction/ApplicableHeaderTradeSettlement/ApplicableTradeTax";
export declare const C_ZAHLUNG = "SupplyChainTradeTransaction/ApplicableHeaderTradeSettlement/SpecifiedTradeSettlementPaymentMeans";
export declare const U_USTID = "PartyTaxScheme[TaxScheme/ID=VAT]/CompanyID", C_USTID = "SpecifiedTaxRegistration/ID[@schemeID=VA]";
export declare const NEIN = "false,0", JA = "true,1";
export declare const CP_ABRECHNUNG = "SupplyChainTradeTransaction/IncludedSupplyChainTradeLineItem/SpecifiedLineTradeSettlement";
export declare const PFLICHT: readonly Regel[];
export interface Codepruefung {
    code: string;
    regel: string;
    feld: string;
    liste: string;
    ubl?: string;
    cii?: string;
    de: string;
    /** In welchen Fassungen die amtliche Prüfung den Verstoß nur anmerkt (customLevel in scenarios.xml). */
    mild?: (xr: boolean, ext: boolean, streng: boolean) => boolean;
    /** Andere Orte im Profil ZUGFeRD EXTENDED; "" = dort nicht geprüft. */
    extended?: string;
    /** Codes, die im Profil ZUGFeRD EXTENDED dazukommen. */
    dazuExtended?: string;
}
export declare const WERTE: readonly Codepruefung[];
/** Regel, Ort, Angabe; "xr" = nur in der XRechnung ein Fehler, sonst eine Warnung. */
type Einmal = readonly [regel: string, wo: string, was: string, nur?: "xr"];
/** Beträge nur zur Information: keine Angabe nach EN 16931, deshalb ohne Vorgabe zu Nachkommastellen. */
export declare const INFOBETRAEGE: ReadonlySet<string>;
/** Diese Regeln gelten auch im Profil EXTENDED, die übrigen Einmal-Angaben dürfen sich dort wiederholen. */
export declare const EINMAL_AUCH_EXTENDED: RegExp;
export declare const EINMAL: {
    readonly UBL: readonly Einmal[];
    readonly CII: readonly Einmal[];
};
export {};
