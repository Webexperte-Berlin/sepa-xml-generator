#!/usr/bin/env node
/**
 * build.mjs — baut das Paket fuer den Webserver und darin die Offline-Version
 * zum Herunterladen.
 *
 * AUFRUF:
 *   npm run build                          (= node tools/build.mjs)
 *   node tools/build.mjs --out <ordner>    (anderes Zielverzeichnis, fuer Tests)
 *
 * ERGEBNIS in dist/:
 *   sepa-xml-generator-<Datum>-<Commit>/          Inhalt fuers Webroot
 *     index.html, style.css, ...                  unveraendert aus dem Repo
 *     download/sepa-xml-generator-offline.zip     Offline-Version
 *   sepa-xml-generator-<Datum>-<Commit>.zip       derselbe Ordner als ZIP
 *
 * IMMER AKTUELL: index.html verlinkt die Offline-Version unter einem festen
 * Namen. Das ZIP entsteht bei jedem Build aus denselben Dateien wie die Seite
 * und wird mit ihr hochgeladen – zum Download steht also immer genau die
 * Version, die online ist. Der Cache-Parameter ?v= am Link muss zum Stand der
 * Seite ("dateModified") passen, sonst bricht der Build ab; andernfalls koennten
 * Browser nach einem Update noch das alte ZIP aus dem Cache liefern.
 *
 * WARUM EINE EINZIGE HTML-DATEI: Windows zeigt ZIP-Dateien wie Ordner an. Wer
 * dort doppelklickt, ohne zu entpacken, bekommt nur die angeklickte Datei in
 * ein temporaeres Verzeichnis. Bei mehreren Dateien fehlten Skripte und
 * Styles, und der Generator waere eine leere Seite. Deshalb bettet der Build
 * Stylesheet, Schriften, Favicon und alle Skripte (auch SheetJS) in
 * SEPA-XML-Generator.html ein. Die Datei laeuft per Doppelklick ueber file://,
 * ohne Server und ohne Internetverbindung.
 *
 * Jede Ersetzung muss in index.html mindestens einmal greifen, und am Ende darf
 * die Offline-Datei auf keine lokale Datei mehr verweisen – sonst bricht der
 * Build ab. So erzeugt eine geaenderte index.html keine Offline-Version, die
 * still auf fehlende Dateien zeigt.
 *
 * zip liegt – wie xmllint fuer die Tests – auf macOS und Linux bei.
 */
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, cpSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Dateien und Ordner, die auf den Webserver gehoeren */
const SITE_FILES = [
  'index.html', 'style.css', 'sepa.min.js', 'blz-bic.js', 'excel-mapping.js', 'zahlungen.js', 'sepa-generator.js',
  'fonts', 'vendor', 'favicon.svg', 'apple-touch-icon.png', 'og-image.png',
  'robots.txt', 'sitemap.xml', 'llms.txt',
];

/** Fester Pfad der Offline-Version im Webroot; index.html verlinkt ihn */
const OFFLINE_ZIP = 'download/sepa-xml-generator-offline.zip';
const OFFLINE_HTML = 'SEPA-XML-Generator.html';
const SITE_URL = 'https://www.sepa-xml-generator.de/';

const outArg = process.argv.indexOf('--out');
const distDir = outArg > -1 ? resolve(process.argv[outArg + 1]) : join(root, 'dist');

function fail(message) {
  console.error(`Build abgebrochen: ${message}`);
  process.exit(1);
}

