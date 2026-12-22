// Tests fuer excel-mapping.js: Bereichsauswahl und Spaltenzuordnung beim
// Excel-Import. Die Arbeitsblaetter werden mit SheetJS erzeugt, so wie sie
// auch im Browser ankommen.
const { describe, it } = require('node:test');
const assert = require('node:assert');
const XLSX = require('../vendor/xlsx-0.18.5.full.min.js');
const M = require('../excel-mapping.js');

const DD = M.FIELDS.directDebit;
const TR = M.FIELDS.transfer;

/** Arbeitsblatt aus Zeilen; origin verschiebt den Anfang (z. B. "C4") */
function sheet(rows, origin) {
  const ws = XLSX.utils.aoa_to_sheet(rows, origin ? { origin } : undefined);
  // Zellen ohne Inhalt (null) schreibt aoa_to_sheet nicht – wie in Excel
  return ws;
}

function pipeline(rows, fields, origin) {
  const grid = M.readGrid(sheet(rows, origin));
  const range = M.detectRange(grid, fields);
  const columns = M.columnsOf(grid, range);
  const mapping = M.guessMapping(columns, fields);
  return { grid, range, columns, mapping, records: M.buildRecords(grid, range, mapping) };
}

describe('Excel-Mapping: Spaltenbuchstaben', () => {
  it('rechnet Buchstaben und Indizes um', () => {
    for (const [i, n] of [[0, 'A'], [25, 'Z'], [26, 'AA'], [51, 'AZ'], [52, 'BA'], [701, 'ZZ'], [702, 'AAA']]) {
      assert.strictEqual(M.colName(i), n);
      assert.strictEqual(M.colIndex(n), i);
    }
    assert.strictEqual(M.colIndex('a'), 0);
    assert.strictEqual(M.colIndex('1'), -1);
  });
});

describe('Excel-Mapping: Raster lesen', () => {
  it('beginnt bei A1 und endet an der letzten gefuellten Zelle', () => {
    const grid = M.readGrid(sheet([['x', 'y']], 'C4'));
    assert.strictEqual(grid.rows, 4);
    assert.strictEqual(grid.cols, 4);
    assert.strictEqual(grid.cells[3][2].v, 'x');
    assert.strictEqual(grid.cells[0][0], null);
  });

  it('ignoriert ein zu grosses !ref', () => {
    const ws = sheet([['Name', 'IBAN'], ['A', 'DE89370400440532013000']]);
    ws['!ref'] = 'A1:XFD1048576';
    const grid = M.readGrid(ws);
    assert.strictEqual(grid.rows, 2);
    assert.strictEqual(grid.cols, 2);
  });

  it('leeres Blatt ergibt ein leeres Raster', () => {
    const grid = M.readGrid({ '!ref': 'A1' });
    assert.strictEqual(grid.rows, 0);
    assert.strictEqual(M.detectRange(grid, DD), null);
  });
});

