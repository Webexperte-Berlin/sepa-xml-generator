/**
 * zahlungen.js – Werkzeuge fuer die Zahlungsliste
 *
 * Reine Logik ohne DOM-Oberflaeche, damit die Tests sie direkt laden:
 *   ibanStatus(iban)              IBAN pruefen: Zeichen, Land, Laenge, Pruefziffer
 *   setRemittanceForAll(...)      Verwendungszweck fuer alle Zahlungen setzen
 *   parseBankXml(xml, DOMParser)  SEPA-Datei der Bank lesen (pain.008, pain.001, camt.05x)
 *   combineBankFiles(dateien)     mehrere Bank-Dateien zusammenfuehren (aufgeteilte Einzuege)
 *   compareByIban(excel, bank)    Eintraege ueber die IBAN zuordnen, Unterschiede finden
 *   diffParts(a, b)               Unterschied zweier Texte zum Hervorheben
 *   pickVersion(paar, seite)      eine der beiden Versionen eines Eintrags waehlen
 *   mergeFields(paar, wahl)       je Angabe die Liste oder die Bank-Datei uebernehmen
 *
 * UMD-Modul: Im Browser als window.Zahlungen, in Node.js als exports.
 *
 * @file zahlungen.js
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.Zahlungen = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ------------------------------------------------------------
    // IBAN
    // ------------------------------------------------------------

    /**
     * IBAN-Laengen der Laender im SEPA-Raum (EPC-Laenderliste). Die
     * franzoesischen Ueberseegebiete fuehren FR-IBANs.
     */
    const IBAN_LENGTHS = {
        AD: 24, AL: 28, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18,
        EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22,
        IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MD: 24, ME: 22, MK: 19,
        MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27,
        VA: 22
    };

    /**
     * IBAN in einheitlicher Form: ohne Leerzeichen (auch geschuetzte und
     * unsichtbare Zeichen, die beim Kopieren mitkommen), Grossbuchstaben.
     */
    function cleanIban(raw) {
        return String(raw === null || raw === undefined ? '' : raw)
            .replace(/[\s\u00a0\u200b-\u200d\u2060\ufeff]/g, '').toUpperCase();
    }

    /** Rest modulo 97 einer langen Ziffernfolge, stueckweise berechnet */
    function mod97(digits) {
        let rest = 0;
        for (let i = 0; i < digits.length; i += 7) {
            rest = parseInt(String(rest) + digits.slice(i, i + 7), 10) % 97;
        }
        return rest;
    }

    /**
     * Prueft eine IBAN vollstaendig: erlaubte Zeichen, Land im SEPA-Raum,
     * Laenge fuer dieses Land und Pruefziffer (ISO 13616, Modulo 97).
     *
     * @param {*} raw - IBAN, Leerzeichen sind erlaubt
     * @returns {{valid: boolean, iban: string, reason: string}} reason ist
     *          bei gueltigen IBANs leer
     */
    function ibanStatus(raw) {
        const iban = cleanIban(raw);
        const fail = reason => ({ valid: false, iban, reason });
        if (!iban) return fail('IBAN fehlt');
        if (!/^[A-Z0-9]+$/.test(iban)) return fail('enthält unzulässige Zeichen');
        if (!/^[A-Z]{2}\d{2}/.test(iban)) return fail('beginnt nicht mit Ländercode und Prüfziffer');
        const country = iban.slice(0, 2);
        const expected = IBAN_LENGTHS[country];
        if (!expected) return fail(`Ländercode ${country} gehört nicht zum SEPA-Raum`);
        if (iban.length !== expected) {
            return fail(`${country}-IBANs haben ${expected} Zeichen, diese hat ${iban.length}`);
        }
        const digits = (iban.slice(4) + iban.slice(0, 4))
            .replace(/[A-Z]/g, ch => String(ch.charCodeAt(0) - 55));
        if (mod97(digits) !== 1) return fail('Prüfziffer stimmt nicht – vermutlich ein Tippfehler');
        return { valid: true, iban, reason: '' };
    }

    // ------------------------------------------------------------
    // Verwendungszweck fuer alle
    // ------------------------------------------------------------

    /**
     * Setzt den Verwendungszweck fuer alle Zahlungen oder nur fuer die ohne.
     * Platzhalter {name} wird durch den Namen der Zahlung ersetzt.
     *
     * @returns {{list: Array, changed: number}} neue Liste (Eintraege kopiert)
     */
    function setRemittanceForAll(list, text, onlyEmpty) {
        let changed = 0;
        const value = String(text === null || text === undefined ? '' : text).trim();
        const result = list.map(t => {
            if (onlyEmpty && String(t.remittanceInfo || '').trim() !== '') return { ...t };
            const next = value.replace(/\{name\}/gi, () => t.name || '').replace(/\s+/g, ' ').trim();
            if (next !== (t.remittanceInfo || '')) changed++;
            return { ...t, remittanceInfo: next };
        });
        return { list: result, changed };
    }

    // ------------------------------------------------------------
    // SEPA-Datei der Bank lesen
    // ------------------------------------------------------------

    /** Kindelemente nach lokalem Namen (unabhaengig vom Namespace) */
    function children(el, name) {
        const out = [];
        if (!el) return out;
        for (let n = el.firstChild; n; n = n.nextSibling) {
            if (n.nodeType === 1 && (n.localName || n.nodeName.replace(/^.*:/, '')) === name) out.push(n);
        }
        return out;
    }

    /** Pfad wie "Dbtr/Nm" ab el; erstes Vorkommen */
    function find(el, path) {
        let cur = el;
        for (const part of path.split('/')) {
            cur = children(cur, part)[0];
            if (!cur) return null;
        }
        return cur;
    }

    function text(el, path) {
        const node = path ? find(el, path) : el;
        return node ? String(node.textContent || '').trim() : '';
    }

    /** Alle Nachfahren mit lokalem Namen */
    function descendants(el, name) {
        const all = el.getElementsByTagNameNS
            ? el.getElementsByTagNameNS('*', name)
            : el.getElementsByTagName(name);
        return Array.prototype.slice.call(all);
    }

    /** Ustrd-Zeilen zusammenfassen (die Bank kann sie aufteilen) */
    function remittance(el) {
        const rmt = find(el, 'RmtInf');
        return rmt ? children(rmt, 'Ustrd').map(n => text(n)).join(' ').replace(/\s+/g, ' ').trim() : '';
    }

    function bic(agentEl) {
        if (!agentEl) return '';
        const fin = find(agentEl, 'FinInstnId');
        return text(fin, 'BICFI') || text(fin, 'BIC');
    }

    const cleanRef = ref => (ref === 'NOTPROVIDED' ? '' : ref);

    function amountOf(el, path) {
        const value = parseFloat(text(el, path));
        return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
    }

    /**
     * Liest eine SEPA-XML-Datei der Bank:
     *   pain.008 (Lastschrift) und pain.001 (Ueberweisung), wie sie
     *   eingereicht wurden, sowie camt.052/053/054 (Umsaetze/Avis), dort
     *   die Einzelposten (TxDtls) einer Sammelbuchung.
     *
     * @param {string} xml - Dateiinhalt
     * @param {Function} DOMParserImpl - DOMParser (Browser oder @xmldom)
     * @returns {{kind: 'directDebit'|'transfer', format: string, entries: Array}}
     * @throws {Error} bei unlesbarer oder unbekannter Datei
     */
    function parseBankXml(xml, DOMParserImpl) {
        let doc;
        try {
            doc = new DOMParserImpl().parseFromString(String(xml), 'application/xml');
        } catch (e) {
            throw new Error('Die Datei ist keine gültige XML-Datei.');
        }
        const rootEl = doc && doc.documentElement;
        if (!rootEl || rootEl.nodeName === 'parsererror' || descendants(doc, 'parsererror').length) {
            throw new Error('Die Datei ist keine gültige XML-Datei.');
        }
        const ns = rootEl.namespaceURI || rootEl.getAttribute('xmlns') || '';
        const format = (ns.match(/(pain\.\d{3}\.\d{3}\.\d{2}|camt\.\d{3}\.\d{3}\.\d{2})/) || [, ''])[1];

        const dd = descendants(doc, 'DrctDbtTxInf');
        if (dd.length) {
            return {
                kind: 'directDebit', format: format || 'pain.008',
                entries: dd.map(tx => ({
                    name: text(tx, 'Dbtr/Nm'),
                    iban: cleanIban(text(tx, 'DbtrAcct/Id/IBAN')),
                    bic: bic(find(tx, 'DbtrAgt')),
                    amount: amountOf(tx, 'InstdAmt'),
                    remittanceInfo: remittance(tx),
                    mandateId: text(tx, 'DrctDbtTx/MndtRltdInf/MndtId'),
                    mandateSignatureDate: text(tx, 'DrctDbtTx/MndtRltdInf/DtOfSgntr')
                }))
            };
        }

        const ct = descendants(doc, 'CdtTrfTxInf');
        if (ct.length) {
            return {
                kind: 'transfer', format: format || 'pain.001',
                entries: ct.map(tx => ({
                    name: text(tx, 'Cdtr/Nm'),
                    iban: cleanIban(text(tx, 'CdtrAcct/Id/IBAN')),
                    bic: bic(find(tx, 'CdtrAgt')),
                    amount: amountOf(tx, 'Amt/InstdAmt'),
                    remittanceInfo: remittance(tx),
                    mandateId: cleanRef(text(tx, 'PmtId/EndToEndId'))
                }))
            };
        }

        // camt: Gutschrift (CRDT) aus Lastschrifteinzug -> Gegenpartei Dbtr,
        // Belastung (DBIT) aus Ueberweisung -> Gegenpartei Cdtr
        const txs = descendants(doc, 'TxDtls');
        if (txs.length) {
            const entries = [];
            let credits = 0;
            txs.forEach(tx => {
                const entry = tx.parentNode && tx.parentNode.parentNode; // Ntry/NtryDtls/TxDtls
                const ind = text(tx, 'CdtDbtInd') || text(entry, 'CdtDbtInd');
                const incoming = ind === 'CRDT';
                if (incoming) credits++;
                const party = incoming ? 'Dbtr' : 'Cdtr';
                const parties = find(tx, 'RltdPties');
                // camt.053 ab .08 verschachtelt die Partei: Dbtr/Pty/Nm
                const name = text(parties, `${party}/Nm`) || text(parties, `${party}/Pty/Nm`);
                const iban = text(parties, `${party}Acct/Id/IBAN`);
                const amountPath = find(tx, 'Amt') ? 'Amt' : 'AmtDtls/TxAmt/Amt';
                entries.push({
                    name, iban: cleanIban(iban),
                    bic: bic(find(find(tx, 'RltdAgts'), `${party}Agt`)),
                    amount: amountOf(tx, amountPath),
                    remittanceInfo: remittance(tx),
                    mandateId: incoming
                        ? text(tx, 'Refs/MndtId')
                        : cleanRef(text(tx, 'Refs/EndToEndId')),
                    mandateSignatureDate: '',
                    incoming
                });
            });
            const kind = credits >= entries.length - credits ? 'directDebit' : 'transfer';
            return {
                kind, format: format || 'camt',
                entries: entries.filter(e => e.incoming === (kind === 'directDebit'))
                    .map(({ incoming, ...e }) => e)
            };
        }

        throw new Error('In der Datei wurden keine Zahlungen gefunden. Erwartet wird eine SEPA-Datei (pain.008, pain.001 oder camt.052/053/054).');
    }

    /**
     * Schluessel fuer doppelte Eintraege: IBAN, Name, Betrag (Cent),
     * Verwendungszweck, Mandatsreferenz/Referenz und Mandatsdatum. Der BIC
     * zaehlt nicht – wie beim Vergleich.
     */
    function entryKey(e, normalize) {
        return [
            cleanIban(e.iban), normalize(e.name), Math.round((Number(e.amount) || 0) * 100),
            normalize(e.remittanceInfo), normalize(e.mandateId), String(e.mandateSignatureDate || '').trim()
        ].join('\u0001');
    }

    /**
     * Fuehrt mehrere gelesene Bank-Dateien zusammen – etwa wenn ein Einzug
     * auf mehrere Dateien aufgeteilt war. Jeder Eintrag erhaelt in "source"
     * den Dateinamen. Eine Datei mit identischem Inhalt wie eine fruehere
     * wird uebersprungen; doppelte Eintraege (innerhalb einer Datei oder
     * ueber mehrere Dateien) werden entfernt, "source" nennt dann alle
     * Dateien, in denen der Eintrag stand.
     *
     * @param {Array<{name: string, text: string, parsed: Object}>} files
     * @param {Function} [normalize] - Textvergleich wie in compareByIban
     * @returns {{kind: string, formats: string[], entries: Array, files: string[],
     *            skipped: string[], duplicatesRemoved: number}}
     * @throws {Error} wenn die Dateien unterschiedliche Zahlungsarten enthalten
     */
    function combineBankFiles(files, normalize) {
        const norm = normalize || defaultNormalize;
        const seen = new Set();
        const used = [];
        const skipped = [];
        files.forEach(f => {
            if (seen.has(f.text)) {
                skipped.push(f.name);
                return;
            }
            seen.add(f.text);
            used.push(f);
        });
        const kinds = new Set(used.map(f => f.parsed.kind));
        if (kinds.size > 1) {
            throw new Error('Die Dateien enthalten unterschiedliche Zahlungsarten (Lastschriften und Überweisungen). Bitte nur Dateien einer Art wählen.');
        }
        const entries = [];
        const byKey = new Map();
        let duplicatesRemoved = 0;
        used.forEach(f => f.parsed.entries.forEach(e => {
            const key = entryKey(e, norm);
            const existing = byKey.get(key);
            if (existing) {
                duplicatesRemoved++;
                if (!existing.source.split(', ').includes(f.name)) existing.source += `, ${f.name}`;
                if (isBlank(existing.bic) && !isBlank(e.bic)) existing.bic = e.bic;
                return;
            }
            const entry = { ...e, source: f.name };
            byKey.set(key, entry);
            entries.push(entry);
        }));
        return {
            kind: used.length ? used[0].parsed.kind : '',
            formats: Array.from(new Set(used.map(f => f.parsed.format))),
            entries,
            files: used.map(f => f.name),
            skipped,
            duplicatesRemoved
        };
    }

    // ------------------------------------------------------------
    // Abgleich ueber die IBAN
    // ------------------------------------------------------------

    /** Angaben, die verglichen werden */
    const COMPARE_FIELDS = {
        directDebit: [
            { key: 'name', label: 'Name' },
            { key: 'amount', label: 'Betrag' },
            { key: 'remittanceInfo', label: 'Verwendungszweck' },
            { key: 'mandateId', label: 'Mandatsreferenz' },
            { key: 'mandateSignatureDate', label: 'Mandatsdatum' }
        ],
        transfer: [
            { key: 'name', label: 'Name' },
            { key: 'amount', label: 'Betrag' },
            { key: 'remittanceInfo', label: 'Verwendungszweck' },
            { key: 'mandateId', label: 'Referenz' }
        ]
    };

    const defaultNormalize = v => String(v === null || v === undefined ? '' : v)
        .replace(/\s+/g, ' ').trim().toLowerCase();

    const isBlank = v => v === null || v === undefined || String(v).trim() === '';

    /**
     * Gleich im Sinne des Abgleichs? Texte werden normalisiert verglichen
     * (Gross-/Kleinschreibung, Leerzeichen; im Browser zusaetzlich nach der
     * SEPA-Zeichenumwandlung, damit "Müller" und "Mueller" gleich sind).
     * Der BIC wird nicht verglichen. Fehlt das Mandatsdatum in der Bank-Datei
     * (b), ist das kein Unterschied: camt-Dateien enthalten es nie, und die
     * Uebernahme wuerde das Datum in der Liste loeschen.
     */
    function sameValue(key, a, b, normalize) {
        if (key === 'amount') return Math.round((Number(a) || 0) * 100) === Math.round((Number(b) || 0) * 100);
        if (key === 'mandateSignatureDate') return isBlank(b) || String(a || '').trim() === String(b).trim();
        return normalize(a) === normalize(b);
    }

    /**
     * Ordnet Eintraege ueber die IBAN zu. Kommt eine IBAN mehrfach vor
     * (z. B. zwei Mitglieder mit gemeinsamem Konto), werden die Eintraege
     * in ihrer Reihenfolge paarweise zugeordnet.
     *
     * @returns {{matched: Array<{excelIndex, bankIndex, excel, bank, diffs: string[]}>,
     *            excelOnly: Array<{index, entry}>, bankOnly: Array<{index, entry}>,
     *            duplicateIbans: string[]}}
     */
    function compareByIban(excelList, bankList, kind, normalize) {
        const norm = normalize || defaultNormalize;
        const fields = COMPARE_FIELDS[kind] || COMPARE_FIELDS.directDebit;
        const key = cleanIban;

        const pool = new Map();
        bankList.forEach((entry, index) => {
            const k = key(entry.iban);
            if (!k) return;
            if (!pool.has(k)) pool.set(k, []);
            pool.get(k).push(index);
        });
        const duplicates = new Set();
        pool.forEach((list, k) => { if (list.length > 1) duplicates.add(k); });
        const seenExcel = new Map();

        const matched = [];
        const excelOnly = [];
        const usedBank = new Set();
        excelList.forEach((entry, index) => {
            const k = key(entry.iban);
            seenExcel.set(k, (seenExcel.get(k) || 0) + 1);
            if (seenExcel.get(k) > 1 && k) duplicates.add(k);
            const candidates = k ? pool.get(k) : null;
            if (candidates && candidates.length) {
                const bankIndex = candidates.shift();
                usedBank.add(bankIndex);
                const bank = bankList[bankIndex];
                const diffs = fields.filter(f => !sameValue(f.key, entry[f.key], bank[f.key], norm)).map(f => f.key);
                matched.push({ excelIndex: index, bankIndex, excel: entry, bank, diffs });
            } else {
                excelOnly.push({ index, entry });
            }
        });
        const bankOnly = bankList
            .map((entry, index) => ({ index, entry }))
            .filter(({ index }) => !usedBank.has(index));

        return { matched, excelOnly, bankOnly, duplicateIbans: Array.from(duplicates) };
    }

    /**
     * Waehlt eine der beiden Versionen eines Eintrags – unveraendert, es
     * werden keine Angaben gemischt. side: 'excel' (Ihre Liste) oder 'bank'.
     */
    function pickVersion(pair, side) {
        const { source, ...entry } = side === 'bank' ? pair.bank : pair.excel;
        return entry;
    }

    /**
     * Setzt einen Eintrag Angabe fuer Angabe zusammen: Grundlage ist Ihre
     * Liste, jede Angabe mit Wahl 'bank' kommt aus der Bank-Datei. Angaben
     * ohne Wahl (gleich oder nicht verglichen, z. B. BIC) bleiben aus der
     * Liste.
     *
     * @param {{excel: Object, bank: Object}} pair
     * @param {Object<string, 'excel'|'bank'>} choice - je Angabe die Seite
     */
    function mergeFields(pair, choice) {
        const { source, ...merged } = pair.excel;
        Object.keys(choice || {}).forEach(key => {
            if (choice[key] === 'bank') merged[key] = pair.bank[key];
        });
        return merged;
    }

    /** 'excel' oder 'bank', wenn alle Angaben von einer Seite kommen, sonst 'mixed' */
    function choiceSide(choice) {
        const sides = new Set(Object.values(choice || {}));
        return sides.size === 1 ? Array.from(sides)[0] : (sides.size === 0 ? 'excel' : 'mixed');
    }

    /**
     * Zerlegt zwei Texte in gemeinsamen Anfang, abweichende Mitte und
     * gemeinsames Ende – die Mitte wird hervorgehoben.
     */
    function diffParts(a, b) {
        const x = String(a === null || a === undefined ? '' : a);
        const y = String(b === null || b === undefined ? '' : b);
        let start = 0;
        while (start < x.length && start < y.length && x[start] === y[start]) start++;
        let end = 0;
        while (end < x.length - start && end < y.length - start &&
            x[x.length - 1 - end] === y[y.length - 1 - end]) end++;
        return {
            prefix: x.slice(0, start),
            a: x.slice(start, x.length - end),
            b: y.slice(start, y.length - end),
            suffix: x.slice(x.length - end)
        };
    }

    return {
        IBAN_LENGTHS, COMPARE_FIELDS, cleanIban, ibanStatus, setRemittanceForAll,
        parseBankXml, combineBankFiles, compareByIban, sameValue, pickVersion, mergeFields, choiceSide, diffParts
    };
}));
