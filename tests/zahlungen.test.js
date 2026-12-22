// Tests fuer zahlungen.js: IBAN-Pruefung, Verwendungszweck fuer alle,
// SEPA-Datei der Bank lesen und Abgleich ueber die IBAN.
const { describe, it } = require('node:test');
const assert = require('node:assert');
const { DOMParser } = require('@xmldom/xmldom');
const SEPA = require('../sepa.min.js');
const Z = require('../zahlungen.js');

describe('Zahlungen: IBAN bereinigen', () => {
  it('entfernt Leerzeichen, geschuetzte und unsichtbare Zeichen', () => {
    assert.strictEqual(Z.cleanIban(' de89 3704 0044​0532 0130 00\t'), 'DE89370400440532013000');
    assert.strictEqual(Z.cleanIban(null), '');
  });
});

describe('Zahlungen: IBAN pruefen', () => {
  const valid = ['DE89370400440532013000', 'DE89 3704 0044 0532 0130 00', 'AT611904300234573201',
    'CH9300762011623852957', 'NL91ABNA0417164300', 'FR1420041010050500013M02606', 'NO9386011117947'];
  for (const iban of valid) {
    it(`${iban} ist gueltig`, () => {
      const s = Z.ibanStatus(iban);
      assert.strictEqual(s.valid, true, s.reason);
      assert.strictEqual(s.reason, '');
    });
  }

  const invalid = [
    ['', /fehlt/],
    ['DE89370400440532013001', /Prüfziffer/],
    ['DE8937040044053201300', /22 Zeichen, diese hat 21/],
    ['DE89-3704-0044', /unzulässige Zeichen/],
    ['8937040044053201300000', /Ländercode/],
    ['US12345678901234567890', /SEPA-Raum/]
  ];
  for (const [iban, reason] of invalid) {
    it(`${JSON.stringify(iban)} ist ungueltig`, () => {
      const s = Z.ibanStatus(iban);
      assert.strictEqual(s.valid, false);
      assert.match(s.reason, reason);
    });
  }

  it('stimmt fuer gueltige IBANs mit der SEPA-Bibliothek ueberein', () => {
    for (const iban of valid) assert.ok(SEPA.validateIBAN(Z.cleanIban(iban)));
  });
});

describe('Zahlungen: Verwendungszweck fuer alle', () => {
  const list = [
    { name: 'Max', remittanceInfo: 'alt' },
    { name: 'Erika', remittanceInfo: '' },
    { name: 'Klaus', remittanceInfo: 'Beitrag 2027' }
  ];

  it('setzt ihn bei allen und zaehlt die Aenderungen', () => {
    const { list: out, changed } = Z.setRemittanceForAll(list, 'Beitrag 2027', false);
    assert.deepStrictEqual(out.map(t => t.remittanceInfo), ['Beitrag 2027', 'Beitrag 2027', 'Beitrag 2027']);
    assert.strictEqual(changed, 2);
    assert.strictEqual(list[0].remittanceInfo, 'alt', 'Eingabe bleibt unveraendert');
  });

  it('nur leere Felder', () => {
    const { list: out, changed } = Z.setRemittanceForAll(list, 'Neu', true);
    assert.deepStrictEqual(out.map(t => t.remittanceInfo), ['alt', 'Neu', 'Beitrag 2027']);
    assert.strictEqual(changed, 1);
  });

  it('{name} setzt den Namen ein', () => {
    const { list: out } = Z.setRemittanceForAll(list, 'Beitrag {name} 2027', false);
    assert.strictEqual(out[1].remittanceInfo, 'Beitrag Erika 2027');
  });

  it('{name} uebernimmt Sonderzeichen wie "$&" unveraendert', () => {
    const { list: out } = Z.setRemittanceForAll([{ name: 'A $& B', remittanceInfo: '' }], 'Beitrag {name}', false);
    assert.strictEqual(out[0].remittanceInfo, 'Beitrag A $& B');
  });
});

// --- SEPA-Dateien ----------------------------------------------------------

function pain008(members) {
  const doc = new SEPA.Document('pain.008.001.02');
  doc.grpHdr.id = 'MSG-1';
  doc.grpHdr.created = new Date('2026-11-01T10:00:00Z');
  doc.grpHdr.initiatorName = 'Verein';
  const info = doc.createPaymentInfo();
  info.collectionDate = new Date('2026-11-15');
  info.creditorName = 'Verein';
  info.creditorIBAN = 'DE89370400440532013000';
  info.creditorId = 'DE98ZZZ09999999999';
  info.sequenceType = 'RCUR';
  info.localInstrumentation = 'CORE';
  for (const m of members) {
    const t = info.createTransaction();
    t.debtorName = m.name;
    t.debtorIBAN = m.iban;
    t.debtorBIC = m.bic || '';
    t.amount = m.amount;
    t.mandateId = m.mandateId;
    t.mandateSignatureDate = new Date(m.date);
    t.remittanceInfo = m.remittanceInfo;
    info.addTransaction(t);
  }
  doc.addPaymentInfo(info);
  return doc.toString();
}