describe('Excel-Mapping: Bereich erkennen', () => {
  it('Vorlage: Ueberschriften in Zeile 1', () => {
    const { range } = pipeline([
      ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Mandatsreferenz', 'Mandatsdatum'],
      ['Max', 'DE89370400440532013000', '', 10, 'Beitrag', 'M1', '2025-01-01']
    ], DD);
    assert.deepStrictEqual(range, { r0: 0, r1: 1, c0: 0, c1: 6, header: true });
  });

  it('Tabelle mit Titel darueber und Versatz', () => {
    const grid = M.readGrid(sheet([
      ['Mitgliedsbeiträge 2026'],
      [],
      ['Kontoinhaber', 'IBAN', 'Betrag in EUR'],
      ['Max', 'DE89370400440532013000', 10],
      ['Erika', 'DE02120300000000202051', 20]
    ], 'B2'));
    const range = M.detectRange(grid, TR);
    assert.strictEqual(M.rangeLabel(range), 'B4:D6');
    assert.strictEqual(range.header, true);
  });

  it('laesst eine Summenzeile am Ende weg', () => {
    const { range } = pipeline([
      ['Name', 'IBAN', 'Betrag'],
      ['Max', 'DE89370400440532013000', 10],
      ['Erika', 'DE02120300000000202051', 20],
      [],
      ['Summe', '', 30]
    ], TR);
    assert.strictEqual(M.rangeLabel(range), 'A1:C3');
  });

  it('ohne Ueberschriften: erste Datenzeile ist keine Ueberschrift', () => {
    const { range } = pipeline([
      ['Max', 'DE89370400440532013000', 10],
      ['Erika', 'DE02120300000000202051', 20]
    ], TR);
    assert.strictEqual(range.header, false);
    assert.strictEqual(range.r0, 0);
  });

  it('normalizeRange ordnet und begrenzt', () => {
    const grid = M.readGrid(sheet([['a', 'b'], ['c', 'd']]));
    assert.deepStrictEqual(M.normalizeRange(grid, { r0: 5, r1: -2, c0: 1, c1: 0, header: 1 }),
      { r0: 0, r1: 1, c0: 0, c1: 1, header: true });
  });
});

describe('Excel-Mapping: Spalten zuordnen', () => {
  it('ordnet die Vorlage vollstaendig zu (Lastschrift)', () => {
    const { mapping } = pipeline([
      ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Mandatsreferenz', 'Mandatsdatum'],
      ['Max', 'DE89370400440532013000', '', 10, 'x', 'M1', '2025-01-01']
    ], DD);
    assert.deepStrictEqual(mapping, {
      name: 0, iban: 1, bic: 2, amount: 3, remittanceInfo: 4, mandateId: 5, mandateSignatureDate: 6,
      firstName: null, lastName: null
    });
  });

  it('erkennt abweichende Ueberschriften und Reihenfolge', () => {
    const { mapping } = pipeline([
      ['Betrag (€)', 'Zahlungsempfänger', 'IBAN-Nr.', 'Referenz'],
      [5, 'Max', 'DE89370400440532013000', 'R1']
    ], TR);
    assert.strictEqual(mapping.amount, 0);
    assert.strictEqual(mapping.name, 1);
    assert.strictEqual(mapping.iban, 2);
    assert.strictEqual(mapping.mandateId, 3);
    assert.strictEqual(mapping.bic, null);
  });

  it('erkennt "Unterschrieben am" als Mandatsdatum', () => {
    const { mapping } = pipeline([
      ['Kontoinhaber', 'IBAN', 'Betrag', 'Mandat', 'Unterschrieben am'],
      ['Max', 'DE89370400440532013000', 1, 'M1', '15.03.2024']
    ], DD);
    assert.strictEqual(mapping.mandateId, 3);
    assert.strictEqual(mapping.mandateSignatureDate, 4);
  });

  it('erkennt "Beitrag" und "Mitgliedsbeitrag (€)" als Betrag', () => {
    for (const h of ['Beitrag', 'Mitgliedsbeitrag (€)', 'Jahresbeitrag']) {
      const { mapping } = pipeline([['Name', 'IBAN', h], ['Max', 'DE89370400440532013000', 10]], DD);
      assert.strictEqual(mapping.amount, 2, h);
    }
  });

  it('Mandatsdatum wird nicht als Mandatsreferenz erkannt', () => {
    const { mapping } = pipeline([
      ['Name', 'IBAN', 'Betrag', 'Mandatsdatum', 'Mandat'],
      ['Max', 'DE89370400440532013000', 1, '2025-01-01', 'M1']
    ], DD);
    assert.strictEqual(mapping.mandateSignatureDate, 3);
    assert.strictEqual(mapping.mandateId, 4);
  });

  it('erkennt IBAN und BIC am Inhalt, wenn Ueberschriften fehlen', () => {
    const { mapping } = pipeline([
      ['Max', 'DE89 3704 0044 0532 0130 00', 'COBADEFFXXX', 10],
      ['Erika', 'DE02120300000000202051', 'BYLADEM1001', 20]
    ], TR);
    assert.strictEqual(mapping.iban, 1);
    assert.strictEqual(mapping.bic, 2);
    assert.strictEqual(mapping.name, null);
  });

  it('jede Spalte wird hoechstens einmal vorgeschlagen', () => {
    const { mapping } = pipeline([['Name', 'IBAN', 'Betrag'], ['a', 'DE89370400440532013000', 1]], TR);
    const used = Object.values(mapping).filter(v => v !== null);
    assert.strictEqual(new Set(used).size, used.length);
  });
});

