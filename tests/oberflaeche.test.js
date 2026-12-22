// Tests der Oberflaeche im echten Browser: Excel-Import, Zahlungsliste und
// Abgleich mit der Bank-Datei. Die Regeln dahinter pruefen
// excel-mapping.test.js und zahlungen.test.js; hier geht es um das
// Zusammenspiel in sepa-generator.js.
//
// Playwright ist keine Abhaengigkeit des Projekts. Fehlt es, werden diese
// Tests uebersprungen (Einrichten: siehe README, Abschnitt "Tests").
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const XLSX = require('../vendor/xlsx-0.18.5.full.min.js');

let playwright = null;
try { playwright = require('playwright'); } catch { /* nicht installiert */ }
const SKIP = playwright ? false : 'playwright nicht gefunden – Oberflaechen-Tests uebersprungen';

const PAGE = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const IBAN_MAX = 'DE89370400440532013000';
const IBAN_EVA = 'DE02120300000000202051';
const IBAN_BANK = 'AT611904300234573201';
const HEAD = ['Vorname', 'Nachname', 'IBAN', 'Betrag', 'Verwendungszweck', 'Mandatsreferenz', 'Mandatsdatum'];
const MAX = ['Max', 'Müller', 'DE89 3704 0044 0532 0130 00', '1.234,56 €', 'Alt', 'M1', '04.03.2026'];
const EVA = ['Eva', 'Schmidt', IBAN_EVA, 45, '', 'M2', '05.03.2026'];

function excelFile(rows, origin = 'A1') {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { origin }), 'Zahlungen');
  return {
    name: 'liste.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }))
  };
}

function bankFile(entries) {
  const tx = entries.map(e => `<DrctDbtTxInf><InstdAmt Ccy="EUR">${e.amount}</InstdAmt>
    <DrctDbtTx><MndtRltdInf><MndtId>${e.mandate}</MndtId><DtOfSgntr>2026-03-04</DtOfSgntr></MndtRltdInf></DrctDbtTx>
    <Dbtr><Nm>${e.name}</Nm></Dbtr><DbtrAcct><Id><IBAN>${e.iban}</IBAN></Id></DbtrAcct>
    <RmtInf><Ustrd>${e.text}</Ustrd></RmtInf></DrctDbtTxInf>`).join('');
  return {
    name: 'bank.xml', mimeType: 'application/xml',
    buffer: Buffer.from(`<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.02">${tx}</Document>`)
  };
}