describe('Zahlungen: Bank-Datei lesen', () => {
  it('pain.008 aus der SEPA-Bibliothek', () => {
    const xml = pain008([
      { name: 'Anna Schmidt', iban: 'DE75512108001245126199', bic: 'SOLADEST600', amount: 25, mandateId: 'M-1', date: '2024-03-15', remittanceInfo: 'Beitrag 11/2026' },
      { name: 'Bernd Weber', iban: 'DE27100777770209299700', amount: 30.5, mandateId: 'M-2', date: '2025-02-01', remittanceInfo: 'Beitrag 11/2026' }
    ]);
    const r = Z.parseBankXml(xml, DOMParser);
    assert.strictEqual(r.kind, 'directDebit');
    assert.strictEqual(r.format, 'pain.008.001.02');
    assert.strictEqual(r.entries.length, 2);
    assert.deepStrictEqual(r.entries[0], {
      name: 'Anna Schmidt', iban: 'DE75512108001245126199', bic: 'SOLADEST600', amount: 25,
      remittanceInfo: 'Beitrag 11/2026', mandateId: 'M-1', mandateSignatureDate: '2024-03-15'
    });
    assert.strictEqual(r.entries[1].amount, 30.5);
  });

  it('pain.001.001.09 (Ueberweisung) mit BICFI und NOTPROVIDED', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09"><CstmrCdtTrfInitn><PmtInf>
        <CdtTrfTxInf><PmtId><EndToEndId>NOTPROVIDED</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">1500.00</InstdAmt></Amt>
          <CdtrAgt><FinInstnId><BICFI>SOLADEST600</BICFI></FinInstnId></CdtrAgt><Cdtr><Nm>Horst Richter</Nm></Cdtr>
          <CdtrAcct><Id><IBAN>DE75 5121 0800 1245 1261 99</IBAN></Id></CdtrAcct><RmtInf><Ustrd>Gehalt</Ustrd></RmtInf></CdtTrfTxInf>
        <CdtTrfTxInf><PmtId><EndToEndId>R-7</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">20</InstdAmt></Amt>
          <Cdtr><Nm>Erika</Nm></Cdtr><CdtrAcct><Id><IBAN>DE27100777770209299700</IBAN></Id></CdtrAcct></CdtTrfTxInf>
      </PmtInf></CstmrCdtTrfInitn></Document>`;
    const r = Z.parseBankXml(xml, DOMParser);
    assert.strictEqual(r.kind, 'transfer');
    assert.strictEqual(r.format, 'pain.001.001.09');
    assert.strictEqual(r.entries[0].iban, 'DE75512108001245126199', 'IBAN ohne Leerzeichen');
    assert.strictEqual(r.entries[0].bic, 'SOLADEST600');
    assert.strictEqual(r.entries[0].mandateId, '');
    assert.strictEqual(r.entries[1].mandateId, 'R-7');
    assert.strictEqual(r.entries[1].remittanceInfo, '');
  });

  it('camt.054: Einzelposten eines Lastschrifteinzugs', () => {
    const xml = `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.054.001.08"><BkToCstmrDbtCdtNtfctn><Ntfctn>
      <Ntry><Amt Ccy="EUR">55.50</Amt><CdtDbtInd>CRDT</CdtDbtInd><NtryDtls>
        <TxDtls><Refs><EndToEndId>E1</EndToEndId><MndtId>M-1</MndtId></Refs><Amt Ccy="EUR">25.00</Amt>
          <RltdPties><Dbtr><Pty><Nm>Anna Schmidt</Nm></Pty></Dbtr><DbtrAcct><Id><IBAN>DE75512108001245126199</IBAN></Id></DbtrAcct></RltdPties>
          <RmtInf><Ustrd>Beitrag</Ustrd><Ustrd>11/2026</Ustrd></RmtInf></TxDtls>
        <TxDtls><Refs><MndtId>M-2</MndtId></Refs><Amt Ccy="EUR">30.50</Amt>
          <RltdPties><Dbtr><Nm>Bernd Weber</Nm></Dbtr><DbtrAcct><Id><IBAN>DE27100777770209299700</IBAN></Id></DbtrAcct></RltdPties></TxDtls>
      </NtryDtls></Ntry></Ntfctn></BkToCstmrDbtCdtNtfctn></Document>`;
    const r = Z.parseBankXml(xml, DOMParser);
    assert.strictEqual(r.kind, 'directDebit');
    assert.deepStrictEqual(r.entries.map(e => [e.name, e.iban, e.amount, e.mandateId]), [
      ['Anna Schmidt', 'DE75512108001245126199', 25, 'M-1'],
      ['Bernd Weber', 'DE27100777770209299700', 30.5, 'M-2']
    ]);
    assert.strictEqual(r.entries[0].remittanceInfo, 'Beitrag 11/2026');
  });

  it('lehnt Nicht-XML und Dateien ohne Zahlungen ab', () => {
    const quiet = { onError() {} };
    const Parser = function () { return new DOMParser(quiet); };
    assert.throws(() => Z.parseBankXml('kein xml <<', Parser), /keine gültige XML|keine Zahlungen/);
    assert.throws(() => Z.parseBankXml('<Document xmlns="x"><A/></Document>', DOMParser), /keine Zahlungen/);
  });
});

describe('Zahlungen: Abgleich ueber die IBAN', () => {
  const excel = [
    { name: 'Anna Müller', iban: 'DE75512108001245126199', bic: '', amount: 25, remittanceInfo: 'Beitrag 12/2026', mandateId: 'M-1', mandateSignatureDate: '' },
    { name: 'Bernd Weber', iban: 'DE27 1007 7777 0209 2997 00', bic: '', amount: 35, remittanceInfo: 'Beitrag', mandateId: 'M-2', mandateSignatureDate: '2025-02-01' },
    { name: 'Neu Mitglied', iban: 'DE02120300000000202051', bic: '', amount: 10, remittanceInfo: 'Beitrag', mandateId: 'M-9', mandateSignatureDate: '2026-12-01' }
  ];
  const bank = [
    { name: 'ANNA MUELLER', iban: 'DE75512108001245126199', bic: 'SOLADEST600', amount: 25, remittanceInfo: 'Beitrag 11/2026', mandateId: 'M-1', mandateSignatureDate: '2024-03-15' },
    { name: 'Bernd Weber', iban: 'DE27100777770209299700', bic: 'DEUTDEFF', amount: 35, remittanceInfo: 'Beitrag', mandateId: 'M-2', mandateSignatureDate: '2025-02-01' },
    { name: 'Alt Mitglied', iban: 'DE02100100100006820101', bic: '', amount: 15, remittanceInfo: 'Beitrag', mandateId: 'M-5', mandateSignatureDate: '2020-01-01' }
  ];
  // wie im Browser: SEPA-Umwandlung vor dem Vergleich
  const normalize = v => SEPA.toSepaText(String(v ?? ''), 1000).replace(/\s+/g, ' ').trim().toLowerCase();
  const r = Z.compareByIban(excel, bank, 'directDebit', normalize);

  it('ordnet ueber die IBAN zu, auch mit Leerzeichen', () => {
    assert.deepStrictEqual(r.matched.map(m => [m.excelIndex, m.bankIndex]), [[0, 0], [1, 1]]);
    assert.deepStrictEqual(r.excelOnly.map(x => x.index), [2]);
    assert.deepStrictEqual(r.bankOnly.map(x => x.index), [2]);
  });

  it('Umlaute/Grossschreibung und BIC sind kein Unterschied', () => {
    assert.deepStrictEqual(r.matched[0].diffs, ['remittanceInfo', 'mandateSignatureDate']);
    assert.deepStrictEqual(r.matched[1].diffs, [], 'nur der BIC unterscheidet sich – wird ignoriert');
  });

  it('Betraege werden auf Cent genau verglichen', () => {
    const c = Z.compareByIban([{ iban: 'DE1', amount: 10.001 }], [{ iban: 'DE1', amount: 10 }], 'transfer');
    assert.deepStrictEqual(c.matched[0].diffs, []);
    const d = Z.compareByIban([{ iban: 'DE1', amount: 10.01 }], [{ iban: 'DE1', amount: 10 }], 'transfer');
    assert.deepStrictEqual(d.matched[0].diffs, ['amount']);
  });

  it('doppelte IBANs werden der Reihe nach zugeordnet und gemeldet', () => {
    const c = Z.compareByIban(
      [{ iban: 'DE1', name: 'A' }, { iban: 'DE1', name: 'B' }, { iban: 'DE1', name: 'C' }],
      [{ iban: 'DE1', name: 'A' }, { iban: 'DE1', name: 'B' }], 'transfer');
    assert.deepStrictEqual(c.matched.map(m => m.bankIndex), [0, 1]);
    assert.deepStrictEqual(c.excelOnly.map(x => x.entry.name), ['C']);
    assert.deepStrictEqual(c.duplicateIbans, ['DE1']);
  });

  it('pickVersion uebernimmt eine Version unveraendert – nichts wird gemischt', () => {
    const pair = r.matched[0];
    assert.deepStrictEqual(Z.pickVersion(pair, 'excel'), excel[0]);
    assert.deepStrictEqual(Z.pickVersion(pair, 'bank'), bank[0]);
    assert.notStrictEqual(Z.pickVersion(pair, 'bank'), bank[0], 'Kopie, nicht dasselbe Objekt');
  });

  it('ein fehlendes Mandatsdatum in der Bank-Datei (camt) ist kein Unterschied', () => {
    const own = { name: 'Anna', iban: 'DE75512108001245126199', amount: 25, mandateId: 'M-1', mandateSignatureDate: '2024-01-01' };
    const r = Z.compareByIban([own], [{ ...own, mandateSignatureDate: '' }], 'directDebit');
    assert.deepStrictEqual(r.matched[0].diffs, []);
  });

  it('ein abweichendes oder nur in der Bank-Datei vorhandenes Mandatsdatum bleibt ein Unterschied', () => {
    const bank = { name: 'Anna', iban: 'DE75512108001245126199', amount: 25, mandateId: 'M-1', mandateSignatureDate: '2024-01-01' };
    for (const date of ['2023-05-05', '']) {
      const r = Z.compareByIban([{ ...bank, mandateSignatureDate: date }], [bank], 'directDebit');
      assert.deepStrictEqual(r.matched[0].diffs, ['mandateSignatureDate']);
    }
  });
});

describe('Zahlungen: Unterschiede hervorheben', () => {
  it('trennt gemeinsamen Anfang und gemeinsames Ende ab', () => {
    assert.deepStrictEqual(Z.diffParts('Beitrag 12/2026', 'Beitrag 11/2026'),
      { prefix: 'Beitrag 1', a: '2', b: '1', suffix: '/2026' });
    assert.deepStrictEqual(Z.diffParts('Max', 'Max Mustermann'),
      { prefix: 'Max', a: '', b: ' Mustermann', suffix: '' });
    assert.deepStrictEqual(Z.diffParts('gleich', 'gleich'),
      { prefix: 'gleich', a: '', b: '', suffix: '' });
  });
});

describe('Zahlungen: mehrere Bank-Dateien', () => {
  const a = { kind: 'directDebit', format: 'pain.008.001.02', entries: [{ iban: 'DE1', name: 'A' }] };
  const b = { kind: 'directDebit', format: 'pain.008.001.08', entries: [{ iban: 'DE2', name: 'B' }, { iban: 'DE3', name: 'C' }] };

  it('fuehrt Eintraege zusammen und merkt sich die Datei', () => {
    const c = Z.combineBankFiles([{ name: 'teil1.xml', text: 'x', parsed: a }, { name: 'teil2.xml', text: 'y', parsed: b }]);
    assert.strictEqual(c.kind, 'directDebit');
    assert.deepStrictEqual(c.entries.map(e => [e.name, e.source]), [['A', 'teil1.xml'], ['B', 'teil2.xml'], ['C', 'teil2.xml']]);
    assert.deepStrictEqual(c.formats, ['pain.008.001.02', 'pain.008.001.08']);
    assert.deepStrictEqual(c.files, ['teil1.xml', 'teil2.xml']);
  });

  it('ueberspringt dieselbe Datei, wenn sie doppelt gewaehlt wurde', () => {
    const c = Z.combineBankFiles([{ name: 'teil1.xml', text: 'x', parsed: a }, { name: 'kopie.xml', text: 'x', parsed: a }]);
    assert.strictEqual(c.entries.length, 1);
    assert.deepStrictEqual(c.skipped, ['kopie.xml']);
  });

  it('lehnt gemischte Zahlungsarten ab', () => {
    const t = { kind: 'transfer', format: 'pain.001.001.09', entries: [] };
    assert.throws(() => Z.combineBankFiles([{ name: 'a', text: '1', parsed: a }, { name: 'b', text: '2', parsed: t }]), /unterschiedliche Zahlungsarten/);
  });

  it('pickVersion laesst die Herkunftsangabe weg', () => {
    const pair = { excel: { iban: 'DE1', name: 'A' }, bank: { iban: 'DE1', name: 'A2', source: 'teil1.xml' } };
    assert.deepStrictEqual(Z.pickVersion(pair, 'bank'), { iban: 'DE1', name: 'A2' });
  });
});

describe('Zahlungen: einzelne Angaben uebernehmen', () => {
  const pair = {
    excel: { name: 'Bernd Weber', iban: 'DE1', bic: '', amount: 40, remittanceInfo: 'Beitrag 12/2026', mandateId: 'M-002' },
    bank: { name: 'BERND WEBER', iban: 'DE1', bic: 'DEUTDEFF', amount: 35, remittanceInfo: 'Beitrag 11/2026', mandateId: 'M-002-ALT', source: 'teil1.xml' }
  };

  it('nimmt nur die gewaehlten Angaben aus der Bank-Datei', () => {
    const m = Z.mergeFields(pair, { amount: 'bank', remittanceInfo: 'excel', mandateId: 'bank' });
    assert.deepStrictEqual(m, { name: 'Bernd Weber', iban: 'DE1', bic: '', amount: 35, remittanceInfo: 'Beitrag 12/2026', mandateId: 'M-002-ALT' });
  });

  it('alles Liste ergibt die Liste, BIC und gleiche Angaben bleiben aus der Liste', () => {
    assert.deepStrictEqual(Z.mergeFields(pair, { amount: 'excel' }), pair.excel);
  });

  it('erkennt ganze Version oder gemischt', () => {
    assert.strictEqual(Z.choiceSide({ a: 'bank', b: 'bank' }), 'bank');
    assert.strictEqual(Z.choiceSide({ a: 'excel' }), 'excel');
    assert.strictEqual(Z.choiceSide({ a: 'bank', b: 'excel' }), 'mixed');
    assert.strictEqual(Z.choiceSide({}), 'excel');
  });
});

describe('Zahlungen: doppelte Eintraege aus mehreren Bank-Dateien', () => {
  const anna = { iban: 'DE75512108001245126199', name: 'Anna Mueller', bic: '', amount: 25, remittanceInfo: 'Beitrag 11/2026', mandateId: 'M-1', mandateSignatureDate: '2024-03-15' };
  const bernd = { iban: 'DE27100777770209299700', name: 'Bernd Weber', bic: 'DEUTDEFF', amount: 35, remittanceInfo: 'Beitrag 11/2026', mandateId: 'M-2', mandateSignatureDate: '2025-02-01' };
  const dd = entries => ({ kind: 'directDebit', format: 'pain.008.001.02', entries });

  it('entfernt doppelte Eintraege ueber Dateien hinweg und nennt alle Quellen', () => {
    const c = Z.combineBankFiles([
      { name: 'gesamt.xml', text: '1', parsed: dd([anna, bernd]) },
      { name: 'teil1.xml', text: '2', parsed: dd([{ ...anna, iban: 'DE75 5121 0800 1245 1261 99', name: 'ANNA  MUELLER', bic: 'SOLADEST600' }]) }
    ]);
    assert.strictEqual(c.entries.length, 2);
    assert.strictEqual(c.duplicatesRemoved, 1);
    assert.strictEqual(c.entries[0].source, 'gesamt.xml, teil1.xml');
    assert.strictEqual(c.entries[0].bic, 'SOLADEST600', 'bekannter BIC wird ergaenzt');
  });

  it('entfernt doppelte Eintraege innerhalb einer Datei', () => {
    const c = Z.combineBankFiles([{ name: 'a.xml', text: '1', parsed: dd([anna, anna, bernd]) }]);
    assert.strictEqual(c.entries.length, 2);
    assert.strictEqual(c.duplicatesRemoved, 1);
    assert.strictEqual(c.entries[0].source, 'a.xml');
  });

  it('gleiche IBAN mit anderen Angaben ist kein doppelter Eintrag', () => {
    const c = Z.combineBankFiles([
      { name: 'nov.xml', text: '1', parsed: dd([anna]) },
      { name: 'okt.xml', text: '2', parsed: dd([{ ...anna, remittanceInfo: 'Beitrag 10/2026' }]) }
    ]);
    assert.strictEqual(c.entries.length, 2);
    assert.strictEqual(c.duplicatesRemoved, 0);
  });

  it('nutzt die uebergebene Normalisierung (Umlaute wie die Bank)', () => {
    const norm = v => SEPA.toSepaText(String(v ?? ''), 1000).replace(/\s+/g, ' ').trim().toLowerCase();
    const c = Z.combineBankFiles([
      { name: 'a', text: '1', parsed: dd([anna]) },
      { name: 'b', text: '2', parsed: dd([{ ...anna, name: 'Anna Müller' }]) }
    ], norm);
    assert.strictEqual(c.duplicatesRemoved, 1);
  });
});