describe('Excel-Mapping: Betraege lesen', () => {
  const cases = [
    [12.5, 12.5], ['45,00', 45], ['1.234,56', 1234.56], ['1,234.56', 1234.56],
    ['1.234.567', 1234567], ['12.50', 12.5], [' 99,9 € ', 99.9], ['EUR 7', 7],
    ['1 234,56', 1234.56], ['-3,10', -3.1],
    // Ein Punkt mit genau drei Ziffern dahinter ist ein Tausenderpunkt:
    // SEPA-Betraege haben hoechstens zwei Nachkommastellen.
    ['1.234', 1234], ['12.500 €', 12500], ['0.125', 0.125], ['1.5', 1.5]
  ];
  for (const [input, expected] of cases) {
    it(`${JSON.stringify(input)} -> ${expected}`, () => {
      assert.strictEqual(M.parseAmount(input), expected);
    });
  }
  for (const bad of ['', 'abc', '1,2,3', '12.3.4', null, undefined, '10 Stück']) {
    it(`${JSON.stringify(bad)} ist nicht lesbar`, () => {
      assert.ok(Number.isNaN(M.parseAmount(bad)));
    });
  }
});

describe('Excel-Mapping: Zeilen uebernehmen', () => {
  it('liefert Rohwerte mit echter Excel-Zeilennummer und ueberspringt leere Zeilen', () => {
    const grid = M.readGrid(sheet([
      ['Name', 'IBAN', 'Betrag'],
      ['Max', 'DE89370400440532013000', 10],
      [],
      ['Erika', 'DE02120300000000202051', '20,50']
    ], 'A3'));
    const range = M.detectRange(grid, TR);
    const columns = M.columnsOf(grid, range);
    const mapping = M.guessMapping(columns, TR);
    const records = M.buildRecords(grid, range, mapping);
    assert.deepStrictEqual(records.map(r => r.excelRow), [4, 6]);
    assert.strictEqual(records[1].values.amount, '20,50');
    assert.strictEqual(records[0].values.name, 'Max');
  });

  it('nur der markierte Bereich wird gelesen (Summenzeile ausgeschlossen)', () => {
    const grid = M.readGrid(sheet([
      ['Name', 'IBAN', 'Betrag'],
      ['Max', 'DE89370400440532013000', 10],
      ['Erika', 'DE02120300000000202051', 20],
      ['Summe', '', 30]
    ]));
    const range = { r0: 0, r1: 2, c0: 0, c1: 2, header: true };
    const mapping = M.guessMapping(M.columnsOf(grid, range), TR);
    assert.deepStrictEqual(M.buildRecords(grid, range, mapping).map(r => r.values.name), ['Max', 'Erika']);
  });

  it('ohne Ueberschrift zaehlt auch die erste Zeile', () => {
    const grid = M.readGrid(sheet([['Max', 'DE89370400440532013000', 10]]));
    const range = { r0: 0, r1: 0, c0: 0, c1: 2, header: false };
    const records = M.buildRecords(grid, range, { name: 0, iban: 1, amount: 2, bic: null });
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].excelRow, 1);
    assert.ok(!('bic' in records[0].values));
  });
});

