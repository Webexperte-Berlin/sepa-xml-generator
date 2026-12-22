/**
 * excel-mapping.js – Bereichsauswahl und Spaltenzuordnung fuer den Excel-Import
 *
 * Reine Logik ohne DOM und ohne SheetJS-Aufrufe, damit die Tests sie direkt
 * laden koennen. Die Oberflaeche dazu steht in sepa-generator.js
 * (Abschnitt "Excel-Import: Bereich und Spalten").
 *
 * Ablauf:
 *   readGrid(sheet)            Arbeitsblatt -> Zellraster ab A1
 *   detectRange(grid, fields)  Vorschlag: Bereich und ob Zeile 1 Ueberschriften hat
 *   columnsOf(grid, range)     Spalten des Bereichs mit Ueberschrift und Beispielwert
 *   guessMapping(cols, fields) Vorschlag: welche Spalte zu welcher Angabe gehoert
 *   buildRecords(...)          Zeilen des Bereichs -> Rohwerte je Angabe
 *   parseAmount(value)         Betrag aus Zahl oder Text ("1.234,56 €")
 *
 * UMD-Modul: Im Browser als window.ExcelMapping, in Node.js als exports.
 *
 * @file excel-mapping.js
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ExcelMapping = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Angaben, die einer Spalte zugeordnet werden koennen. aliases sind
     * normalisierte Ueberschriften (siehe normalizeKey); "prefix" erlaubt
     * zusaetzlich Ueberschriften, die so beginnen ("Betrag in EUR").
     */
    const COMMON_FIELDS = {
        name: {
            key: 'name', label: 'Name', required: true,
            aliases: ['name', 'kontoinhaber', 'inhaber', 'empfänger', 'zahlungsempfänger',
                'zahlungspflichtiger', 'mitglied', 'kunde', 'accountholder', 'debtor', 'creditor'],
            prefix: ['name', 'kontoinhaber']
        },
        iban: {
            key: 'iban', label: 'IBAN', required: true,
            aliases: ['iban', 'ibannr', 'ibannummer'],
            prefix: ['iban']
        },
        bic: {
            key: 'bic', label: 'BIC', required: false,
            aliases: ['bic', 'bicswift', 'swift', 'swiftbic', 'swiftcode'],
            prefix: ['bic']
        },
        amount: {
            key: 'amount', label: 'Betrag', required: true,
            aliases: ['betrag', 'amount', 'euro', 'eur', 'summe', 'beitrag', 'mitgliedsbeitrag',
                'jahresbeitrag', 'monatsbeitrag', 'zahlbetrag', 'gehalt', 'lohn'],
            prefix: ['betrag', 'amount', 'beitrag', 'mitgliedsbeitrag']
        },
        remittanceInfo: {
            key: 'remittanceInfo', label: 'Verwendungszweck', required: false,
            aliases: ['verwendungszweck', 'purpose', 'zweck', 'verwendung', 'buchungstext',
                'betreff', 'remittanceinfo'],
            prefix: ['verwendungszweck']
        }
    };

    const FIELDS = {
        directDebit: [
            COMMON_FIELDS.name, COMMON_FIELDS.iban, COMMON_FIELDS.bic, COMMON_FIELDS.amount,
            COMMON_FIELDS.remittanceInfo,
            {
                key: 'mandateId', label: 'Mandatsreferenz', required: true,
                aliases: ['mandatsreferenz', 'mandateid', 'mandat', 'mandatsnr', 'mandatsnummer',
                    'mandatreferenz', 'mandatsref'],
                prefix: ['mandatsref', 'mandatref']
            },
            {
                key: 'mandateSignatureDate', label: 'Mandatsdatum', required: false,
                aliases: ['mandatsdatum', 'mandatedate', 'datummandat', 'unterschriftsdatum',
                    'mandatvom', 'mandatsdatumunterschrift', 'unterschriebenam', 'unterschrift',
                    'datumunterschrift', 'signaturedate'],
                prefix: ['mandatsdatum', 'unterschrieben', 'unterschrift']
            }
        ],
        transfer: [
            COMMON_FIELDS.name, COMMON_FIELDS.iban, COMMON_FIELDS.bic, COMMON_FIELDS.amount,
            COMMON_FIELDS.remittanceInfo,
            {
                key: 'mandateId', label: 'Referenz', required: false,
                aliases: ['referenz', 'reference', 'endtoendid', 'e2eid', 'kundenreferenz'],
                prefix: ['referenz', 'reference']
            }
        ]
    };

    /**
     * Teile des Namens, wenn er in zwei Spalten steht. Sie werden nicht als
     * eigene Angaben gelistet, sondern beim Lesen zu "name" zusammengesetzt
     * (buildRecords).
     */
    const NAME_PARTS = [
        {
            key: 'firstName', label: 'Vorname', required: false,
            aliases: ['vorname', 'vornamen', 'firstname', 'givenname', 'rufname'],
            prefix: ['vorname', 'firstname']
        },
        {
            key: 'lastName', label: 'Nachname', required: false,
            aliases: ['nachname', 'familienname', 'zuname', 'lastname', 'surname', 'familyname'],
            prefix: ['nachname', 'familienname', 'lastname']
        }
    ];

    /** Ueberschrift vergleichbar machen: klein, ohne Leer- und Sonderzeichen */
    function normalizeKey(text) {
        return String(text === null || text === undefined ? '' : text)
            .toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
    }

    /** 0 -> "A", 25 -> "Z", 26 -> "AA" */
    function colName(index) {
        let name = '';
        let n = index + 1;
        while (n > 0) {
            const rest = (n - 1) % 26;
            name = String.fromCharCode(65 + rest) + name;
            n = Math.floor((n - 1) / 26);
        }
        return name;
    }

    /** "A" -> 0, "AA" -> 26; -1 bei ungueltiger Angabe */
    function colIndex(name) {
        const s = String(name || '').trim().toUpperCase();
        if (!/^[A-Z]{1,3}$/.test(s)) return -1;
        let n = 0;
        for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64);
        return n - 1;
    }

    function isEmpty(cell) {
        return !cell || cell.v === null || cell.v === undefined || String(cell.v).trim() === '';
    }

    /** Anzeigetext einer Zelle: formatierter Text aus Excel, sonst der Rohwert */
    function cellText(cell) {
        if (isEmpty(cell)) return '';
        return cell.w !== undefined && cell.w !== null ? String(cell.w) : String(cell.v);
    }

    /**
     * Liest ein SheetJS-Arbeitsblatt in ein Raster ab A1 bis zur letzten
     * gefuellten Zelle. Massgeblich sind die tatsaechlich belegten Zellen,
     * nicht "!ref" – das reicht bei formatierten Blaettern oft bis Zeile
     * 1.048.576.
     *
     * @param {Object} sheet - SheetJS-Arbeitsblatt (Zellen unter "A1", "B2" ...)
     * @returns {{cells: Array<Array<{v:*, w:string}|null>>, rows: number, cols: number}}
     */
    function readGrid(sheet) {
        const found = [];
        let rows = 0;
        let cols = 0;
        Object.keys(sheet || {}).forEach(address => {
            if (address[0] === '!') return;
            const m = /^([A-Z]+)(\d+)$/.exec(address);
            if (!m) return;
            const cell = sheet[address];
            if (!cell || cell.t === 'z' || isEmpty(cell)) return;
            const r = parseInt(m[2], 10) - 1;
            const c = colIndex(m[1]);
            if (r < 0 || c < 0) return;
            found.push([r, c, { v: cell.v, w: cell.w }]);
            rows = Math.max(rows, r + 1);
            cols = Math.max(cols, c + 1);
        });
        const cells = Array.from({ length: rows }, () => new Array(cols).fill(null));
        found.forEach(([r, c, cell]) => { cells[r][c] = cell; });
        return { cells, rows, cols };
    }

    /** Bereich auf das Raster begrenzen und Anfang/Ende ordnen */
    function normalizeRange(grid, range) {
        const clamp = (n, max) => Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0));
        let r0 = clamp(range.r0, grid.rows - 1);
        let r1 = clamp(range.r1, grid.rows - 1);
        let c0 = clamp(range.c0, grid.cols - 1);
        let c1 = clamp(range.c1, grid.cols - 1);
        if (r0 > r1) [r0, r1] = [r1, r0];
        if (c0 > c1) [c0, c1] = [c1, c0];
        return { r0, r1, c0, c1, header: Boolean(range.header) };
    }

    /** Excel-Schreibweise eines Bereichs, z. B. "B3:G45" */
    function rangeLabel(range) {
        return `${colName(range.c0)}${range.r0 + 1}:${colName(range.c1)}${range.r1 + 1}`;
    }

    /** Wie viele Zellen einer Zeile passen zu bekannten Ueberschriften? */
    function headerScore(grid, r, fields) {
        let score = 0;
        for (let c = 0; c < grid.cols; c++) {
            const key = normalizeKey(cellText(grid.cells[r][c]));
            if (key && fields.concat(NAME_PARTS).some(f => matchScore(key, f) > 0)) score++;
        }
        return score;
    }

    /**
     * Schlaegt einen Bereich vor. Gibt es eine Zeile mit mindestens zwei
     * bekannten Ueberschriften (Name, IBAN, Betrag ...), beginnt der Bereich
     * dort; sonst bei der ersten gefuellten Zeile. Die Spalten reichen von
     * der ersten bis zur letzten gefuellten Spalte ab dieser Zeile.
     */
    function detectRange(grid, fields) {
        if (!grid.rows || !grid.cols) return null;

        let headerRow = -1;
        let best = 1;
        for (let r = 0; r < Math.min(grid.rows, 50); r++) {
            const score = headerScore(grid, r, fields);
            if (score > best) { best = score; headerRow = r; }
        }

        let r0 = headerRow;
        if (r0 < 0) {
            r0 = grid.cells.findIndex(row => row.some(cell => !isEmpty(cell)));
            if (r0 < 0) return null;
        }

        let c0 = grid.cols;
        let c1 = -1;
        for (let r = r0; r < grid.rows; r++) {
            for (let c = 0; c < grid.cols; c++) {
                if (!isEmpty(grid.cells[r][c])) {
                    c0 = Math.min(c0, c);
                    c1 = Math.max(c1, c);
                }
            }
        }

        let r1 = grid.rows - 1;
        const skipBlank = () => {
            while (r1 > r0 && grid.cells[r1].slice(c0, c1 + 1).every(isEmpty)) r1--;
        };
        skipBlank();
        // Eine Summenzeile am Ende ("Summe", "Gesamt", "Total") gehoert nicht
        // zu den Zahlungen, ebenso die Leerzeilen davor.
        if (r1 > r0 + 1 && isTotalRow(grid.cells[r1].slice(c0, c1 + 1))) {
            r1--;
            skipBlank();
        }

        // Ohne erkannte Ueberschriften: Zeile 1 des Bereichs gilt als
        // Ueberschrift, wenn sie nur Text enthaelt und darunter etwas folgt.
        let header = headerRow >= 0;
        if (!header && r1 > r0) {
            const first = grid.cells[r0].slice(c0, c1 + 1).filter(cell => !isEmpty(cell));
            const textOnly = first.every(cell => typeof cell.v === 'string' && !/^[\d\s.,€-]+$/.test(cell.v));
            header = first.length > 0 && textOnly && !first.some(cell => looksLikeIban(cell.v));
        }

        return { r0, r1, c0, c1, header };
    }

    /** Zeile, deren erster Text "Summe", "Gesamt" o. ae. lautet */
    function isTotalRow(cells) {
        const first = cells.find(cell => !isEmpty(cell) && typeof cell.v === 'string');
        return Boolean(first) && /^\s*(summe|gesamt|gesamtsumme|total|sum|insgesamt)\b/i.test(first.v);
    }

    /**
     * Spalten eines Bereichs mit Ueberschrift (falls vorhanden) und dem
     * ersten nicht leeren Wert als Beispiel.
     */
    function columnsOf(grid, range) {
        const cols = [];
        const firstData = range.header ? range.r0 + 1 : range.r0;
        for (let c = range.c0; c <= range.c1; c++) {
            const header = range.header ? cellText(grid.cells[range.r0][c]).trim() : '';
            let sample = '';
            const values = [];
            for (let r = firstData; r <= range.r1; r++) {
                const cell = grid.cells[r][c];
                if (isEmpty(cell)) continue;
                if (!sample) sample = cellText(cell).trim();
                if (values.length < 20) values.push(cell.v);
            }
            cols.push({ index: c, letter: colName(c), header, sample, values });
        }
        return cols;
    }

    /** 2 = Ueberschrift passt genau, 1 = beginnt passend, 0 = passt nicht */
    function matchScore(key, field) {
        if (!key) return 0;
        if (field.aliases.includes(key)) return 2;
        if ((field.prefix || []).some(p => key.startsWith(p))) return 1;
        return 0;
    }

    function looksLikeIban(value) {
        return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(String(value || '').replace(/\s/g, '').toUpperCase());
    }

    function looksLikeBic(value) {
        return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(String(value || '').trim().toUpperCase());
    }

    /**
     * Schlaegt die Zuordnung vor: zuerst nach Ueberschrift (genaue Treffer
     * vor Praefix-Treffern, jede Spalte hoechstens einmal), danach fuer IBAN
     * und BIC nach dem Inhalt, falls es keine passende Ueberschrift gab.
     *
     * @returns {Object<string, number|null>} Feldschluessel -> Spaltenindex
     */
    function guessMapping(columns, fields) {
        const mapping = {};
        const all = fields.concat(NAME_PARTS);
        all.forEach(f => { mapping[f.key] = null; });
        const used = new Set();

        const candidates = [];
        all.forEach(f => columns.forEach(col => {
            const score = matchScore(normalizeKey(col.header), f);
            if (score > 0) candidates.push({ field: f.key, col: col.index, score });
        }));
        candidates.sort((a, b) => b.score - a.score);
        candidates.forEach(({ field, col }) => {
            if (mapping[field] === null && !used.has(col)) {
                mapping[field] = col;
                used.add(col);
            }
        });

        const byContent = (key, test) => {
            if (!(key in mapping) || mapping[key] !== null) return;
            const col = columns.find(c => !used.has(c.index) && c.values.length > 0 &&
                c.values.filter(test).length >= Math.ceil(c.values.length * 0.8));
            if (col) {
                mapping[key] = col.index;
                used.add(col.index);
            }
        };
        byContent('iban', looksLikeIban);
        byContent('bic', looksLikeBic);

        decideNameColumns(mapping);
        return mapping;
    }

    /**
     * Entscheidet, ob der Name aus einer Spalte oder aus Vor- und Nachname
     * kommt. Haeufig in deutschen Listen: "Name" und "Vorname" – dann ist
     * "Name" der Nachname.
     *   Vorname + Nachname          -> zwei Spalten ("Name" bleibt frei)
     *   Vorname + Name              -> zwei Spalten, "Name" als Nachname
     *   nur Nachname                -> eine Spalte (Nachname als Name)
     *   sonst                       -> eine Spalte
     * Ergebnis: entweder name gesetzt oder firstName/lastName, nie beides.
     */
    function decideNameColumns(mapping) {
        const { name, firstName, lastName } = mapping;
        if (firstName !== null && lastName !== null) {
            mapping.name = null;
        } else if (firstName !== null && name !== null) {
            mapping.lastName = name;
            mapping.name = null;
        } else {
            if (mapping.name === null) mapping.name = lastName !== null ? lastName : null;
            mapping.firstName = null;
            mapping.lastName = null;
        }
        return mapping;
    }

    /** Wird der Name aus zwei Spalten zusammengesetzt? */
    function usesNameParts(mapping) {
        return (mapping.firstName !== null && mapping.firstName !== undefined) ||
            (mapping.lastName !== null && mapping.lastName !== undefined);
    }

    /**
     * Setzt den Namen zusammen. order "first-last" ergibt "Max Mustermann",
     * "last-first" ergibt "Mustermann, Max". Fehlt ein Teil, bleibt der
     * andere allein stehen (z. B. Firmen ohne Vorname).
     */
    function joinName(first, last, order) {
        const f = first === undefined || first === null ? '' : String(first).trim();
        const l = last === undefined || last === null ? '' : String(last).trim();
        if (!f || !l) return f || l;
        return order === 'last-first' ? `${l}, ${f}` : `${f} ${l}`;
    }

    /**
     * Liest einen Betrag. Zahlen bleiben unveraendert. Text darf Waehrung,
     * Leerzeichen und Tausenderpunkte enthalten: "1.234,56 €", "45,00",
     * "1,234.56", "EUR 12.5". Das zuletzt stehende Trennzeichen gilt als
     * Dezimaltrennzeichen; steht nur ein Komma, ist es eines. Ein einzelner
     * Punkt mit genau drei Ziffern dahinter ("1.234") ist ein Tausenderpunkt,
     * denn SEPA-Betraege haben hoechstens zwei Nachkommastellen.
     *
     * @returns {number} Betrag oder NaN, wenn der Text kein Betrag ist
     */
    function parseAmount(value) {
        if (typeof value === 'number') return value;
        if (value === null || value === undefined) return NaN;
        let s = String(value).replace(/\s| /g, '').replace(/€|eur(o)?/gi, '');
        if (!s) return NaN;
        const lastComma = s.lastIndexOf(',');
        const lastDot = s.lastIndexOf('.');
        if (lastComma > -1 && lastDot > -1) {
            s = lastComma > lastDot
                ? s.replace(/\./g, '').replace(',', '.')
                : s.replace(/,/g, '');
        } else if (lastComma > -1) {
            if ((s.match(/,/g) || []).length > 1) return NaN;
            s = s.replace(',', '.');
        } else if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(s)) {
            s = s.replace('.', '');
        } else if ((s.match(/\./g) || []).length > 1) {
            // "1.234.567" – nur Tausenderpunkte
            if (!/^-?\d{1,3}(\.\d{3})+$/.test(s)) return NaN;
            s = s.replace(/\./g, '');
        }
        if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
        return parseFloat(s);
    }

    /**
     * Holt die Rohwerte aller Zeilen des Bereichs. Zeilen, in denen alle
     * zugeordneten Zellen leer sind, werden uebersprungen.
     *
     * @returns {Array<{excelRow: number, values: Object<string, *>}>}
     */
    function buildRecords(grid, range, mapping, options) {
        const order = (options && options.nameOrder) || 'first-last';
        const parts = usesNameParts(mapping);
        const keys = Object.keys(mapping).filter(k => mapping[k] !== null && mapping[k] !== undefined);
        const records = [];
        const firstData = range.header ? range.r0 + 1 : range.r0;
        for (let r = firstData; r <= range.r1; r++) {
            const values = {};
            let filled = false;
            keys.forEach(k => {
                const cell = grid.cells[r][mapping[k]];
                values[k] = isEmpty(cell) ? undefined : cell.v;
                if (!isEmpty(cell)) filled = true;
            });
            if (parts) {
                const joined = joinName(values.firstName, values.lastName, order);
                values.name = joined === '' ? undefined : joined;
                delete values.firstName;
                delete values.lastName;
            }
            if (filled) records.push({ excelRow: r + 1, values });
        }
        return records;
    }

    /**
     * Laesst auf Wunsch Zeilen ohne IBAN weg. Als leer gilt eine IBAN-Zelle,
     * die nichts oder nur Leerzeichen enthaelt.
     *
     * @param {Array} records - Ergebnis von buildRecords
     * @param {{skipWithoutIban: boolean}} options
     * @returns {{kept: Array, skipped: Array}} skipped = ausgelassene Zeilen
     */
    function filterRecords(records, options) {
        if (!options || !options.skipWithoutIban) return { kept: records, skipped: [] };
        const kept = [];
        const skipped = [];
        records.forEach(rec => {
            const iban = rec.values.iban;
            const empty = iban === undefined || iban === null || String(iban).trim() === '';
            (empty ? skipped : kept).push(rec);
        });
        return { kept, skipped };
    }

    return {
        FIELDS, NAME_PARTS, filterRecords, decideNameColumns, usesNameParts, joinName, normalizeKey, colName, colIndex, cellText, isEmpty,
        readGrid, normalizeRange, rangeLabel, detectRange, columnsOf,
        guessMapping, parseAmount, buildRecords, looksLikeIban
    };
}));