describe('Oberflaeche', { skip: SKIP }, () => {
  let browser;
  let page;
  let pageErrors;

  before(async () => { browser = await playwright.chromium.launch(); });
  after(async () => { if (browser) await browser.close(); });

  beforeEach(async () => {
    page = await browser.newPage();
    page.setDefaultTimeout(5000);
    pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    await page.goto(PAGE);
  });
  afterEach(async () => {
    await page.close();
    assert.deepStrictEqual(pageErrors, [], 'keine JavaScript-Fehler auf der Seite');
  });

  const openImport = async file => {
    await page.setInputFiles('#excelFile', file);
    await page.waitForSelector('#importDialog[open]');
  };
  const importList = async (rows = [HEAD, MAX, EVA]) => {
    await openImport(excelFile(rows));
    await page.click('#importNext');
    await page.click('#importNext');
    await page.waitForSelector('#importDialog', { state: 'hidden' });
  };
  const rows = () => page.locator('#previewBody tr').allInnerTexts();
  const summary = async () => (await page.innerText('#summary')).replace(/\u00a0/g, ' ');
  const setPurpose = async text => {
    await page.fill('#bulkRemittance', text);
    await page.click('#bulkApply');
  };
  const compare = async entries => {
    await page.setInputFiles('#bankFile', bankFile(entries));
    await page.waitForSelector('#mergeDialog[open]');
  };

  describe('Excel-Import', () => {
    it('uebernimmt eine versetzte Tabelle ohne Summenzeile und ohne Zeilen ohne IBAN', async () => {
      await openImport(excelFile([HEAD, MAX, EVA, ['Ohne', 'Iban', '', 5, '', 'M3', ''], ['Summe', '', '', 1284.56]], 'B3'));
      assert.match(await page.innerText('#importRangeStatus'), /B3:H6/);
      await page.click('#importNext');
      await page.check('#importSkipNoIban');
      assert.match(await page.innerText('#importSkipHint'), /Excel-Zeile 6/);
      await page.click('#importNext');

      assert.strictEqual(await summary(), '2 Zahlungen, zusammen 1.279,56 €');
      const list = await rows();
      assert.match(list[0], /Max Müller/);
      assert.match(list[0], new RegExp(IBAN_MAX));
      assert.match(list[0], /04\.03\.2026/);
    });

    it('verlangt eine Spalte fuer jede Pflichtangabe', async () => {
      await openImport(excelFile([HEAD, MAX]));
      await page.click('#importNext');
      await page.selectOption('#map_mandateId', '');
      await page.click('#importNext');
      assert.match(await page.innerText('#importError'), /Mandatsreferenz/);
      assert.ok(await page.isVisible('#importDialog'));
    });

    it('Abbrechen laesst die bisherige Liste stehen', async () => {
      await importList();
      const before = await rows();
      await openImport(excelFile([HEAD, ['Neu', 'Person', IBAN_EVA, 9, '', 'N1', '']]));
      await page.click('#importCancel');
      assert.deepStrictEqual(await rows(), before);
    });
  });

  describe('Zahlung bearbeiten', () => {
    it('speichert die Aenderung in Liste und Summe', async () => {
      await importList();
      await page.click('[data-edit="1"]');
      await page.fill('#editAmount', '50,00');
      await page.click('#editSave');
      assert.strictEqual(await summary(), '2 Zahlungen, zusammen 1.284,56 €');
    });

    it('lehnt einen ungueltigen Betrag ab', async () => {
      await importList();
      await page.click('[data-edit="1"]');
      await page.fill('#editAmount', '0');
      await page.click('#editSave');
      assert.ok(await page.isVisible('#editError'));
      await page.click('#editCancel');
      assert.strictEqual(await summary(), '2 Zahlungen, zusammen 1.279,56 €');
    });

    it('meldet eine ungueltige IBAN in der Liste', async () => {
      await importList();
      await page.click('[data-edit="0"]');
      await page.fill('#editIban', 'DE89370400440532013001');
      await page.click('#editSave');
      assert.match(await page.innerText('#ibanSummary'), /1 von 2 IBANs ist ungültig \(Nr\. 1\)/);
    });
  });

  describe('Verwendungszweck fuer alle', () => {
    it('traegt ihn ein und stellt ihn mit Rueckgaengig wieder her', async () => {
      await importList();
      const before = await rows();
      await setPurpose('Beitrag {name}');
      assert.match((await rows())[1], /Beitrag Eva Schmidt/);
      await page.click('#bulkUndo');
      assert.deepStrictEqual(await rows(), before);
    });

    // Rueckgaengig setzt die ganze Liste zurueck. Nach jeder anderen
    // Aenderung waeren damit neuere Daten verloren oder alte Zahlungen
    // wieder da – der Knopf darf dann nicht mehr angeboten werden.
    const laterChanges = {
      'einem neuen Import': () => importList([HEAD, ['Neu', 'Person', IBAN_EVA, 99, '', 'N1', '04.03.2026']]),
      'dem Bearbeiten einer Zahlung': async () => {
        await page.click('[data-edit="1"]');
        await page.fill('#editAmount', '50,00');
        await page.click('#editSave');
      },
      'dem Entfernen einer Zahlung': () => page.click('[aria-label="Zahlung 1 entfernen"]')
    };
    for (const [what, change] of Object.entries(laterChanges)) {
      it(`bietet Rueckgaengig nach ${what} nicht mehr an`, async () => {
        await importList();
        await setPurpose('Beitrag');
        assert.ok(await page.isVisible('#bulkUndo'));
        await change();
        assert.strictEqual(await page.isVisible('#bulkUndo'), false);
      });
    }
  });

  describe('Abgleich mit der Bank', () => {
    const BANK = [
      { name: 'Max Mueller', iban: IBAN_MAX, amount: '1000.00', mandate: 'M1', text: 'Bank-Text' },
      { name: '&lt;b&gt;Nur Bank&lt;/b&gt;', iban: IBAN_BANK, amount: '7.00', mandate: 'B9', text: 'Beitrag' }
    ];

    it('uebernimmt nur die gewaehlte Angabe und angehakte Bank-Eintraege', async () => {
      await importList();
      await compare(BANK);
      await page.check('#m0_amount_bank');
      await page.check('[data-take="bank"]');
      await page.click('#mergeApply');

      assert.strictEqual(await summary(), '3 Zahlungen, zusammen 1.052,00 €');
      const list = await rows();
      assert.match(list[0], /Alt/, 'Verwendungszweck bleibt aus der Liste');
      assert.match(list[2], /<b>Nur Bank<\/b>/, 'Text aus der Bank-Datei erscheint als Text, nicht als HTML');
    });

    it('aendert ohne Auswahl nichts', async () => {
      await importList();
      const before = await rows();
      await compare(BANK);
      await page.click('#mergeApply');
      assert.deepStrictEqual(await rows(), before);
    });

    it('lehnt eine Datei der anderen Zahlungsart ab', async () => {
      await importList();
      await page.setInputFiles('#bankFile', {
        name: 'gehalt.xml', mimeType: 'application/xml',
        buffer: Buffer.from('<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03"><CdtTrfTxInf/></Document>')
      });
      await page.getByText(/enthält Überweisungen, eingestellt ist Lastschrift/).first().waitFor();
      assert.strictEqual(await page.isVisible('#mergeDialog'), false);
    });
  });

  it('vom Import bis zur XML-Datei: Anzahl, Summe und IBANs stimmen', async () => {
    await importList();
    await page.fill('#creditorName', 'Verein');
    await page.fill('#creditorIBAN', IBAN_MAX);
    await page.fill('#creditorId', 'DE98ZZZ09999999999');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#generateBtn')]);
    const xml = fs.readFileSync(await download.path(), 'utf8');
    assert.match(xml, /<NbOfTxs>2<\/NbOfTxs>/);
    assert.match(xml, /<CtrlSum>1279\.56<\/CtrlSum>/);
    assert.match(xml, new RegExp(`<DbtrAcct>\\s*<Id>\\s*<IBAN>${IBAN_EVA}</IBAN>`));
  });
});
