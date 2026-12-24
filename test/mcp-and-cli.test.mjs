/**
 * Ende-zu-Ende-Tests für den MCP-Server über stdio (@modelcontextprotocol/client), das CLI-Werkzeug
 * (Exit-Codes 0/1/2 + --json), die Ordnergrenze (inklusive Symlink-/Junction-Ausbruch) und die Repo-Hygiene.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")).version;
const CLI_ENTRY = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const FIXTURES = fileURLToPath(new URL("../fixtures/", import.meta.url));

let sandboxDir;
let outsideDir;
let mcpClient;
let stderrLog = "";

before(async () => {
  sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), "erechnung-mcp-sandbox-"));
  outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "erechnung-mcp-outside-"));

  for (const name of fs.readdirSync(FIXTURES)) {
    fs.copyFileSync(path.join(FIXTURES, name), path.join(sandboxDir, name));
  }
  fs.copyFileSync(
    path.join(FIXTURES, "bmf-schlussrechnung-valide-ubl.xml"),
    path.join(outsideDir, "geheim-draussen.xml"),
  );
  // Verknüpfung aus dem erlaubten Ordner hinaus anlegen (Junction unter Windows)
  fs.symlinkSync(outsideDir, path.join(sandboxDir, "ausbruch-link"), "junction");

  // Starte exakt dist/cli.js ohne Argumente (wie npx in Claude Desktop / Cursor / Windsurf)
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI_ENTRY],
    env: { ...process.env, ERECHNUNG_ORDNER: sandboxDir },
    stderr: "pipe",
  });
  transport.stderr?.on("data", (chunk) => {
    stderrLog += chunk.toString("utf8");
  });

  mcpClient = new Client({ name: "e2e-test-client", version: "1.0.0" });
  await mcpClient.connect(transport);
});

after(async () => {
  await mcpClient?.close();
  fs.rmSync(path.join(sandboxDir, "ausbruch-link"), { force: true });
  fs.rmSync(sandboxDir, { recursive: true, force: true });
  fs.rmSync(outsideDir, { recursive: true, force: true });
});

test("MCP stdio: Server meldet sich korrekt und registriert alle 4 Werkzeuge mit Schema und readOnlyHint", async () => {
  assert.deepEqual(mcpClient.getServerVersion(), {
    name: "fudaut-erechnung-bmf-mcp",
    version: VERSION,
  });

  const { tools } = await mcpClient.listTools();
  assert.deepEqual(
    tools.map((t) => t.name),
    [
      "check_bmf_2026_erechnung",
      "check_zugferd_pdfa3_xmp",
      "check_shopware_storno_math",
      "parse_gaeb_xml",
    ],
  );

  for (const t of tools) {
    assert.ok(t.description && t.description.length > 80, `${t.name}: Beschreibung zu kurz`);
    assert.equal(t.inputSchema.type, "object");
    assert.ok(t.outputSchema, `${t.name}: outputSchema fehlt`);
    assert.equal(t.annotations?.readOnlyHint, true, `${t.name}: readOnlyHint muss true sein`);
  }
});

test("MCP stdio: alle 4 Werkzeuge liefern strukturierte Ergebnisse für valide und defekte Dateien", async () => {
  const bmfOk = await mcpClient.callTool({
    name: "check_bmf_2026_erechnung",
    arguments: { pfad: "bmf-schlussrechnung-valide-ubl.xml" },
  });
  assert.equal(bmfOk.isError ?? false, false);
  assert.equal(bmfOk.structuredContent.ok, true);

  const bmfBad = await mcpClient.callTool({
    name: "check_bmf_2026_erechnung",
    arguments: { pfad: "bmf-lv-pauschal-defekt-ohne-bg24.xml" },
  });
  assert.equal(bmfBad.isError ?? false, false);
  assert.equal(bmfBad.structuredContent.ok, false);
  assert.equal(bmfBad.structuredContent.fehlerAnzahl, 1);

  const bmfWarnung = await mcpClient.callTool({
    name: "check_bmf_2026_erechnung",
    arguments: { pfad: "bmf-schlussrechnung-defekt-bt113-cii.xml" },
  });
  assert.equal(bmfWarnung.structuredContent.ok, true);
  assert.equal(bmfWarnung.structuredContent.warnungAnzahl, 2);

  const xmpBad = await mcpClient.callTool({
    name: "check_zugferd_pdfa3_xmp",
    arguments: { pfad: "jtl-wawi-86919-defekt-pdfa3.pdf" },
  });
  assert.equal(xmpBad.isError ?? false, false);
  assert.equal(xmpBad.structuredContent.ok, false);
  assert.equal(xmpBad.structuredContent.wawi86919Betroffen, true);

  const swBad = await mcpClient.callTool({
    name: "check_shopware_storno_math",
    arguments: { pfad: "shopware-storno-defekt-cii.xml" },
  });
  assert.equal(swBad.isError ?? false, false);
  assert.equal(swBad.structuredContent.ok, false);

  const gaebOk = await mcpClient.callTool({
    name: "parse_gaeb_xml",
    arguments: { pfad: "gaeb-angebot-valide.x84" },
  });
  assert.equal(gaebOk.isError ?? false, false);
  assert.equal(gaebOk.structuredContent.ok, true);
  assert.equal(gaebOk.structuredContent.summen.berechneteNettoCent, 2566750);
});

test("MCP Sicherheitsgrenze: blockiert Pfadausbruch (.., absoluter Fremdpfad und Junction nach draußen) auf allen 4 Werkzeugen", async () => {
  const verbotenePfade = [
    `../${path.basename(outsideDir)}/geheim-draussen.xml`,
    path.join(outsideDir, "geheim-draussen.xml"),
    "ausbruch-link/geheim-draussen.xml",
    ".",
  ];
  const toolNamen = [
    "check_bmf_2026_erechnung",
    "check_zugferd_pdfa3_xmp",
    "check_shopware_storno_math",
    "parse_gaeb_xml",
  ];

  for (const pfad of verbotenePfade) {
    for (const name of toolNamen) {
      const res = await mcpClient.callTool({ name, arguments: { pfad } });
      assert.equal(res.isError, true, `${name} hätte Pfad "${pfad}" abweisen müssen`);
      assert.match(res.content[0].text, /nicht im freigegebenen Ordner/);
    }
  }
});

test("MCP Protokoll auf stderr: strukturierte JSON-Zeilen ohne Firmennamen, Positionstexte oder Beträge", async () => {
  await new Promise((r) => setTimeout(r, 100));
  const lines = stderrLog.trim().split("\n");
  assert.match(lines[0], /^fudaut-erechnung-bmf-mcp: bereit auf stdio/);
  const jsonLines = lines.slice(1).map((l) => JSON.parse(l));
  assert.ok(jsonLines.length >= 8);
  for (const entry of jsonLines) {
    assert.deepEqual(Object.keys(entry), ["zeit", "werkzeug", "quelle", "ergebnis"]);
  }
  assert.doesNotMatch(stderrLog, /Beispiel SHK|Wärmepumpe|29750|17850|25667/);
});

test("CLI-Modus: Exit-Code 0 bei validen Dateien, Exit-Code 1 bei Defekten, Exit-Code 2 bei fehlender Datei", async () => {
  const run = (args) =>
    spawnSync(process.execPath, [CLI_ENTRY, ...args], {
      cwd: ROOT_DIR,
      encoding: "utf8",
      windowsHide: true,
    });

  const ver = run(["--version"]);
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), VERSION);

  const okBmf = run(["check-bmf", "fixtures/bmf-schlussrechnung-valide-ubl.xml", "--json"]);
  assert.equal(okBmf.status, 0);
  assert.equal(JSON.parse(okBmf.stdout).ok, true);

  const badBmf = run(["check", "fixtures/bmf-lv-pauschal-defekt-ohne-bg24.xml"]);
  assert.equal(badBmf.status, 1);
  assert.match(badBmf.stdout, /EN16931_BR_CO_15_BT112_BRUTTO/);

  // Amtlich zulässig, aber entgegen dem BMF-Schreiben: Warnung, die nur --strict zum Abbruch macht
  const warnung = run(["check", "fixtures/bmf-schlussrechnung-defekt-bt113-cii.xml"]);
  assert.equal(warnung.status, 0);
  assert.match(warnung.stdout, /WARNUNG\] BMF_2026_BT113_FEHLT_BEI_ABSCHLAGSABZUG/);
  assert.equal(run(["check", "fixtures/bmf-schlussrechnung-defekt-bt113-cii.xml", "--strict"]).status, 1);
  assert.equal(run(["check", "fixtures/bmf-schlussrechnung-valide-ubl.xml", "--strict"]).status, 0);

  const okXmp = run(["check-xmp", "fixtures/zugferd-valide-pdfa3.pdf"]);
  assert.equal(okXmp.status, 0);

  const badXmp = run(["check-xmp", "fixtures/jtl-wawi-86919-defekt-pdfa3.pdf", "--json"]);
  assert.equal(badXmp.status, 1);
  assert.equal(JSON.parse(badXmp.stdout).wawi86919Betroffen, true);
  assert.equal(badXmp.stdout.includes("CrossIndustryInvoice"), false, "Der Rohtext der Rechnung gehört nicht in die Ausgabe");

  const badStorno = run(["check-storno", "fixtures/shopware-storno-defekt-cii.xml"]);
  assert.equal(badStorno.status, 1);

  const okGaeb = run(["parse-gaeb", "fixtures/gaeb-angebot-valide.x84", "--json"]);
  assert.equal(okGaeb.status, 0);
  assert.equal(JSON.parse(okGaeb.stdout).kopf.dateiphase, "X84");

  const badGaeb = run(["parse-gaeb", "fixtures/gaeb-auftrag-defekt-summe.x86"]);
  assert.equal(badGaeb.status, 1);

  const missing = run(["check-bmf", "fixtures/gibt-es-nicht.xml"]);
  assert.equal(missing.status, 2);
});

test("CLI-Modus: mehrere Dateien, falsche Aufrufe und zu große Dateien", async () => {
  const run = (args) => spawnSync(process.execPath, [CLI_ENTRY, ...args], { cwd: ROOT_DIR, encoding: "utf8", windowsHide: true });
  const gut = "fixtures/bmf-schlussrechnung-valide-ubl.xml", warnung = "fixtures/bmf-schlussrechnung-defekt-bt113-cii.xml", schlecht = "fixtures/bmf-lv-pauschal-defekt-ohne-bg24.xml";

  // Jede Datei wird geprüft, der höchste Endecode gilt
  const zwei = run(["check", gut, schlecht]);
  assert.equal(zwei.status, 1);
  assert.match(zwei.stdout, /== fixtures\/bmf-schlussrechnung-valide-ubl\.xml\nErgebnis: kein Fehler gefunden, 0 Warnungen \(keine amtliche Annahme\)/);
  assert.match(zwei.stdout, /== fixtures\/bmf-lv-pauschal-defekt-ohne-bg24\.xml\nErgebnis: 1 Fehler/);

  // Amtliche Regelnummer an der Meldung und genau ein Verweis am Ende, aber nur, wenn ein Fehler auf einer amtlichen Regel beruht
  const verweis = /Fehler nachschlagen, Meldung in die Suche kopieren: https:\/\/www\.fudaut\.com\/de\/e-rechnung-check\/fehlercodes\n/g;
  const summe = path.join(sandboxDir, "summe.xml"), text = fs.readFileSync(path.join(ROOT_DIR, gut), "utf8");
  const falsch = text.replace(/(<cbc:TaxExclusiveAmount[^>]*>)[^<]+/, "$11.00");
  assert.notEqual(falsch, text);
  fs.writeFileSync(summe, text.replace("<cbc:ID>", "<cbc:Unbekannt/><cbc:ID>"));
  assert.match(run(["check", summe]).stdout, /\[FEHLER\] AUFBAU_UNBEKANNT .* \[cvc-complex-type\]\n/, "Meldung ohne Regelnummer bekommt sie angehängt");
  fs.writeFileSync(summe, falsch);
  const nachschlagen = run(["check", summe, gut, summe]);
  assert.equal(nachschlagen.status, 1);
  assert.match(nachschlagen.stdout, /\[FEHLER\] EN16931_BR_CO_13_BT109_ARITHMETIK .*\(BR-CO-13\)\.\n/);
  assert.equal(nachschlagen.stdout.match(verweis).length, 1);
  assert.ok(nachschlagen.stdout.endsWith("/fehlercodes\n"));
  for (const args of [[gut], [warnung], ["fixtures/jtl-wawi-86919-defekt-pdfa3.pdf"], ["--json", summe]]) assert.equal(run(["check", ...args]).stdout.match(verweis), null, args.join(" "));
  fs.unlinkSync(summe);
  assert.equal(run(["check", gut, warnung]).status, 0);
  assert.equal(run(["check", gut, warnung, "--strict"]).status, 1);

  const liste = run(["check", "--json", gut, "fixtures/gibt-es-nicht.xml", schlecht]);
  assert.equal(liste.status, 2);
  const daten = JSON.parse(liste.stdout);
  assert.deepEqual(daten.map((d) => [d.datei, d.ok]), [[gut, true], ["fixtures/gibt-es-nicht.xml", undefined], [schlecht, false]]);
  assert.match(daten[1].nichtGeprueft, /nicht gefunden/);

  for (const [args, meldung] of [
    [["check", gut, "--strikt"], /Schalter "--strikt" gibt es bei "check" nicht/],
    [["check", gut, "--netto-cent", "100"], /Schalter "--netto-cent" gibt es bei "check" nicht/],
    [["check-xmp", "fixtures/zugferd-valide-pdfa3.pdf", "--netto-cent", "12,50"], /--netto-cent braucht einen ganzen Betrag in Cent/],
    [["pruefe", gut], /Unbekannter Befehl "pruefe"/],
    [["check"], /Dateipfad fehlt/],
    [["check", gut, "--strict=1"], /Schalter "--strict" nimmt keinen Wert\. Hilfe/],
    [["check-xmp", "fixtures/zugferd-valide-pdfa3.pdf", "--xml"], /Schalter "--xml" braucht einen Wert\. Hilfe/],
    [["check-xmp", "fixtures/zugferd-valide-pdfa3.pdf", "--netto-cent", "-5"], /Schalter "--netto-cent" braucht einen Wert, mit Minuszeichen so: --netto-cent=-500\. Hilfe/],
    [["check", "fixtures"], /nicht gefunden/],
  ]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(" "));
    assert.match(r.stderr, meldung);
    assert.equal(r.stdout, "", args.join(" "));
  }

  const gross = path.join(sandboxDir, "gross.xml");
  fs.writeFileSync(gross, Buffer.alloc(20 * 1024 * 1024 + 1, 0x20));
  const zuGross = run(["check", gross]);
  assert.equal(zuGross.status, 2);
  assert.match(zuGross.stderr, /größer als 20 MB/);
  fs.unlinkSync(gross);

  // Kein lesbares XML: Das amtliche Programm lehnt es ab, also Fehler in der Datei und nicht falscher Aufruf
  const kaputt = path.join(sandboxDir, "kaputt.xml");
  fs.writeFileSync(kaputt, fs.readFileSync(path.join(ROOT_DIR, gut), "utf8").replace("<cbc:ID>", "<cbc:ID>& "));
  const k = run(["check", kaputt]);
  assert.equal(k.status, 1);
  assert.match(k.stdout, /\[FEHLER\]/);

  // Abgebrochener Export mit 0 Byte: auch das ist ein Fehler in der Datei, bei jedem Befehl
  fs.writeFileSync(kaputt, "");
  for (const befehl of ["check", "check-xmp", "check-storno", "parse-gaeb"]) {
    const leer = run([befehl, kaputt]);
    assert.equal(leer.status, 1, `${befehl}: ${leer.stderr}`);
    assert.match(leer.stdout, /\[FEHLER\] DATEI_LEER/);
  }
  assert.equal(JSON.parse(run(["check", kaputt, "--json"]).stdout).befunde[0].code, "DATEI_LEER");
  fs.unlinkSync(kaputt);

  for (const args of [["--help"], ["help"], ["check", "--help"], ["check-xmp", "-h"]]) {
    const hilfe = run(args);
    assert.equal(hilfe.status, 0, args.join(" "));
    assert.match(hilfe.stdout, /--strict[\s\S]*--zahlbetrag-cent[\s\S]*keine amtliche Annahme/);
  }
});

test("Metadaten-Konsistenz (package.json, server.json, glama.json, Dockerfile, LICENSE)", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
  const srv = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "server.json"), "utf8"));
  const glama = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "glama.json"), "utf8"));

  assert.equal(pkg.name, "fudaut-erechnung-bmf-mcp");
  assert.equal(pkg.license, "MIT");
  assert.equal(pkg.mcpName, srv.name);
  assert.equal(srv.version, pkg.version);
  assert.ok(srv.description.length <= 100, `server.json description zu lang (${srv.description.length} > 100)`);
  assert.deepEqual(glama.maintainers, ["iisakovbusiness-wq"]);
  assert.ok(fs.existsSync(path.join(ROOT_DIR, "Dockerfile")));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, "LICENSE")));
});

test("Repo-Hygiene: keine lokalen Pfade, keine Zugangsdaten, keine CRLF, Gedankenstriche oder Emojis", async () => {
  const walk = (dir) => {
    const entries = [];
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.name === "node_modules" || item.name === ".git") continue;
      const full = path.join(dir, item.name);
      if (item.isDirectory()) entries.push(...walk(full));
      else entries.push(full);
    }
    return entries;
  };

  const muster = [
    /[A-Z]:\\(?:Users|CUSTOM)\\/i, // Pfade eines Entwicklerrechners
    /(?:^|[\s"'`(])\/(?:home|Users)\/[a-z]/m,
    /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/, // Zugangsdaten
  ];
  // Gegenprobe: Der Scanner erkennt, was er finden soll
  assert.match(["C:", "Users", "x"].join("\\"), muster[0]);
  assert.match(["", "home", "x"].join("/"), muster[1]);
  assert.match("gh" + "p_" + "a".repeat(36), muster[2]);

  const allFiles = walk(ROOT_DIR);
  assert.ok(allFiles.length >= 25, "Zu wenige Projektdateien gefunden");

  for (const fp of allFiles) {
    const rel = path.relative(ROOT_DIR, fp).replaceAll("\\", "/");
    const raw = fs.readFileSync(fp);
    const isPdf = fp.endsWith(".pdf");
    const text = raw.toString(isPdf ? "latin1" : "utf8");

    for (const rx of muster) {
      assert.doesNotMatch(text, rx, `Verbotenes Muster ${rx} in ${rel}`);
    }

    if (!isPdf) {
      assert.equal(raw.includes(0x0d), false, `CRLF gefunden in ${rel}`);
      assert.doesNotMatch(text, /[\u2013\u2014]/, `Gedankenstrich gefunden in ${rel}`);
      assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, `Emoji/Piktogramm gefunden in ${rel}`);
    }
  }
});