describe('Excel-Mapping: Zeilen ohne IBAN auslassen', () => {
  const rows = [
    ['Name', 'IBAN', 'Betrag'],
    ['Max', 'DE89370400440532013000', 10],
    ['Bar bezahlt', '', 15],
    ['Erika', 'DE02120300000000202051', 20],
    ['Nur Leerzeichen', '   ', 5]
  ];

  it('ohne Haekchen bleiben alle Zeilen erhalten', () => {
    const { records } = pipeline(rows, TR);
    const { kept, skipped } = M.filterRecords(records, { skipWithoutIban: false });
    assert.strictEqual(kept.length, 4);
    assert.strictEqual(skipped.length, 0);
  });

  it('mit Haekchen fallen Zeilen ohne IBAN weg', () => {
    const { records } = pipeline(rows, TR);
    const { kept, skipped } = M.filterRecords(records, { skipWithoutIban: true });
    assert.deepStrictEqual(kept.map(r => r.values.name), ['Max', 'Erika']);
    assert.deepStrictEqual(skipped.map(r => r.excelRow), [3, 5]);
  });

  it('ohne zugeordnete IBAN-Spalte werden alle Zeilen ausgelassen', () => {
    const grid = M.readGrid(sheet(rows));
    const range = M.detectRange(grid, TR);
    const records = M.buildRecords(grid, range, { name: 0, amount: 2, iban: null });
    assert.strictEqual(M.filterRecords(records, { skipWithoutIban: true }).kept.length, 0);
  });
});

describe('Excel-Mapping: Name aus Vor- und Nachname', () => {
  const run = (rows, order) => {
    const grid = M.readGrid(sheet(rows));
    const range = M.detectRange(grid, TR);
    const mapping = M.guessMapping(M.columnsOf(grid, range), TR);
    return { mapping, records: M.buildRecords(grid, range, mapping, { nameOrder: order }) };
  };

  it('Vorname + Nachname werden erkannt und zusammengesetzt', () => {
    const { mapping, records } = run([['Vorname', 'Nachname', 'IBAN', 'Betrag'], ['Max', 'Mustermann', 'DE89370400440532013000', 1]]);
    assert.strictEqual(mapping.name, null);
    assert.strictEqual(mapping.firstName, 0);
    assert.strictEqual(mapping.lastName, 1);
    assert.strictEqual(records[0].values.name, 'Max Mustermann');
    assert.ok(!('firstName' in records[0].values));
  });

  it('Reihenfolge "Nachname, Vorname"', () => {
    const { records } = run([['Vorname', 'Nachname', 'IBAN'], ['Max', 'Mustermann', 'DE89370400440532013000']], 'last-first');
    assert.strictEqual(records[0].values.name, 'Mustermann, Max');
  });

  it('"Name" + "Vorname": Name ist der Nachname', () => {
    const { mapping, records } = run([['Name', 'Vorname', 'IBAN'], ['Mustermann', 'Max', 'DE89370400440532013000']]);
    assert.strictEqual(mapping.lastName, 0);
    assert.strictEqual(mapping.firstName, 1);
    assert.strictEqual(records[0].values.name, 'Max Mustermann');
  });

  it('nur "Name": eine Spalte', () => {
    const { mapping } = run([['Name', 'IBAN'], ['Max Mustermann', 'DE89370400440532013000']]);
    assert.strictEqual(mapping.name, 0);
    assert.strictEqual(M.usesNameParts(mapping), false);
  });

  it('fehlender Vorname (z. B. Firma): Nachname allein', () => {
    const { records } = run([['Vorname', 'Nachname', 'IBAN'], ['', 'Muster GmbH', 'DE89370400440532013000']]);
    assert.strictEqual(records[0].values.name, 'Muster GmbH');
  });

  it('joinName', () => {
    assert.strictEqual(M.joinName(' Max ', 'Muster', 'first-last'), 'Max Muster');
    assert.strictEqual(M.joinName('Max', '', 'last-first'), 'Max');
    assert.strictEqual(M.joinName(undefined, undefined), '');
  });
});