const read = (file) => readFileSync(join(root, file), 'utf8');
const dataUri = (file, type) => `data:${type};base64,${readFileSync(join(root, file)).toString('base64')}`;
const megabytes = (file) => `${(statSync(file).size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

/**
 * Ersetzt alle Treffer von pattern; bricht ab, wenn es keinen gibt. Die
 * Ersetzung laeuft immer ueber eine Funktion, damit "$" in eingebettetem Code
 * nicht als Rueckverweis gelesen wird.
 */
function swap(text, pattern, replacement, what) {
  const re = pattern.global ? pattern : new RegExp(pattern.source, pattern.flags + 'g');
  let hits = 0;
  const result = text.replace(re, (...match) => {
    hits++;
    return typeof replacement === 'function' ? replacement(...match) : replacement;
  });
  if (hits === 0) fail(`Offline-Version: ${what} nicht gefunden. Wurde index.html geaendert? Dann tools/build.mjs anpassen.`);
  return result;
}

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function zip(zipPath, cwd, entries) {
  rmSync(zipPath, { force: true });
  execFileSync('zip', ['-q', '-X', '-r', zipPath, ...entries], { cwd });
}

// ------------------------------------------------------------
// Stand der Seite und Pruefung des Download-Links
// ------------------------------------------------------------

const indexHtml = read('index.html');

const release = indexHtml.match(/"dateModified":\s*"(\d{4})-(\d{2})-(\d{2})"/);
if (!release) fail('"dateModified" im JSON-LD von index.html nicht gefunden.');
const [, year, month, day] = release;
const releaseIso = `${year}-${month}-${day}`;
const releaseDe = `${day}.${month}.${year}`;

const link = indexHtml.match(/href="download\/sepa-xml-generator-offline\.zip(?:\?v=([^"]*))?"/);
if (!link) fail(`index.html verlinkt ${OFFLINE_ZIP} nicht.`);
if (link[1] !== releaseIso) {
  fail(`Der Download-Link in index.html hat ?v=${link[1] || '(fehlt)'}, die Seite den Stand ${releaseIso}. Bitte ?v=${releaseIso} setzen.`);
}

// SheetJS laedt sepa-generator.js erst bei Bedarf (ensureXlsx). Offline wird
// es mit eingebettet; ensureXlsx() findet window.XLSX dann schon vor.
const lazyScripts = [...read('sepa-generator.js').matchAll(/script\.src = '([^']+)'/g)].map(m => m[1]);
if (lazyScripts.length !== 1) fail(`sepa-generator.js: erwartet genau ein nachgeladenes Skript (SheetJS), gefunden ${lazyScripts.length}.`);
const xlsxFile = lazyScripts[0];
const xlsxVersion = (xlsxFile.match(/(\d+\.\d+\.\d+)/) || [, ''])[1];

// ------------------------------------------------------------
// Offline-Version: eine HTML-Datei mit allem eingebettet
// ------------------------------------------------------------

function inlineScript(file) {
  const code = read(file);
  // "</script" beendet den Skriptblock vorzeitig. "<script" ist nur nach einem
  // "<!--" gefaehrlich: Dann ueberliest der HTML-Parser das naechste
  // "</script>" (SheetJS enthaelt "<!--" in regulaeren Ausdruecken).
  if (/<\/script/i.test(code) || (code.includes('<!--') && /<script/i.test(code))) {
    fail(`${file} enthaelt "</script" oder "<!--" zusammen mit "<script" und laesst sich nicht einbetten.`);
  }
  return `    <script>/* ${file} */\n${code}\n    </script>`;
}

function buildOfflineHtml() {
  let html = indexHtml;

  html = swap(html, /<head>/, `<head>
    <!--
        Offline-Version vom ${releaseDe}, erzeugt mit tools/build.mjs.
        Stylesheet, Schriften und Skripte sind in diese Datei eingebettet:
        Sie braucht keine weiteren Dateien und keine Internetverbindung.
        Neueste Version: ${SITE_URL}#offline
    -->`, '<head>');

  // Stylesheet mit Schriften als data:-URI
  const css = swap(read('style.css'), /url\("(fonts\/[^"]+\.woff2)"\)/g,
    (m, file) => `url("${dataUri(file, 'font/woff2')}")`, 'Schriften in style.css');
  html = swap(html, /\s*<link rel="preload" href="fonts\/[^"]*"[^>]*>/g, '', 'Schrift-Preload');
  html = swap(html, /<link rel="stylesheet" href="style\.css(?:\?v=[^"]*)?">/g, () => `<style>\n${css}\n    </style>`, 'Stylesheet');

  html = swap(html, /href="favicon\.svg"/g, () => `href="${dataUri('favicon.svg', 'image/svg+xml')}"`, 'Favicon');
  html = swap(html, /\s*<link rel="apple-touch-icon"[^>]*>/g, '', 'Apple-Touch-Icon');

  // Skripte aus dem <head> holen und am Ende des <body> einbetten. Das
  // entspricht "defer": Sie laufen nach dem Aufbau der Seite, in derselben
  // Reihenfolge und vor DOMContentLoaded.
  const scripts = [];
  html = swap(html, /\s*<script src="([^":?]+)(?:\?v=[^"]*)?" defer><\/script>/g, (m, file) => {
    scripts.push(file);
    return '';
  }, 'Skripte');
  scripts.push(xlsxFile);
  html = swap(html, /<\/body>/, () => `${scripts.map(inlineScript).join('\n')}\n</body>`, '</body>');

  // Links, die nur auf dem Webserver funktionieren
  html = swap(html, /(class="wordmark" href=")\/"/g, (m, start) => `${start}#"`, 'Link des Logos');
  html = swap(html, /href="download\//g, () => `href="${SITE_URL}download/`, 'Download-Link');

  // Wer die Offline-Version nutzt, braucht den Hinweis darauf im Einstieg nicht
  html = swap(html, /\s*<p class="flow__offline">[\s\S]*?<\/p>/g, '', 'Hinweis auf die Offline-Version im Einstieg');

  // Hinweisleiste: welche Version, und wo es die neueste gibt
  html = swap(html, /<a class="skip-link"[^>]*>[^<]*<\/a>/, (m) => `${m}

    <div class="offline-bar">
        <p class="wrap">Offline-Version, Stand ${releaseDe}. Die neueste Version gibt es auf <a href="${SITE_URL}#offline" target="_blank" rel="noopener">sepa-xml-generator.de</a>.</p>
    </div>`, 'Sprunglink');

  // Gegenprobe: keine Verweise auf lokale Dateien mehr. Skript-Inhalte
  // ausnehmen – SheetJS und der Generator enthalten HTML in Zeichenketten.
  const localScripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]*)"/g)].map(m => m[1]);
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  const localRefs = [...markup.matchAll(/\b(?:src|href)="([^"]*)"/g)].map(m => m[1])
    .filter(ref => !/^(#|https:\/\/|data:)/.test(ref));
  const localUrls = [...markup.matchAll(/url\((?!["']?data:)([^)]*)\)/g)].map(m => m[1]);
  const leftovers = [...localScripts, ...localRefs, ...localUrls];
  if (leftovers.length) fail(`Die Offline-Version verweist noch auf lokale Dateien: ${leftovers.join(', ')}`);

  return html;
}

/** Textdateien fuer den Windows-Editor: UTF-8 mit BOM und CRLF */
const windowsText = (text) => '﻿' + text.replace(/\n/g, '\r\n');

const ANLEITUNG = `SEPA-XML-Generator – Offline-Version
Stand: ${releaseDe}

SO STARTEN SIE DEN GENERATOR

1. Entpacken Sie die ZIP-Datei, falls noch nicht geschehen.
   Windows: Rechtsklick auf die ZIP-Datei, dann „Alle extrahieren“.
   Mac: Doppelklick auf die ZIP-Datei.

2. Doppelklicken Sie im entpackten Ordner auf „${OFFLINE_HTML}“.
   Der Generator öffnet sich in Ihrem Browser, zum Beispiel Edge,
   Chrome, Firefox oder Safari.

Eine Installation ist nicht nötig, eine Internetverbindung auch nicht.
Die fertige XML-Datei laden Sie wie gewohnt im Online-Banking hoch.

GUT ZU WISSEN

- Ihre Daten bleiben auf Ihrem Computer. Der Generator sendet nichts
  ins Internet.
- ${OFFLINE_HTML} enthält alles, was der Generator braucht. Sie können
  die Datei zum Beispiel auf den Desktop oder einen USB-Stick kopieren.
- Ihre eigenen Kontoangaben merkt sich der Browser für den nächsten
  Start. Unter „Weitere Einstellungen“ können Sie sie mit „Einstellungen
  als Datei sichern“ zusätzlich als Datei aufbewahren.
- Die Offline-Version aktualisiert sich nicht von selbst. Die neueste
  Version gibt es immer hier:
  ${SITE_URL}#offline
`;

const LIZENZEN = `SEPA-XML-Generator – enthaltene Fremdbestandteile

Der Quellcode des Generators ist öffentlich einsehbar:
https://github.com/mriege/sepa-xml-generator


SheetJS (xlsx.js) ${xlsxVersion} – Lesen und Schreiben von Excel-Dateien
Copyright (C) 2013-present SheetJS LLC
Lizenz: Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0


Schrift Source Sans 3
---------------------
${read('fonts/OFL-source-sans-3.txt').trim()}


Schrift Atkinson Hyperlegible Mono
----------------------------------
${read('fonts/OFL-atkinson-hyperlegible-mono.txt').trim()}
`;

// ------------------------------------------------------------
// Paket fuer den Webserver
// ------------------------------------------------------------

const commit = git('rev-parse', '--short', 'HEAD') || 'ohne-git';
const dirty = git('status', '--porcelain') ? '-dirty' : '';
const today = new Date().toLocaleDateString('sv-SE');   // JJJJ-MM-TT, lokale Zeit
const packageName = `sepa-xml-generator-${today}-${commit}${dirty}`;
const packageDir = join(distDir, packageName);

rmSync(packageDir, { recursive: true, force: true });
mkdirSync(packageDir, { recursive: true });
for (const entry of SITE_FILES) {
  cpSync(join(root, entry), join(packageDir, entry), {
    recursive: true,
    filter: (src) => !src.endsWith('.DS_Store'),
  });
}

const staging = mkdtempSync(join(tmpdir(), 'sepa-offline-'));
try {
  writeFileSync(join(staging, OFFLINE_HTML), buildOfflineHtml());
  writeFileSync(join(staging, 'Anleitung.txt'), windowsText(ANLEITUNG));
  writeFileSync(join(staging, 'Lizenzen.txt'), windowsText(LIZENZEN));
  mkdirSync(join(packageDir, dirname(OFFLINE_ZIP)), { recursive: true });
  zip(join(packageDir, OFFLINE_ZIP), staging, [OFFLINE_HTML, 'Anleitung.txt', 'Lizenzen.txt']);
} finally {
  rmSync(staging, { recursive: true, force: true });
}

const packageZip = `${packageDir}.zip`;
zip(packageZip, distDir, [packageName]);

const shown = (path) => {
  const rel = relative(process.cwd(), path);
  return rel.startsWith('..') ? path : rel;
};
console.log(`Paket:   ${shown(packageDir)}/ (als ZIP ${megabytes(packageZip)})`);
console.log(`Offline: ${OFFLINE_ZIP} (${megabytes(join(packageDir, OFFLINE_ZIP))}, Stand ${releaseDe})`);
console.log('Hochladen: den Inhalt des Ordners ins Webroot, einschliesslich download/.');
if (dirty) {
  console.warn('Achtung: Das Arbeitsverzeichnis enthaelt nicht committete Aenderungen – das Paket entspricht keinem Commit.');
}
