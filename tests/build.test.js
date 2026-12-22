const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ---------------------------------------------------------------------------
// Paket fuer den Webserver und Offline-Version (tools/build.mjs)
// ---------------------------------------------------------------------------
//
// Nutzerwunsch (Oktober 2026): Den Generator soll jeder auch ohne
// Technikkenntnisse lokal nutzen koennen, und zum Download soll immer die
// neueste Version verlinkt sein. Die Tests stellen sicher, dass der Link auf
// eine Datei zeigt, die im Paket wirklich liegt, und dass die Offline-Datei
// per Doppelklick laeuft – also auf keine Datei neben sich angewiesen ist.

const ROOT = path.join(__dirname, '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const OFFLINE_ZIP = 'download/sepa-xml-generator-offline.zip';
const OFFLINE_HTML = 'SEPA-XML-Generator.html';

const HAS_ZIP = (() => {
  try {
    execFileSync('zip', ['-v'], { stdio: 'ignore' });
    execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const SKIP_BUILD = HAS_ZIP
  ? false
  : 'zip/unzip nicht gefunden – Build-Tests uebersprungen (Debian/Ubuntu: apt-get install zip unzip)';

/** Lokale Verweise (src/href) einer HTML-Seite, ohne Cache-Parameter */
function localRefs(html) {
  return [...html.matchAll(/\b(?:src|href)="([^"]*)"/g)]
    .map(m => m[1])
    .filter(ref => !/^(#|https?:|data:|mailto:)/.test(ref) && ref !== '/')
    .map(ref => ref.split('?')[0]);
}

describe('Build: Paket und Offline-Version', { skip: SKIP_BUILD }, () => {
  let outDir;
  let packageDir;
  let offlineHtml;

  before(() => {
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sepa-build-'));
    execFileSync('node', [path.join(ROOT, 'tools', 'build.mjs'), '--out', outDir], { stdio: 'pipe' });
    const name = fs.readdirSync(outDir).find(f => fs.statSync(path.join(outDir, f)).isDirectory());
    packageDir = path.join(outDir, name);
    offlineHtml = execFileSync('unzip', ['-p', path.join(packageDir, OFFLINE_ZIP), OFFLINE_HTML],
      { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  });

  after(() => {
    if (outDir) fs.rmSync(outDir, { recursive: true, force: true });
  });

  it('die Seite verlinkt die Offline-Version unter dem festen Namen', () => {
    assert.ok(localRefs(INDEX).includes(OFFLINE_ZIP), `index.html verlinkt ${OFFLINE_ZIP} nicht`);
  });

  it('jede Datei, auf die index.html verweist, liegt im Paket', () => {
    for (const ref of localRefs(INDEX)) {
      assert.ok(fs.existsSync(path.join(packageDir, ref)), `${ref} fehlt im Paket`);
    }
  });

  it('das Offline-ZIP enthaelt genau Generator, Anleitung und Lizenzen', () => {
    const entries = execFileSync('unzip', ['-Z1', path.join(packageDir, OFFLINE_ZIP)], { encoding: 'utf8' })
      .trim().split('\n').sort();
    assert.deepStrictEqual(entries, ['Anleitung.txt', 'Lizenzen.txt', OFFLINE_HTML]);
  });

  it('die Offline-Datei verweist auf keine lokale Datei', () => {
    // Skript-Inhalte ausnehmen: Sie enthalten HTML in Zeichenketten
    const markup = offlineHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
    assert.deepStrictEqual(localRefs(markup).filter(ref => ref !== '#'), []);
    assert.doesNotMatch(offlineHtml, /<script\b[^>]*\bsrc=/);
    assert.deepStrictEqual([...markup.matchAll(/url\((?!["']?data:)[^)]*\)/g)].map(m => m[0]), []);
  });

  it('die Offline-Datei enthaelt den aktuellen Code und SheetJS', () => {
    for (const file of ['sepa.min.js', 'blz-bic.js', 'excel-mapping.js', 'zahlungen.js', 'sepa-generator.js', 'vendor/xlsx-0.18.5.full.min.js']) {
      const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.ok(offlineHtml.includes(code), `${file} ist nicht (vollstaendig) eingebettet`);
    }
  });

  it('die Hinweisleiste nennt den Stand der Seite und die Adresse fuer Updates', () => {
    const [, y, m, d] = INDEX.match(/"dateModified":\s*"(\d{4})-(\d{2})-(\d{2})"/);
    assert.match(offlineHtml, new RegExp(`class="offline-bar"[\\s\\S]*?Stand ${d}\\.${m}\\.${y}`));
    assert.match(offlineHtml, /href="https:\/\/www\.sepa-xml-generator\.de\/download\/sepa-xml-generator-offline\.zip\?v=/);
  });
});

// ---------------------------------------------------------------------------
// FAQ: sichtbarer Text und JSON-LD
// ---------------------------------------------------------------------------
//
// Suchmaschinen werten FAQ-Markup nur aus, wenn es dem sichtbaren Text
// entspricht. Beide Stellen werden von Hand gepflegt.

describe('FAQ: JSON-LD entspricht dem sichtbaren Abschnitt', () => {
  const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();

  const visible = [...INDEX.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)]
    .map(m => ({ name: text(m[1]), answer: text(m[2]) }));
  const graph = JSON.parse(INDEX.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const structured = graph.find(node => node['@type'] === 'FAQPage').mainEntity
    .map(q => ({ name: q.name, answer: q.acceptedAnswer.text }));

  it('dieselben Fragen in derselben Reihenfolge', () => {
    assert.deepStrictEqual(structured.map(q => q.name), visible.map(q => q.name));
  });

  for (const q of visible) {
    it(`gleiche Antwort: ${q.name}`, () => {
      assert.strictEqual(structured.find(s => s.name === q.name).answer, q.answer);
    });
  }
});
