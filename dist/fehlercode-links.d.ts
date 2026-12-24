/** Befunde, deren Meldung keine Regelnummer nennt. */
export declare const ZUORDNUNG: Readonly<Record<string, string>>;
export declare function regelVon(befund: {
    code: string;
    meldung: string;
    stufe?: string;
}): string | undefined;
