/**
 * SEPA-XML Generator - Anwendungslogik
 *
 * Dieses Skript steuert die gesamte Benutzeroberflaeche des SEPA-XML Generators:
 *   - Zahlungsart-Auswahl (Lastschrift / Ueberweisung)
 *   - Eingabemethode (Excel-Upload / Manuelle Eingabe)
 *   - Echtzeit-Validierung aller Formularfelder
 *   - Excel-Datei-Import (via SheetJS/XLSX) mit Bereichsauswahl und Spaltenzuordnung
 *   - SEPA-XML-Generierung und Download (via sepa.min.js)
 *   - Einzelpostenliste zum Drucken/als PDF und als Excel-Datei
 *   - Konfigurationsverwaltung (localStorage + JSON-Datei)
 *
 * Abhaengigkeiten:
 *   - sepa.min.js (SEPA-Bibliothek fuer XML-Erzeugung)
 *   - excel-mapping.js (Bereich und Spalten beim Excel-Import erkennen)
 *   - XLSX (SheetJS - Excel-Datei-Parsing, via CDN)
 *
 * Architektur:
 *   Alles laeuft innerhalb eines DOMContentLoaded-Event-Handlers.
 *   Keine globalen Variablen ausser window.removeTransaction (fuer onclick in HTML).
 *
 * @file sepa-generator.js
 * @requires sepa.min.js
 * @requires xlsx.full.min.js
 */

// ============================================================
// Initialisierung nach DOM-Laden
// ============================================================

document.addEventListener('DOMContentLoaded', function() {

    // ============================================================
    // DOM-Referenzen: Allgemeine UI-Elemente
    // ============================================================

    /** Datei-Upload-Input fuer Excel-Dateien */
    const fileInput = document.getElementById('excelFile');
    /** Anzeige des ausgewaehlten Dateinamens */
    const fileName = document.getElementById('fileName');
    /** Container fuer die Transaktions-Vorschautabelle */
    const previewSection = document.getElementById('previewSection');
    /** <tbody> der Vorschautabelle */
    const previewBody = document.getElementById('previewBody');
    /** Zusammenfassung (Anzahl Transaktionen, Gesamtbetrag) */
    const summary = document.getElementById('summary');
    /** Button: SEPA-XML generieren und herunterladen */
    const generateBtn = document.getElementById('generateBtn');
    /** Button: Alle Transaktionen zuruecksetzen */
    const resetBtn = document.getElementById('resetBtn');
    /** Container fuer Fehlermeldungen */
    const errorSection = document.getElementById('errorSection');
    /** Text-Element fuer die Fehlermeldung */
    const errorMessage = document.getElementById('errorMessage');

    // ============================================================
    // DOM-Referenzen: Zahlungsart-Auswahl
    // ============================================================

    /** Button: SEPA-Lastschrift (Geld einziehen) */
    const directDebitBtn = document.getElementById('directDebitBtn');
    /** Button: SEPA-Ueberweisung (Geld senden) */
    const transferBtn = document.getElementById('transferBtn');
    /** Container: Lastschrift-spezifische Einstellungen (Glaeubigeor-Daten) */
    const directDebitSettings = document.getElementById('directDebitSettings');
    /** Container: Ueberweisungs-spezifische Einstellungen (Auftraggeber-Daten) */
    const transferSettings = document.getElementById('transferSettings');
    /** Info-Box: Hinweise fuer Lastschrift-Excel-Format */
    const directDebitInfo = document.getElementById('directDebitInfo');
    /** Info-Box: Hinweise fuer Ueberweisungs-Excel-Format */
    const transferInfo = document.getElementById('transferInfo');

    // ============================================================
    // DOM-Referenzen: Eingabemethode-Tabs
    // ============================================================

    /** Tab-Button: Excel-Upload */
    const excelTab = document.getElementById('excelTab');
    /** Tab-Button: Manuelle Eingabe */
    const manualTab = document.getElementById('manualTab');
    /** Content-Container: Excel-Upload-Bereich */
    const excelInputMethod = document.getElementById('excelInputMethod');
    /** Content-Container: Manuelles Eingabeformular */
    const manualInputMethod = document.getElementById('manualInputMethod');

    // ============================================================
    // DOM-Referenzen: Manuelle Eingabefelder
    // ============================================================

    /** Empfaenger/Schuldner-Name */
    const manualName = document.getElementById('manualName');
    /** Empfaenger/Schuldner-IBAN */
    const manualIBAN = document.getElementById('manualIBAN');
    /** Empfaenger/Schuldner-BIC (optional) */
    const manualBIC = document.getElementById('manualBIC');
    /** Betrag in EUR */
    const manualAmount = document.getElementById('manualAmount');
    /** Verwendungszweck */
    const manualRemittance = document.getElementById('manualRemittance');
    /** Mandatsreferenz (Lastschrift) oder Referenz (Ueberweisung) */
    const manualReference = document.getElementById('manualReference');
    /** Manuelles Eingabefeld: Mandatsdatum (nur Lastschrift) */
    const manualMandateDate = document.getElementById('manualMandateDate');
    const manualMandateDateField = document.getElementById('manualMandateDateField');
    /** Label fuer das Referenzfeld (aendert sich je nach Zahlungsart) */
    const manualReferenceLabel = document.getElementById('manualReferenceLabel');
    /** Button: Einzelne Zahlung zur Liste hinzufuegen */
    const addManualEntry = document.getElementById('addManualEntry');

    // ============================================================
    // DOM-Referenzen: Konfigurationsfelder
    // ============================================================

    /** Dropdown: Pain-Format-Auswahl (z.B. pain.008.001.08) */
    const painFormatSelect = document.getElementById('painFormat');
    /** Initiator-Name (Ersteller der SEPA-Datei) */
    const initiatorNameInput = document.getElementById('initiatorName');
    /** Ausfuehrungsdatum (optional, Standard: heute) */
    const executionDateInput = document.getElementById('executionDate');
    /** Glaeubigeor-Name (nur Lastschrift) */
    const creditorNameInput = document.getElementById('creditorName');
    /** Glaeubigeor-IBAN (nur Lastschrift) */
    const creditorIBANInput = document.getElementById('creditorIBAN');
    /** Glaeubigeor-BIC (nur Lastschrift, optional) */
    const creditorBICInput = document.getElementById('creditorBIC');
    /** Glaeubigeor-ID (nur Lastschrift, z.B. DE98ZZZ09999999999) */
    const creditorIdInput = document.getElementById('creditorId');
    /** Sequenztyp: FRST/RCUR/OOFF/FNAL (nur Lastschrift) */
    const sequenceTypeSelect = document.getElementById('sequenceType');
    /** Instrumentierung: CORE/B2B (nur Lastschrift) */
    const localInstrumentationSelect = document.getElementById('localInstrumentation');
    /** Buchungswunsch: "false" = Einzelbuchung, "true" = Sammelbuchung (BtchBookg) */
    const batchBookingSelect = document.getElementById('batchBooking');
    /** Auftraggeber-Name (nur Ueberweisung) */
    const debtorNameInput = document.getElementById('debtorName');
    /** Auftraggeber-IBAN (nur Ueberweisung) */
    const debtorIBANInput = document.getElementById('debtorIBAN');
    /** Auftraggeber-BIC (nur Ueberweisung, optional) */
    const debtorBICInput = document.getElementById('debtorBIC');
    /** Button: Excel-Vorlage herunterladen */
    const downloadTemplateBtn = document.getElementById('downloadTemplate');

    /** Lastschrift-Optionen (Sequenztyp, Verfahren) unter "Weitere Einstellungen" */
    const directDebitOptions = document.getElementById('directDebitOptions');
    /** Beschriftung des Datumsfelds (Faelligkeit bzw. Ausfuehrung) */
    const executionDateLabel = document.getElementById('executionDateLabel');
    /** Erklaerender Satz unter "Ihr Konto" */
    const accountIntro = document.getElementById('accountIntro');
    /** Hinweis fuer oesterreichische Konten + Knopf zum Formatwechsel */
    const atHint = document.getElementById('atHint');
    const useAtFormatBtn = document.getElementById('useAtFormat');
    /** Zusammenfassung "Weitere Einstellungen" im <summary> */
    const moreSummary = document.getElementById('moreSummary');
    /** Ablagefeld fuer die Excel-Datei (Drag-&-Drop-Hervorhebung) */
    const dropzone = document.getElementById('dropzone');
    /** Container fuer Toast-Meldungen */
    const toastContainer = document.getElementById('toasts');
    /** Felder des Blatts "Ihre Datei" */
    const fileSummary = {
        name: document.getElementById('fsName'),
        type: document.getElementById('fsType'),
        account: document.getElementById('fsAccount'),
        format: document.getElementById('fsFormat'),
        dateLabel: document.getElementById('fsDateLabel'),
        date: document.getElementById('fsDate'),
        count: document.getElementById('fsCount'),
        total: document.getElementById('fsTotal'),
        missing: document.getElementById('fsMissing')
    };
    /** Spalte mit dem Blatt "Ihre Datei" (klebt beim Scrollen, siehe updateStickyOffset) */
    const fileAside = document.querySelector('.file');
    /** Einzelpostenliste: Bereich mit den Knoepfen und Druckvorlage */
    const listActions = document.getElementById('listActions');
    const printListBtn = document.getElementById('printList');
    const exportListBtn = document.getElementById('exportList');
    const printSheet = document.getElementById('printSheet');

    // ============================================================
    // Anwendungsstatus
    // ============================================================

    /** Liste aller aktuellen Transaktionen (aus Excel oder manueller Eingabe) */
    let currentTransactions = [];

    /**
     * Stand der Liste vor dem letzten "Bei allen eintragen" (fuer
     * Rueckgaengig). Jede andere Aenderung verwirft ihn, siehe updatePreview().
     */
    let bulkUndoList = null;

    /** Aktuelle Zahlungsart: 'directDebit' (Lastschrift) oder 'transfer' (Ueberweisung) */
    let currentPaymentType = 'directDebit';

    /**
     * Angaben zur zuletzt heruntergeladenen XML-Datei. Die Einzelpostenliste
     * nennt Dateiname und Nachrichten-ID nur, solange Zahlungen und
     * Einstellungen seitdem unveraendert sind (key = currentListKey()) –
     * sonst wuerde die Liste auf eine Datei mit anderem Inhalt verweisen.
     */
    let lastDownload = null;

    // ============================================================
    // Initialisierung: Gespeicherte Konfiguration laden
    // ============================================================

    // Formatliste passend zur Start-Zahlungsart befuellen. Ohne gespeicherte
    // Konfiguration lief switchPaymentType() beim ersten Besuch nie, und die
    // statische Liste im HTML blieb stehen.
    updatePainFormatOptions(currentPaymentType);

    // Konfiguration aus dem localStorage wiederherstellen (wenn vorhanden)
    loadConfigFromStorage();
    updateFileSummary();

    // Validierung aller vorausgefuellten Felder nach kurzem Delay
    // (damit die DOM-Elemente vollstaendig aktualisiert sind)
    setTimeout(() => {
        validateAllFields();
    }, 100);

    // ============================================================
    // Event-Listener: Zahlungsart-Auswahl
    // ============================================================

    directDebitBtn.addEventListener('click', () => switchPaymentType('directDebit'));
    transferBtn.addEventListener('click', () => switchPaymentType('transfer'));

    // ============================================================
    // Event-Listener: Eingabemethode-Tabs
    // ============================================================

    excelTab.addEventListener('click', () => switchInputMethod('excel'));
    manualTab.addEventListener('click', () => switchInputMethod('manual'));

    // ============================================================
    // Event-Listener: Datei-Upload
    // ============================================================

    fileInput.addEventListener('change', handleFileSelect);

    // ============================================================
    // Event-Listener: Manuelle Eingabe
    // ============================================================

    addManualEntry.addEventListener('click', addManualTransaction);

    // ============================================================
    // Event-Listener: Aktions-Buttons
    // ============================================================

    generateBtn.addEventListener('click', generateAndDownload);
    resetBtn.addEventListener('click', resetApp);
    downloadTemplateBtn.addEventListener('click', downloadExcelTemplate);
    printListBtn.addEventListener('click', printPaymentList);
    exportListBtn.addEventListener('click', exportPaymentList);

    // ============================================================
    // Event-Listener: Echtzeit-Feldvalidierung
    // ============================================================

    // IBAN-Felder: Mod-97-Pruefziffernvalidierung bei jeder Eingabe
    manualIBAN.addEventListener('input', validateIBAN);
    creditorIBANInput.addEventListener('input', validateIBAN);
    debtorIBANInput.addEventListener('input', validateIBAN);

    // BIC-Felder: Format-Validierung (8 oder 11 Zeichen, [A-Z]{6}[A-Z0-9]{2,5})
    manualBIC.addEventListener('input', validateBIC);
    creditorBICInput.addEventListener('input', validateBIC);
    debtorBICInput.addEventListener('input', validateBIC);

    // Betrags-Validierung (0.01 - 999.999.999,99 EUR)
    manualAmount.addEventListener('input', validateAmount);

    // Name-Validierung (2-70 Zeichen)
    manualName.addEventListener('input', validateName);
    creditorNameInput.addEventListener('input', validateName);
    debtorNameInput.addEventListener('input', validateName);
    initiatorNameInput.addEventListener('input', validateName);

    // Verwendungszweck (max. 140 Zeichen)
    manualRemittance.addEventListener('input', validateRemittance);

    // Referenz/Mandatsreferenz (max. 35 Zeichen, Pflicht bei Lastschrift)
    manualReference.addEventListener('input', validateReference);

    // Glaeubigeor-ID-Validierung (Format + Mod-97)
    creditorIdInput.addEventListener('input', validateCreditorId);

    // Datums-Validierung (muss in der Zukunft liegen)
    executionDateInput.addEventListener('input', validateDate);

    // Select-Felder: Visuelles Feedback bei Auswahl
    painFormatSelect.addEventListener('change', validateSelect);
    sequenceTypeSelect.addEventListener('change', validateSelect);
    localInstrumentationSelect.addEventListener('change', validateSelect);
    batchBookingSelect.addEventListener('change', validateSelect);

    // ============================================================
    // Event-Listener: Auto-Save bei Feldaenderungen
    // ============================================================
    // Jede Aenderung an Konfigurationsfeldern wird automatisch
    // im localStorage gespeichert (fuer Wiederherstellen beim naechsten Besuch)

    [painFormatSelect, initiatorNameInput, executionDateInput, creditorNameInput,
     creditorIBANInput, creditorBICInput, creditorIdInput, sequenceTypeSelect,
     localInstrumentationSelect, batchBookingSelect, debtorNameInput, debtorIBANInput,
     debtorBICInput].forEach(el => {
        if (el) el.addEventListener('change', saveConfigToStorage);
    });

    // ============================================================
    // Event-Listener: Blatt "Ihre Datei" live aktualisieren
    // ============================================================

    [painFormatSelect, executionDateInput, creditorNameInput, creditorIBANInput,
     creditorIdInput, sequenceTypeSelect, localInstrumentationSelect, batchBookingSelect,
     debtorNameInput, debtorIBANInput].forEach(el => {
        el.addEventListener('input', updateFileSummary);
        el.addEventListener('change', updateFileSummary);
    });

    // Klebeposition des Blatts anpassen, wenn sich seine Hoehe (Liste
    // "Noch offen", Einzelpostenliste) oder die Fensterhoehe aendert
    new ResizeObserver(updateStickyOffset).observe(fileAside);
    window.addEventListener('resize', updateStickyOffset);

    // Oesterreichisches Konto erkannt: Formatwechsel mit einem Klick
    useAtFormatBtn.addEventListener('click', () => {
        const atFormat = currentPaymentType === 'directDebit'
            ? 'pain.008.001.08.austrian.004'
            : 'pain.001.001.09.austrian.005';
        painFormatSelect.value = atFormat;
        painFormatSelect.dispatchEvent(new Event('change'));
    });

    // Ablagefeld hervorheben, solange eine Datei darueber gezogen wird.
    // Das Ablegen selbst uebernimmt das unsichtbare <input type="file">.
    ['dragenter', 'dragover'].forEach(type =>
        dropzone.addEventListener(type, () => dropzone.classList.add('is-dragover')));
    ['dragleave', 'drop'].forEach(type =>
        dropzone.addEventListener(type, () => dropzone.classList.remove('is-dragover')));

    // Excel-Bibliothek vorladen, sobald sich jemand dem Excel-Bereich naehert –
    // so ist sie beim Auswaehlen der Datei meist schon da.
    ['pointerenter', 'focusin'].forEach(type =>
        excelInputMethod.addEventListener(type, () => ensureXlsx().catch(() => {}), { once: true }));

    // ============================================================
    // Event-Listener: Konfigurationsdatei-Verwaltung
    // ============================================================

    /** Verstecktes File-Input fuer JSON-Config-Upload */
    const configFileInput = document.getElementById('configFileInput');
    /** Button: Konfiguration laden */
    const loadConfigBtn = document.getElementById('loadConfig');
    /** Button: Konfiguration als JSON speichern */
    const saveConfigBtn = document.getElementById('saveConfig');

    // Konfiguration als JSON-Datei herunterladen
    if (saveConfigBtn) {
        saveConfigBtn.addEventListener('click', saveConfigToFile);
    }

    // Gespeicherte Angaben loeschen: Wer Kontodaten eingibt, soll auch
    // sehen und steuern koennen, was der Browser davon behaelt.
    const clearConfigBtn = document.getElementById('clearConfig');
    if (clearConfigBtn) {
        clearConfigBtn.addEventListener('click', clearSavedConfig);
    }

    // Konfiguration aus JSON-Datei laden
    if (loadConfigBtn && configFileInput) {
        // Klick auf "Laden"-Button oeffnet den versteckten File-Input
        loadConfigBtn.addEventListener('click', () => {
            configFileInput.click();
        });

        // Wenn eine Datei ausgewaehlt wurde: JSON parsen und in Formularfelder laden
        configFileInput.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = function(event) {
                try {
                    const config = JSON.parse(event.target.result);

                    // Zahlungsart wiederherstellen (falls in Config vorhanden)
                    if (config.paymentType) switchPaymentType(config.paymentType);

                    // Alle Felder aus der Config-Datei in die Formularfelder uebertragen
                    if (config.initiatorName) initiatorNameInput.value = config.initiatorName;
                    if (config.executionDate) executionDateInput.value = config.executionDate;
                    if (config.creditorName) creditorNameInput.value = config.creditorName;
                    if (config.creditorIBAN) creditorIBANInput.value = config.creditorIBAN;
                    if (config.creditorBIC) creditorBICInput.value = config.creditorBIC;
                    if (config.creditorId) creditorIdInput.value = config.creditorId;
                    if (config.sequenceType) sequenceTypeSelect.value = config.sequenceType;
                    if (config.localInstrumentation) localInstrumentationSelect.value = migrateLocalInstrument(config.localInstrumentation);
                    if (config.batchBooking !== undefined) batchBookingSelect.value = String(config.batchBooking) === 'true' ? 'true' : 'false';
                    if (config.debtorName) debtorNameInput.value = config.debtorName;
                    if (config.debtorIBAN) debtorIBANInput.value = config.debtorIBAN;
                    if (config.debtorBIC) debtorBICInput.value = config.debtorBIC;
                    if (config.painFormat) painFormatSelect.value = config.painFormat;

                    // Geladene Werte auch im localStorage sichern
                    saveConfigToStorage();
                    updateFileSummary();

                    showSuccess('Einstellungen geladen.');

                    // File-Input zuruecksetzen (damit dieselbe Datei erneut geladen werden kann)
                    configFileInput.value = '';
                } catch (error) {
                    showError('Die Einstellungsdatei konnte nicht gelesen werden: ' + error.message);
                }
            };
            reader.readAsText(file);
        });
    }

    // ============================================================
    // Zahlungsart-Umschaltung
    // ============================================================

    /**
     * Wechselt zwischen Lastschrift und Ueberweisung.
     * Aktualisiert die UI (Buttons, Einstellungen, Pain-Format-Optionen)
     * und setzt die Transaktionsliste zurueck.
     *
     * @param {string} type - 'directDebit' oder 'transfer'
     */
    function switchPaymentType(type) {
        currentPaymentType = type;

        // Aktiven Button hervorheben
        directDebitBtn.classList.toggle('active', type === 'directDebit');
        transferBtn.classList.toggle('active', type === 'transfer');
        directDebitBtn.setAttribute('aria-pressed', String(type === 'directDebit'));
        transferBtn.setAttribute('aria-pressed', String(type === 'transfer'));

        // Zahlungsart-spezifische Einstellungen ein-/ausblenden
        directDebitSettings.style.display = type === 'directDebit' ? '' : 'none';
        transferSettings.style.display = type === 'transfer' ? '' : 'none';
        directDebitOptions.style.display = type === 'directDebit' ? '' : 'none';

        // Texte, die von der Zahlungsart abhaengen
        executionDateLabel.textContent = type === 'directDebit' ? 'Fälligkeitsdatum' : 'Ausführungsdatum';
        accountIntro.textContent = type === 'directDebit'
            ? 'Das Konto, auf das die Lastschriften eingezogen werden.'
            : 'Das Konto, von dem die Überweisungen abgehen.';

        // Info-Boxen (Excel-Spalten-Hinweise) ein-/ausblenden
        if (directDebitInfo) directDebitInfo.style.display = type === 'directDebit' ? 'block' : 'none';
        if (transferInfo) transferInfo.style.display = type === 'transfer' ? 'block' : 'none';

        // Label des Referenzfeldes anpassen:
        // Lastschrift: "Mandatsreferenz *" (Pflichtfeld)
        // Ueberweisung: "Referenz" (optional)
        if (type === 'directDebit') {
            manualReferenceLabel.textContent = 'Mandatsreferenz';
            manualReference.placeholder = 'MAND-001';
            manualReference.setAttribute('required', '');
        } else {
            manualReferenceLabel.innerHTML = 'Referenz <span class="optional">optional</span>';
            manualReference.placeholder = 'z. B. RE-2026-001';
            manualReference.removeAttribute('required');
        }
        manualMandateDateField.style.display = type === 'directDebit' ? '' : 'none';

        // Pain-Format-Dropdown mit passenden Optionen befuellen
        updatePainFormatOptions(type);

        // Transaktionsliste zuruecksetzen (da Formate unterschiedlich sind)
        currentTransactions = [];
        updatePreview();
    }

    // ============================================================
    // Blatt "Ihre Datei"
    // ============================================================

    /**
     * Aktualisiert die Zusammenfassung rechts neben dem Formular: Dateiname,
     * Konto, Format, Datum, Anzahl und Summe – und listet auf, was fuer den
     * Download noch fehlt. Der Knopf bleibt deaktiviert, bis alles da ist;
     * die Liste "Noch offen" sagt, warum.
     */
    function updateFileSummary() {
        const isDD = currentPaymentType === 'directDebit';
        const typeName = isDD ? 'Lastschrift' : 'Überweisung';
        const name = (isDD ? creditorNameInput : debtorNameInput).value.trim();
        const iban = Zahlungen.cleanIban((isDD ? creditorIBANInput : debtorIBANInput).value);
        const ibanOk = SEPA.validateIBAN(iban);

        fileSummary.name.textContent = `${localToday()}_SEPA_${typeName}.xml`;
        fileSummary.type.textContent = isDD ? 'Lastschrift einziehen' : 'Überweisung senden';
        fileSummary.account.textContent = name || 'noch nicht angegeben';
        fileSummary.format.textContent = SEPA.isAustrianFormat(painFormatSelect.value)
            ? `${SEPA.basePainFormat(painFormatSelect.value)} (AT)`
            : painFormatSelect.value;
        fileSummary.dateLabel.textContent = isDD ? 'Fällig am' : 'Ausführung am';
        fileSummary.date.textContent = executionDateInput.value
            ? new Date(executionDateInput.value + 'T00:00:00').toLocaleDateString('de-DE')
            : 'heute';

        const total = currentTransactions.reduce((sum, t) => sum + (t.amount || 0), 0);
        fileSummary.count.textContent = String(currentTransactions.length);
        fileSummary.total.textContent = formatCurrency(total);

        const missing = [];
        if (!name) missing.push('Name des Kontoinhabers');
        if (!ibanOk) missing.push(iban ? 'gültige IBAN' : 'IBAN');
        if (isDD && !SEPA.validateCreditorID(creditorIdInput.value.trim().toUpperCase())) {
            missing.push(creditorIdInput.value.trim() ? 'gültige Gläubiger-ID' : 'Gläubiger-ID');
        }
        if (currentTransactions.length === 0) missing.push('mindestens eine Zahlung');

        fileSummary.missing.innerHTML = missing.length
            ? `<strong>Noch offen:</strong><ul>${missing.map(m => `<li>${escapeHtml(m)}</li>`).join('')}</ul>`
            : '';
        generateBtn.disabled = missing.length > 0;

        // Die Einzelpostenliste braucht nur Zahlungen; fehlende Kontoangaben
        // erscheinen dort als "–".
        listActions.hidden = currentTransactions.length === 0;

        // Kurzfassung der weiteren Einstellungen im aufklappbaren Bereich
        const parts = [fileSummary.format.textContent];
        if (isDD) {
            parts.push(sequenceTypeSelect.value, localInstrumentationSelect.value);
        }
        parts.push(batchBookingSelect.value === 'true' ? 'Sammelbuchung' : 'Einzelbuchung');
        moreSummary.textContent = parts.join(', ');

        // Oesterreichisches Konto, aber kein AT-Format gewaehlt: Hinweis zeigen
        atHint.hidden = !(iban.startsWith('AT') && !SEPA.isAustrianFormat(painFormatSelect.value));
    }

    /**
     * Das Blatt "Ihre Datei" klebt beim Scrollen 24px unter dem oberen Rand
     * (position: sticky in style.css). Ist es hoeher als das Fenster, wird
     * der Abstand negativ: Das Blatt scrollt dann mit, bis sein unteres Ende
     * sichtbar ist, und klebt erst dort. Sonst lagen auf Laptop-Bildschirmen
     * die Knoepfe der Einzelpostenliste dauerhaft unter dem Bildschirmrand.
     * In der einspaltigen Ansicht ist das Blatt nicht sticky, top wirkt nicht.
     */
    function updateStickyOffset() {
        const gap = 24;
        fileAside.style.top = `${Math.min(gap, window.innerHeight - fileAside.offsetHeight - gap)}px`;
    }

    // ============================================================
    // Eingabemethode-Umschaltung
    // ============================================================

    /**
     * Wechselt zwischen Excel-Upload und manueller Eingabe.
     *
     * @param {string} method - 'excel' oder 'manual'
     */
    function switchInputMethod(method) {
        excelTab.classList.toggle('active', method === 'excel');
        manualTab.classList.toggle('active', method === 'manual');
        excelInputMethod.classList.toggle('active', method === 'excel');
        manualInputMethod.classList.toggle('active', method === 'manual');
        excelTab.setAttribute('aria-selected', String(method === 'excel'));
        manualTab.setAttribute('aria-selected', String(method === 'manual'));
        excelTab.tabIndex = method === 'excel' ? 0 : -1;
        manualTab.tabIndex = method === 'manual' ? 0 : -1;
    }

    // ============================================================
    // Pain-Format-Optionen
    // ============================================================

    /**
     * Aktualisiert die Pain-Format-Dropdown-Optionen basierend auf der Zahlungsart.
     *
     * Lastschrift (pain.008):
     *   - pain.008.001.02 (aeltere Version)
     *   - pain.008.001.08 (empfohlen)
     *
     * Ueberweisung (pain.001):
     *   - pain.001.001.03 (aeltere Version)
     *   - pain.001.001.08 (neuere Version)
     *   - pain.001.001.09 (empfohlen)
     *
     * Dazu je ein oesterreichisches PSA-Profil (pain.008.001.08.austrian.004,
     * pain.001.001.09.austrian.005): gleicher Namespace wie das ISO-Basisformat,
     * aber mit den Einschraenkungen der Payment Services Austria.
     *
     * @param {string} type - 'directDebit' oder 'transfer'
     */
    function updatePainFormatOptions(type) {
        // Default weiterhin auf .02/.03: Alle angebotenen Formate erzeugen
        // inzwischen schema-valides XML (per XSD in tests/xsd/ abgesichert),
        // aber die Bank-SEITE unterstuetzt .08/.09 noch nicht flaechendeckend –
        // die Umstellung der deutschen Kreditwirtschaft laeuft. .02/.03 wird
        // dagegen ueberall akzeptiert und bleibt deshalb die sichere Vorauswahl.
        const options = type === 'directDebit' ? [
            { value: 'pain.008.001.02', text: 'pain.008.001.02 – Standard, von deutschen Banken akzeptiert', selected: true },
            { value: 'pain.008.001.08', text: 'pain.008.001.08 – neueres Schema, nur auf Wunsch der Bank' },
            { value: 'pain.008.001.08.austrian.004', text: 'pain.008.001.08 – Österreich (PSA austrian.004)' }
        ] : [
            { value: 'pain.001.001.03', text: 'pain.001.001.03 – Standard, von deutschen Banken akzeptiert', selected: true },
            { value: 'pain.001.001.08', text: 'pain.001.001.08 – neueres Schema' },
            { value: 'pain.001.001.09', text: 'pain.001.001.09 – neuestes Schema, nur auf Wunsch der Bank' },
            { value: 'pain.001.001.09.austrian.005', text: 'pain.001.001.09 – Österreich (PSA austrian.005)' }
        ];

        // Dropdown leeren und mit neuen Optionen befuellen
        painFormatSelect.innerHTML = '';
        options.forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.textContent = opt.text;
            if (opt.selected) option.selected = true;
            painFormatSelect.appendChild(option);
        });
    }

    // ============================================================
    // Validierungsfunktionen
    // ============================================================
    // Jede Funktion wird bei 'input'/'change' Events aufgerufen und
    // zeigt visuelles Feedback (gruen/rot + Nachricht) am jeweiligen Feld.

    /**
     * Validiert eine IBAN: Format-Pruefung und Laengen-Check.
     * Format: 2 Buchstaben (Laendercode) + 2 Ziffern (Pruefziffer) + 1-30 alphanumerische Zeichen
     * Laenge: 15-34 Zeichen
     *
     * Hinweis: Die echte Mod-97-Pruefziffer wird in sepa.min.js bei der XML-Generierung geprueft.
     * Hier erfolgt nur eine Vorpruefung fuer sofortiges UI-Feedback.
     *
     * @param {Event} e - Input-Event mit e.target als Eingabefeld
     */
    function validateIBAN(e) {
        const input = e.target;
        const iban = input.value.replace(/\s/g, '').toUpperCase();

        // Leeres Feld: Validierungsstatus zuruecksetzen
        if (iban.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        // IBAN-Format pruefen (Basis-Regex + Laengencheck)
        const ibanRegex = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$/;
        const isValid = ibanRegex.test(iban) && iban.length >= 15 && iban.length <= 34;

        if (isValid) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            showValidationMessage(input, '✓ Gültige IBAN', 'success');
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Diese IBAN ist ungültig. Bitte Länge und Prüfziffer kontrollieren.', 'error');
        }
    }

    /**
     * Validiert einen BIC (Bank Identifier Code).
     * Format: 6 Buchstaben + 2 alphanumerische Zeichen + optional 3 alphanumerische Zeichen
     * Laenge: 8 oder 11 Zeichen
     *
     * @param {Event} e - Input-Event
     */
    function validateBIC(e) {
        const input = e.target;
        const bic = input.value.trim().toUpperCase();

        if (bic.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        const bicRegex = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
        const isValid = bicRegex.test(bic);

        if (isValid) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            showValidationMessage(input, '✓ Gültiger BIC', 'success');
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Ein BIC hat 8 oder 11 Zeichen, z. B. COBADEFFXXX.', 'error');
        }
    }

    /**
     * Validiert einen Betrag.
     * Erlaubt: 0.01 bis 999.999.999,99 EUR
     *
     * @param {Event} e - Input-Event
     */
    function validateAmount(e) {
        const input = e.target;
        const amount = parseFloat(input.value);

        if (input.value.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        if (!isNaN(amount) && amount >= 0.01 && amount <= 999999999.99) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            removeValidationMessage(input);
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Bitte einen Betrag zwischen 0,01 € und 999.999.999,99 € angeben.', 'error');
        }
    }

    /**
     * Validiert Namensfelder (2-70 Zeichen, SEPA-konform).
     *
     * @param {Event} e - Input-Event
     */
    function validateName(e) {
        const input = e.target;
        const name = input.value.trim();

        if (name.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        if (name.length >= 2 && name.length <= 70) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            removeValidationMessage(input);
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Der Name muss 2 bis 70 Zeichen lang sein.', 'error');
        }
    }

    /**
     * Validiert den Verwendungszweck (max. 140 Zeichen lt. SEPA-Standard).
     *
     * @param {Event} e - Input-Event
     */
    function validateRemittance(e) {
        const input = e.target;
        const text = input.value.trim();

        if (text.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        if (text.length >= 1 && text.length <= 140) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            showValidationMessage(input, `${text.length} von 140 Zeichen`, 'success');
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Der Verwendungszweck darf höchstens 140 Zeichen haben.', 'error');
        }
    }

    /**
     * Validiert die Referenz bzw. Mandatsreferenz.
     * Bei Lastschrift: Pflichtfeld (1-35 Zeichen)
     * Bei Ueberweisung: Optional (0-35 Zeichen)
     *
     * @param {Event} e - Input-Event
     */
    function validateReference(e) {
        const input = e.target;
        const ref = input.value.trim();

        // Bei Ueberweisung ist das Feld optional - leeres Feld ist ok
        if (ref.length === 0 && currentPaymentType !== 'directDebit') {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        if (ref.length >= 1 && ref.length <= 35) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            removeValidationMessage(input);
        } else if (ref.length > 35) {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Höchstens 35 Zeichen.', 'error');
        } else if (currentPaymentType === 'directDebit') {
            // Bei Lastschrift: Leeres Feld ist ein Fehler
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Bei Lastschriften ist die Mandatsreferenz Pflicht.', 'error');
        }
    }

    /**
     * Validiert die Glaeubigeor-Identifikationsnummer.
     * Format: 2 Buchstaben (Land) + 2 Ziffern (Pruefziffer) + 3 alphanumerisch + 11 Ziffern
     * Beispiel: DE98ZZZ09999999999
     *
     * @param {Event} e - Input-Event
     */
    function validateCreditorId(e) {
        const input = e.target;
        const id = input.value.trim().toUpperCase();

        if (id.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        // Deutsches Glaeubigeor-ID-Format
        const creditorIdRegex = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{3}[0-9]{11}$/;
        const isValid = creditorIdRegex.test(id);

        if (isValid) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            showValidationMessage(input, '✓ Gültige Gläubiger-ID', 'success');
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Diese Gläubiger-ID ist ungültig, Format z. B. DE98ZZZ09999999999.', 'error');
        }
    }

    /**
     * Validiert das Ausfuehrungsdatum (muss in der Zukunft liegen).
     * Zeigt die Differenz in Tagen zum heutigen Datum an.
     *
     * @param {Event} e - Input-Event
     */
    function validateDate(e) {
        const input = e.target;
        const dateValue = input.value;

        if (dateValue.length === 0) {
            input.classList.remove('valid', 'invalid');
            removeValidationMessage(input);
            return;
        }

        // Beide Daten als lokale Mitternacht: new Date('JJJJ-MM-TT') waere UTC
        // und liess "morgen" in Deutschland als "in 2 Tagen" erscheinen.
        const selectedDate = new Date(dateValue + 'T00:00:00');
        const today = new Date();
        today.setHours(0, 0, 0, 0);  // Nur Datum vergleichen, ohne Uhrzeit

        if (selectedDate >= today) {
            input.classList.remove('invalid');
            input.classList.add('valid');
            // round statt ceil: Die Zeitumstellung macht einen Tag 23 oder 25 Stunden lang.
            const daysDiff = Math.round((selectedDate - today) / (1000 * 60 * 60 * 24));
            showValidationMessage(input, daysDiff === 0 ? 'Heute' : `In ${daysDiff} Tag${daysDiff !== 1 ? 'en' : ''}`, 'success');
        } else {
            input.classList.remove('valid');
            input.classList.add('invalid');
            showValidationMessage(input, 'Das Datum darf nicht in der Vergangenheit liegen.', 'error');
        }
    }

    /**
     * Validiert Select-Felder (visuelles Feedback bei gueliger Auswahl).
     *
     * @param {Event} e - Change-Event
     */
    function validateSelect(e) {
        const select = e.target;

        if (select.value && select.value !== '') {
            select.classList.remove('invalid');
            select.classList.add('valid');
        } else {
            select.classList.remove('valid');
            select.classList.add('invalid');
        }
    }

    // ============================================================
    // Validierungs-UI-Hilfsfunktionen
    // ============================================================

    /**
     * Zeigt eine Validierungsnachricht unterhalb eines Eingabefeldes an.
     *
     * @param {HTMLElement} input - Das Eingabefeld
     * @param {string} message - Nachrichtentext
     * @param {string} type - 'success' (gruen) oder 'error' (rot)
     */
    function showValidationMessage(input, message, type) {
        // Vorherige Nachricht entfernen
        removeValidationMessage(input);

        const msgDiv = document.createElement('div');
        msgDiv.className = `validation-message ${type}`;
        msgDiv.textContent = message;
        msgDiv.dataset.validationFor = input.id || input.name;

        input.parentElement.appendChild(msgDiv);
    }

    /**
     * Entfernt die Validierungsnachricht unter einem Eingabefeld.
     *
     * @param {HTMLElement} input - Das Eingabefeld
     */
    function removeValidationMessage(input) {
        const existingMsg = input.parentElement.querySelector('.validation-message');
        if (existingMsg) {
            existingMsg.remove();
        }
    }

    /**
     * Validiert alle Formularfelder (wird nach dem Laden der Konfiguration aufgerufen).
     * Simuliert Input-Events fuer alle vorausgefuellten Felder.
     */
    function validateAllFields() {
        // IBAN-Felder
        if (manualIBAN.value) validateIBAN({ target: manualIBAN });
        if (creditorIBANInput.value) validateIBAN({ target: creditorIBANInput });
        if (debtorIBANInput.value) validateIBAN({ target: debtorIBANInput });

        // BIC-Felder
        if (manualBIC.value) validateBIC({ target: manualBIC });
        if (creditorBICInput.value) validateBIC({ target: creditorBICInput });
        if (debtorBICInput.value) validateBIC({ target: debtorBICInput });

        // Name-Felder
        if (manualName.value) validateName({ target: manualName });
        if (creditorNameInput.value) validateName({ target: creditorNameInput });
        if (debtorNameInput.value) validateName({ target: debtorNameInput });
        if (initiatorNameInput.value) validateName({ target: initiatorNameInput });

        // Betrag
        if (manualAmount.value) validateAmount({ target: manualAmount });

        // Text-Felder
        if (manualRemittance.value) validateRemittance({ target: manualRemittance });
        if (manualReference.value) validateReference({ target: manualReference });
        if (creditorIdInput.value) validateCreditorId({ target: creditorIdInput });

        // Datum
        if (executionDateInput.value) validateDate({ target: executionDateInput });

        // Select-Felder
        if (painFormatSelect.value) validateSelect({ target: painFormatSelect });
        if (sequenceTypeSelect.value) validateSelect({ target: sequenceTypeSelect });
        if (localInstrumentationSelect.value) validateSelect({ target: localInstrumentationSelect });
        if (batchBookingSelect.value) validateSelect({ target: batchBookingSelect });
    }

    // ============================================================
    // Manuelle Transaktions-Eingabe
    // ============================================================

    /**
     * Fuegt eine manuell eingegebene Transaktion zur Liste hinzu.
     * Validiert die Pflichtfelder, erstellt ein Transaktions-Objekt,
     * leert das Formular und aktualisiert die Vorschau.
     */
    function addManualTransaction() {
        // Pflichtfelder pruefen
        if (!manualName.value || !manualIBAN.value || !manualAmount.value || !manualRemittance.value) {
            showError('Bitte füllen Sie Name, IBAN, Betrag und Verwendungszweck aus.');
            return;
        }

        // Bei Lastschrift ist die Mandatsreferenz Pflicht
        if (currentPaymentType === 'directDebit' && !manualReference.value) {
            showError('Bitte geben Sie die Mandatsreferenz an – bei Lastschriften ist sie Pflicht.');
            return;
        }

        // Transaktions-Objekt erstellen
        const transaction = {
            name: manualName.value.trim(),
            iban: Zahlungen.cleanIban(manualIBAN.value),
            bic: manualBIC.value.trim().toUpperCase() || '',
            amount: parseFloat(manualAmount.value),
            remittanceInfo: manualRemittance.value.trim(),
            mandateId: manualReference.value.trim() || '',
            // Leer: Beim Erstellen der Datei gilt das heutige Datum, mit Hinweis.
            mandateSignatureDate: manualMandateDate.value
        };

        // Zur Transaktionsliste hinzufuegen
        currentTransactions.push(transaction);

        // Formular leeren
        manualName.value = '';
        manualIBAN.value = '';
        manualBIC.value = '';
        manualAmount.value = '';
        manualRemittance.value = '';
        manualReference.value = '';
        manualMandateDate.value = '';

        // Validierungsstatus und -nachrichten zuruecksetzen
        [manualName, manualIBAN, manualBIC, manualAmount, manualRemittance, manualReference].forEach(field => {
            field.classList.remove('valid', 'invalid');
            removeValidationMessage(field);
        });

        // Vorschautabelle aktualisieren
        updatePreview();

        hideError();
        manualName.focus();

        // Erfolgs-Feedback anzeigen
        showSuccess(`Zahlung hinzugefügt. Die Liste enthält jetzt ${currentTransactions.length} Zahlung${currentTransactions.length === 1 ? '' : 'en'}.`);
    }

    // ============================================================
    // Excel-Datei-Import
    // ============================================================

    /**
     * Verarbeitet eine hochgeladene Excel-Datei (.xlsx/.xls): liest die
     * Arbeitsmappe und oeffnet den Import-Dialog. Dort markiert man den
     * Bereich mit den Zahlungen und ordnet die Spalten zu (siehe Abschnitt
     * "Excel-Import: Bereich und Spalten"); erst danach entstehen die
     * Transaktionen (applyImport).
     *
     * @param {Event} e - Change-Event des File-Inputs
     */
    async function handleFileSelect(e) {
        const file = e.target.files[0];
        if (!file) return;

        fileName.textContent = `Ausgewählt: ${file.name}`;
        hideError();

        try {
            // Excel-Datei als ArrayBuffer lesen und mit XLSX parsen.
            // Bewusst ohne cellDates: SheetJS liefert damit Date-Objekte auf lokaler
            // Mitternacht, die toISOString() in Deutschland auf den Vortag verschiebt.
            // Datumszellen bleiben so Seriennummern, die SEPA.toIsoDate() umrechnet.
            const xlsx = await ensureXlsx();
            const data = await file.arrayBuffer();
            const workbook = xlsx.read(data, { type: 'array' });
            const date1904 = Boolean(workbook.Workbook && workbook.Workbook.WBProps && workbook.Workbook.WBProps.date1904);

            const sheetNames = workbook.SheetNames.filter(n => ExcelMapping.readGrid(workbook.Sheets[n]).rows > 0);
            if (sheetNames.length === 0) {
                throw new Error('Die Excel-Datei enthält keine Daten.');
            }
            openImportDialog(workbook, sheetNames, date1904, file.name);
        } catch (error) {
            showError(`Die Datei konnte nicht gelesen werden: ${error.message}`);
            console.error(error);
        } finally {
            // Gleiche Datei erneut waehlbar machen (sonst feuert kein change-Event)
            fileInput.value = '';
        }
    }

    // ============================================================
    // Excel-Import: Bereich und Spalten
    // ============================================================
    //
    // Schritt 1 zeigt das Arbeitsblatt als Tabelle mit Spaltenbuchstaben und
    // Zeilennummern wie in Excel. Den Bereich markiert man mit der Maus
    // (ziehen oder Klick + Umschalt-Klick) oder ueber die Felder. Schritt 2
    // ordnet jeder Angabe eine Spalte zu und zeigt eine Vorschau. Bereich und
    // Zuordnung werden vorgeschlagen (ExcelMapping.detectRange/guessMapping),
    // bei der Vorlage reichen deshalb zwei Klicks.

    /** Mehr Zeilen zeigt die Tabelle nicht an; der Bereich darf groesser sein */
    const IMPORT_MAX_ROWS = 1000;
    const IMPORT_MAX_COLS = 100;

    const importDialog = document.getElementById('importDialog');
    const importEls = {
        step: document.getElementById('importStep'),
        title: document.getElementById('importTitle'),
        file: document.getElementById('importFile'),
        rangeStep: document.getElementById('importRangeStep'),
        mapStep: document.getElementById('importMapStep'),
        sheetField: document.getElementById('importSheetField'),
        sheet: document.getElementById('importSheet'),
        colFrom: document.getElementById('importColFrom'),
        colTo: document.getElementById('importColTo'),
        rowFrom: document.getElementById('importRowFrom'),
        rowTo: document.getElementById('importRowTo'),
        header: document.getElementById('importHeader'),
        detect: document.getElementById('importDetect'),
        rangeStatus: document.getElementById('importRangeStatus'),
        grid: document.getElementById('importGrid'),
        gridNote: document.getElementById('importGridNote'),
        mapping: document.getElementById('importMapping'),
        skipNoIban: document.getElementById('importSkipNoIban'),
        skipHint: document.getElementById('importSkipHint'),
        mapStatus: document.getElementById('importMapStatus'),
        preview: document.getElementById('importPreview'),
        error: document.getElementById('importError'),
        back: document.getElementById('importBack'),
        next: document.getElementById('importNext'),
        cancel: document.getElementById('importCancel'),
        close: document.getElementById('importClose')
    };

    /**
     * Zustand des offenen Dialogs: Arbeitsmappe, Raster des gewaehlten
     * Blatts, Bereich, Zuordnung und die Zellen der angezeigten Tabelle.
     */
    let importState = null;

    function openImportDialog(workbook, sheetNames, date1904, name) {
        importState = {
            workbook, sheetNames, date1904, name,
            fields: ExcelMapping.FIELDS[currentPaymentType],
            grid: null, range: null, mapping: null, mappingFor: '',
            cells: [], rowHeads: [], colHeads: [], shown: { rows: 0, cols: 0 },
            anchor: null, dragging: false, tapPending: false
        };

        importEls.skipNoIban.checked = false;
        importEls.file.textContent = `${name} · ${currentPaymentType === 'directDebit' ? 'Lastschrift' : 'Überweisung'}`;
        importEls.sheet.innerHTML = sheetNames
            .map(n => `<option value="${escapeAttr(n)}">${escapeAttr(n)}</option>`).join('');
        importEls.sheetField.hidden = sheetNames.length < 2;

        selectImportSheet(sheetNames[0]);
        showImportStep(1);
        importDialog.showModal();
    }

    function closeImportDialog(cancelled) {
        if (importDialog.open) importDialog.close();
        if (cancelled && importState) {
            fileName.textContent = `Import abgebrochen: ${importState.name}`;
        }
        importState = null;
        importEls.grid.innerHTML = '';
        importEls.preview.innerHTML = '';
    }

    function showImportStep(step) {
        importState.step = step;
        hideImportError();
        importEls.rangeStep.hidden = step !== 1;
        importEls.mapStep.hidden = step !== 2;
        importEls.back.hidden = step !== 2;
        importEls.step.textContent = `Schritt ${step} von 2`;
        importEls.title.textContent = step === 1
            ? 'Bereich mit Ihren Zahlungen markieren'
            : 'Spalten zuordnen';
        importEls.next.textContent = step === 1 ? 'Weiter zur Spaltenzuordnung' : 'Zahlungen übernehmen';
        importEls.next.classList.toggle('import__next--final', step === 2);
    }

    function showImportError(message) {
        importEls.error.textContent = message;
        importEls.error.hidden = false;
    }

    function hideImportError() {
        importEls.error.hidden = true;
        importEls.error.textContent = '';
    }

    // ---------- Schritt 1: Bereich ----------

    function selectImportSheet(sheetName) {
        const s = importState;
        s.sheetName = sheetName;
        s.grid = ExcelMapping.readGrid(s.workbook.Sheets[sheetName]);
        s.mapping = null;
        s.mappingFor = '';

        const cols = [];
        for (let c = 0; c < s.grid.cols; c++) {
            const letter = ExcelMapping.colName(c);
            cols.push(`<option value="${c}">${letter}</option>`);
        }
        importEls.colFrom.innerHTML = cols.join('');
        importEls.colTo.innerHTML = cols.join('');
        importEls.rowFrom.max = s.grid.rows;
        importEls.rowTo.max = s.grid.rows;

        renderImportGrid();
        const detected = ExcelMapping.detectRange(s.grid, s.fields)
            || { r0: 0, r1: s.grid.rows - 1, c0: 0, c1: s.grid.cols - 1, header: false };
        setImportRange(detected);
    }

    /** Baut die Tabelle des Arbeitsblatts einmal auf; markiert wird per Klasse */
    function renderImportGrid() {
        const s = importState;
        const rows = Math.min(s.grid.rows, IMPORT_MAX_ROWS);
        const cols = Math.min(s.grid.cols, IMPORT_MAX_COLS);
        s.shown = { rows, cols };

        const html = ['<table class="sheet"><thead><tr><th class="sheet__corner"></th>'];
        for (let c = 0; c < cols; c++) {
            html.push(`<th class="sheet__col" scope="col">${ExcelMapping.colName(c)}</th>`);
        }
        html.push('</tr></thead><tbody>');
        for (let r = 0; r < rows; r++) {
            html.push(`<tr><th class="sheet__row" scope="row">${r + 1}</th>`);
            const row = s.grid.cells[r];
            for (let c = 0; c < cols; c++) {
                html.push(`<td data-r="${r}" data-c="${c}">${escapeAttr(ExcelMapping.cellText(row[c]))}</td>`);
            }
            html.push('</tr>');
        }
        html.push('</tbody></table>');
        importEls.grid.innerHTML = html.join('');
        importEls.grid.scrollTop = 0;
        importEls.grid.scrollLeft = 0;

        const table = importEls.grid.firstChild;
        s.colHeads = Array.from(table.tHead.rows[0].cells).slice(1);
        s.rowHeads = Array.from(table.tBodies[0].rows).map(tr => tr.cells[0]);
        s.cells = Array.from(table.tBodies[0].rows).map(tr => Array.from(tr.cells).slice(1));
        s.painted = null;

        const hidden = [];
        if (s.grid.rows > rows) hidden.push(`die ersten ${rows.toLocaleString('de-DE')} von ${s.grid.rows.toLocaleString('de-DE')} Zeilen`);
        if (s.grid.cols > cols) hidden.push(`die ersten ${cols} von ${s.grid.cols} Spalten`);
        importEls.gridNote.hidden = hidden.length === 0;
        importEls.gridNote.textContent = hidden.length
            ? `Die Tabelle zeigt ${hidden.join(' und ')}. Einen größeren Bereich geben Sie über die Felder oben ein; übernommen wird der ganze Bereich.`
            : '';
    }

    function setImportRange(range) {
        const s = importState;
        s.range = ExcelMapping.normalizeRange(s.grid, range);
        importEls.colFrom.value = String(s.range.c0);
        importEls.colTo.value = String(s.range.c1);
        importEls.rowFrom.value = String(s.range.r0 + 1);
        importEls.rowTo.value = String(s.range.r1 + 1);
        importEls.header.checked = s.range.header;
        paintImportRange();
        hideImportError();
    }

    /**
     * Markiert den Bereich in der Tabelle. Neu gezeichnet wird nur das
     * Rechteck, das alten und neuen Bereich umfasst – beim Ziehen mit der
     * Maus aendert sich der Bereich bei jeder Zelle.
     */
    function paintImportRange() {
        const s = importState;
        const range = s.range;
        const old = s.painted || range;
        const rMax = s.shown.rows - 1;
        const cMax = s.shown.cols - 1;
        const r0 = Math.min(old.r0, range.r0);
        const r1 = Math.min(Math.max(old.r1, range.r1), rMax);
        const c0 = Math.min(old.c0, range.c0);
        const c1 = Math.min(Math.max(old.c1, range.c1), cMax);

        if (!s.painted) {
            // Erster Aufruf nach dem Aufbau: ganze Tabelle
            s.cells.forEach((row, r) => row.forEach((td, c) => paintCell(td, r, c)));
        } else {
            for (let r = r0; r <= r1; r++) {
                for (let c = c0; c <= c1; c++) paintCell(s.cells[r][c], r, c);
            }
        }
        s.rowHeads.forEach((th, r) => th.classList.toggle('is-in', r >= range.r0 && r <= range.r1));
        s.colHeads.forEach((th, c) => th.classList.toggle('is-in', c >= range.c0 && c <= range.c1));
        s.painted = { ...range };

        const dataRows = range.r1 - range.r0 + 1 - (range.header ? 1 : 0);
        const colsCount = range.c1 - range.c0 + 1;
        importEls.rangeStatus.innerHTML =
            `Markiert: <strong class="code">${ExcelMapping.rangeLabel(range)}</strong> – ` +
            `${Math.max(dataRows, 0).toLocaleString('de-DE')} Datenzeile${dataRows === 1 ? '' : 'n'}, ` +
            `${colsCount} Spalte${colsCount === 1 ? '' : 'n'}` +
            (range.header ? `, Überschriften in Zeile ${range.r0 + 1}` : '');

        function paintCell(td, r, c) {
            const inside = r >= range.r0 && r <= range.r1 && c >= range.c0 && c <= range.c1;
            td.classList.toggle('is-in', inside);
            td.classList.toggle('is-head', inside && range.header && r === range.r0);
        }
    }

    function cellFromEvent(e) {
        const td = e.target.closest && e.target.closest('td[data-r]');
        return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null;
    }

    function rangeFromCells(a, b) {
        return {
            r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r),
            c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c),
            header: importEls.header.checked
        };
    }

    // Maus: ziehen markiert, Umschalt-Klick erweitert vom Ausgangspunkt.
    // Touch: Ziehen scrollt die Tabelle; erstes Tippen setzt den Anfang,
    // zweites das Ende.
    importEls.grid.addEventListener('pointerdown', e => {
        if (!importState) return;
        const cell = cellFromEvent(e);
        if (!cell) return;
        if (e.pointerType === 'touch') return;
        if (e.button !== 0) return;
        e.preventDefault();
        const s = importState;
        if (e.shiftKey && s.anchor) {
            setImportRange(rangeFromCells(s.anchor, cell));
        } else {
            s.anchor = cell;
            setImportRange(rangeFromCells(cell, cell));
        }
        s.dragging = true;
        importEls.grid.classList.add('is-dragging');
    });

    importEls.grid.addEventListener('pointerover', e => {
        if (!importState || !importState.dragging) return;
        const cell = cellFromEvent(e);
        if (cell) setImportRange(rangeFromCells(importState.anchor, cell));
    });

    window.addEventListener('pointerup', () => {
        if (importState) importState.dragging = false;
        importEls.grid.classList.remove('is-dragging');
    });

    importEls.grid.addEventListener('click', e => {
        if (!importState || e.pointerType !== 'touch') return;
        const cell = cellFromEvent(e);
        if (!cell) return;
        const s = importState;
        if (s.tapPending && s.anchor) {
            setImportRange(rangeFromCells(s.anchor, cell));
            s.tapPending = false;
        } else {
            s.anchor = cell;
            s.tapPending = true;
            setImportRange(rangeFromCells(cell, cell));
        }
    });

    importEls.sheet.addEventListener('change', () => selectImportSheet(importEls.sheet.value));

    [importEls.colFrom, importEls.colTo, importEls.rowFrom, importEls.rowTo, importEls.header].forEach(el =>
        el.addEventListener('change', () => {
            if (!importState) return;
            const rowValue = (input, fallback) => {
                const n = parseInt(input.value, 10);
                return Number.isFinite(n) ? n - 1 : fallback;
            };
            setImportRange({
                c0: Number(importEls.colFrom.value),
                c1: Number(importEls.colTo.value),
                r0: rowValue(importEls.rowFrom, importState.range.r0),
                r1: rowValue(importEls.rowTo, importState.range.r1),
                header: importEls.header.checked
            });
        }));

    importEls.detect.addEventListener('click', () => {
        if (!importState) return;
        const detected = ExcelMapping.detectRange(importState.grid, importState.fields);
        if (detected) setImportRange(detected);
    });

    // ---------- Schritt 2: Spalten ----------

    function goToMapping() {
        const s = importState;
        const range = s.range;
        if (range.header && range.r1 === range.r0) {
            showImportError('Der Bereich enthält nur die Überschriftenzeile. Markieren Sie auch die Zeilen mit den Zahlungen.');
            return;
        }
        s.columns = ExcelMapping.columnsOf(s.grid, range);

        // Zuordnung nur neu vorschlagen, wenn sich Blatt, Bereich oder die
        // Ueberschriften-Einstellung geaendert haben – sonst bliebe eine
        // eigene Auswahl beim Zurueck- und Weiterblaettern nicht erhalten.
        const key = `${s.sheetName}|${ExcelMapping.rangeLabel(range)}|${range.header}`;
        if (s.mappingFor !== key) {
            s.mapping = ExcelMapping.guessMapping(s.columns, s.fields);
            s.mappingFor = key;
            s.nameSplit = ExcelMapping.usesNameParts(s.mapping);
            s.nameOrder = 'first-last';
            s.savedName = null;
            s.savedParts = null;
        }

        renderMapping();
        renderMappingPreview();
        showImportStep(2);
    }

    function columnLabel(col) {
        const text = col.header || (col.sample ? `z. B. ${col.sample}` : 'leer');
        const short = text.length > 40 ? `${text.slice(0, 39)}…` : text;
        return `${col.letter} – ${short}`;
    }

    function columnSelect(key, label, required) {
        const s = importState;
        const options = [`<option value="">${required ? '– bitte wählen –' : '– keine –'}</option>`]
            .concat(s.columns.map(col =>
                `<option value="${col.index}"${s.mapping[key] === col.index ? ' selected' : ''}>${escapeAttr(columnLabel(col))}</option>`));
        const tag = required ? '' : ' <span class="optional">optional</span>';
        return `<div class="field">
                <label for="map_${key}">${label}${tag}</label>
                <select id="map_${key}" data-key="${key}">${options.join('')}</select>
            </div>`;
    }

    /**
     * Der Name steht entweder in einer Spalte oder in zwei (Vor- und
     * Nachname); dann setzt buildRecords ihn in der gewaehlten Reihenfolge
     * zusammen.
     */
    function renderNameField() {
        const s = importState;
        const split = s.nameSplit;
        const cols = split
            ? columnSelect('firstName', 'Vorname', true) + columnSelect('lastName', 'Nachname', true) +
              `<div class="field">
                <label for="importNameOrder">Reihenfolge im Namen</label>
                <select id="importNameOrder">
                    <option value="first-last"${s.nameOrder === 'first-last' ? ' selected' : ''}>Max Mustermann</option>
                    <option value="last-first"${s.nameOrder === 'last-first' ? ' selected' : ''}>Mustermann, Max</option>
                </select>
              </div>`
            : columnSelect('name', 'Spalte mit dem Namen', true);
        return `<fieldset class="import__name">
                <legend>Name</legend>
                <div class="import__name-mode" role="radiogroup">
                    <label class="import__check"><input type="radio" name="importNameMode" value="single"${split ? '' : ' checked'}> steht in einer Spalte</label>
                    <label class="import__check"><input type="radio" name="importNameMode" value="split"${split ? ' checked' : ''}> aus Vor- und Nachname zusammensetzen</label>
                </div>
                <div class="import__name-cols">${cols}</div>
            </fieldset>`;
    }

    function renderMapping() {
        const s = importState;
        importEls.mapping.innerHTML = s.fields.map(f =>
            f.key === 'name' ? renderNameField() : columnSelect(f.key, f.label, f.required)).join('');
    }

    /** Wechsel zwischen einer Spalte und Vor-/Nachname; die letzte Wahl bleibt erhalten */
    function setNameSplit(split) {
        const s = importState;
        if (split === s.nameSplit) return;
        const m = s.mapping;
        if (split) {
            s.savedName = m.name;
            m.name = null;
            m.firstName = s.savedParts ? s.savedParts.firstName : null;
            m.lastName = s.savedParts ? s.savedParts.lastName : null;
        } else {
            s.savedParts = { firstName: m.firstName, lastName: m.lastName };
            m.firstName = null;
            m.lastName = null;
            m.name = s.savedName;
        }
        s.nameSplit = split;
        renderMapping();
        renderMappingPreview();
    }

    /** Optionen fuer buildRecords */
    function recordOptions() {
        return { nameOrder: importState.nameOrder };
    }

    /** Zeilen des Bereichs, auf Wunsch ohne die Zeilen ohne IBAN */
    function importRecords() {
        const s = importState;
        const all = ExcelMapping.buildRecords(s.grid, s.range, s.mapping, recordOptions());
        return ExcelMapping.filterRecords(all, { skipWithoutIban: importEls.skipNoIban.checked });
    }

    function renderSkipHint(skipped) {
        const s = importState;
        if (s.mapping.iban === null) {
            importEls.skipHint.textContent = 'Wirkt, sobald eine Spalte für die IBAN zugeordnet ist.';
        } else if (!importEls.skipNoIban.checked) {
            const all = ExcelMapping.buildRecords(s.grid, s.range, s.mapping, recordOptions());
            const without = ExcelMapping.filterRecords(all, { skipWithoutIban: true }).skipped.length;
            importEls.skipHint.textContent = without
                ? `${without} Zeile${without === 1 ? '' : 'n'} im Bereich ${without === 1 ? 'hat' : 'haben'} keine IBAN.`
                : 'Alle Zeilen im Bereich haben eine IBAN.';
        } else {
            importEls.skipHint.textContent = skipped.length
                ? `${skipped.length} Zeile${skipped.length === 1 ? '' : 'n'} ohne IBAN ${skipped.length === 1 ? 'wird' : 'werden'} ausgelassen (Excel-Zeile${skipped.length === 1 ? '' : 'n'} ${skipped.slice(0, 10).map(r => r.excelRow).join(', ')}${skipped.length > 10 ? ' …' : ''}).`
                : 'Keine Zeile ohne IBAN im Bereich.';
        }
    }

    importEls.skipNoIban.addEventListener('change', () => {
        if (!importState) return;
        hideImportError();
        renderMappingPreview();
    });

    importEls.mapping.addEventListener('change', e => {
        if (!importState) return;
        if (e.target.name === 'importNameMode') {
            setNameSplit(e.target.value === 'split');
            return;
        }
        if (e.target.id === 'importNameOrder') {
            importState.nameOrder = e.target.value;
            renderMappingPreview();
            return;
        }
        const select = e.target.closest('select[data-key]');
        if (!select) return;
        importState.mapping[select.dataset.key] = select.value === '' ? null : Number(select.value);
        hideImportError();
        renderMappingPreview();
    });

    /** Zeigt die ersten Zahlungen so, wie sie in die Liste uebernommen werden */
    function renderMappingPreview() {
        const s = importState;
        const { kept: records, skipped } = importRecords();
        renderSkipHint(skipped);
        const transactions = records.map(rec => recordToTransaction(rec, s.date1904));
        const mapped = s.fields.filter(f => f.key === 'name'
            ? s.mapping.name !== null || ExcelMapping.usesNameParts(s.mapping)
            : s.mapping[f.key] !== null);

        if (mapped.length === 0) {
            importEls.mapStatus.textContent = 'Noch keine Spalte zugeordnet.';
            importEls.preview.innerHTML = '';
            return;
        }

        const unreadable = transactions.filter(t => t.amountUnreadable).length;
        const total = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
        importEls.mapStatus.textContent =
            `${transactions.length} Zahlung${transactions.length === 1 ? '' : 'en'} im Bereich` +
            (s.mapping.amount !== null ? `, Summe ${formatCurrency(total)}` : '') +
            (unreadable ? `. Achtung: ${unreadable} Betr${unreadable === 1 ? 'ag ist' : 'äge sind'} nicht lesbar.` : '.');

        const cell = (f, t) => {
            switch (f.key) {
                case 'amount':
                    return t.amountUnreadable
                        ? `<td class="num is-bad">„${escapeAttr(String(t.amountRaw))}“ nicht lesbar</td>`
                        : `<td class="num">${formatCurrency(t.amount)}</td>`;
                case 'iban': return `<td class="code">${escapeAttr(formatIban(t.iban))}</td>`;
                case 'bic': return `<td class="code">${escapeAttr(t.bic)}</td>`;
                case 'mandateSignatureDate': return `<td>${escapeAttr(mandateDateLabel(t.mandateSignatureDate || ''))}</td>`;
                default: return `<td>${escapeAttr(t[f.key] || '')}</td>`;
            }
        };
        const shown = transactions.slice(0, 8);
        const head = `<tr><th scope="col" class="num">Zeile</th>${mapped.map(f =>
            `<th scope="col"${f.key === 'amount' ? ' class="num"' : ''}>${f.label}</th>`).join('')}</tr>`;
        const body = shown.map(t =>
            `<tr><td class="num">${t.excelRow}</td>${mapped.map(f => cell(f, t)).join('')}</tr>`).join('');
        const more = transactions.length > shown.length
            ? `<tr><td colspan="${mapped.length + 1}" class="import__more">… und ${transactions.length - shown.length} weitere</td></tr>`
            : '';
        importEls.preview.innerHTML = `<table><thead>${head}</thead><tbody>${body}${more}</tbody></table>`;
    }

    /**
     * Wandelt die Rohwerte einer Excel-Zeile in eine Transaktion um –
     * dieselbe Aufbereitung wie bei der manuellen Eingabe: IBAN ohne
     * Leerzeichen, IBAN/BIC in Grossbuchstaben, Datum als ISO-Datum.
     */
    function recordToTransaction(rec, date1904) {
        // Excel-Zellen koennen Numbers sein (z.B. Referenz "12345") – die
        // SEPA-Validierung erwartet Strings und ruft .match() auf.
        const str = v => (v === null || v === undefined) ? '' : String(v).trim();
        const v = rec.values;

        const hasAmount = v.amount !== undefined;
        const amount = hasAmount ? ExcelMapping.parseAmount(v.amount) : 0;
        const transaction = {
            excelRow: rec.excelRow,
            name: str(v.name),
            iban: Zahlungen.cleanIban(v.iban),
            bic: str(v.bic).replace(/\s/g, '').toUpperCase(),
            // Nicht lesbare Betraege werden 0 und beim Import gemeldet; die
            // Pruefung beim Erstellen der Datei lehnt 0 ab.
            amount: Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0,
            amountUnreadable: hasAmount && !Number.isFinite(amount),
            amountRaw: v.amount,
            remittanceInfo: str(v.remittanceInfo),
            mandateId: str(v.mandateId)
        };

        if (currentPaymentType === 'directDebit') {
            // Nicht lesbare Werte bleiben stehen: Die Vorschau zeigt sie,
            // und beim Erstellen der Datei meldet die Pruefung die Zeile.
            const iso = SEPA.toIsoDate(v.mandateSignatureDate, date1904);
            transaction.mandateSignatureDate = iso === null ? v.mandateSignatureDate : iso;
        }
        return transaction;
    }

    /** Schritt 2 abschliessen: Zahlungen in die Liste uebernehmen */
    function applyImport() {
        const s = importState;
        const missing = [];
        s.fields.filter(f => f.required).forEach(f => {
            if (f.key !== 'name') {
                if (s.mapping[f.key] === null) missing.push(f.label);
            } else if (!s.nameSplit) {
                if (s.mapping.name === null) missing.push('Name');
            } else {
                if (s.mapping.firstName === null) missing.push('Vorname');
                if (s.mapping.lastName === null) missing.push('Nachname');
            }
        });
        if (missing.length) {
            showImportError(`Bitte ordnen Sie noch eine Spalte zu für: ${missing.join(', ')}.`);
            return;
        }

        const { kept: records, skipped } = importRecords();
        if (records.length === 0) {
            showImportError(skipped.length
                ? 'Nach dem Auslassen der Zeilen ohne IBAN bleibt keine Zahlung übrig.'
                : 'In den zugeordneten Spalten des Bereichs stehen keine Daten.');
            return;
        }
        const transactions = records.map(rec => recordToTransaction(rec, s.date1904));
        if (transactions.every(t => !t.iban)) {
            showImportError('Die Spalte für die IBAN ist in allen Zeilen leer. Prüfen Sie die Zuordnung.');
            return;
        }
        if (transactions.every(t => !t.name)) {
            showImportError('Die Spalte für den Namen ist in allen Zeilen leer. Prüfen Sie die Zuordnung.');
            return;
        }

        const incompleteRows = transactions.filter(t => !t.iban || !t.name).map(t => t.excelRow);
        const badAmountRows = transactions.filter(t => t.amountUnreadable).map(t => t.excelRow);

        // Hilfsangaben fuer Dialog und Meldungen nicht in die Liste uebernehmen
        currentTransactions = transactions.map(({ excelRow, amountUnreadable, amountRaw, ...t }) => t);
        closeImportDialog(false);
        updatePreview();

        const problems = [];
        if (incompleteRows.length) {
            problems.push(`${excelRowList(incompleteRows)} fehlt Name oder IBAN.`);
        }
        if (badAmountRows.length) {
            problems.push(`${excelRowList(badAmountRows)} ist der Betrag nicht lesbar.`);
        }
        if (problems.length) {
            showError(`${problems.join(' ')} Die übrigen Zeilen wurden importiert. Korrigieren Sie die Angaben und laden Sie die Datei erneut hoch, oder entfernen Sie die Zeilen aus der Liste.`);
        } else {
            const skippedNote = skipped.length
                ? ` ${skipped.length} Zeile${skipped.length === 1 ? '' : 'n'} ohne IBAN ausgelassen.`
                : '';
            showSuccess(`${transactions.length} Zahlung${transactions.length === 1 ? '' : 'en'} aus der Excel-Datei übernommen.${skippedNote}`,
                skipped.length ? 'info' : undefined);
        }
        if (problems.length && skipped.length) {
            showSuccess(`${skipped.length} Zeile${skipped.length === 1 ? '' : 'n'} ohne IBAN ausgelassen.`, 'info');
        }
    }

    importEls.next.addEventListener('click', () => {
        if (!importState) return;
        if (importState.step === 1) goToMapping();
        else applyImport();
    });
    importEls.back.addEventListener('click', () => importState && showImportStep(1));
    importEls.cancel.addEventListener('click', () => closeImportDialog(true));
    importEls.close.addEventListener('click', () => closeImportDialog(true));
    // Escape-Taste: Der Browser schliesst den Dialog selbst
    importDialog.addEventListener('cancel', e => {
        e.preventDefault();
        closeImportDialog(true);
    });

    /** "In Excel-Zeile 4" bzw. "In Excel-Zeile 4, 7 und 9" (hoechstens zehn Nummern) */
    function excelRowList(rows) {
        const shown = rows.slice(0, 10);
        const rest = rows.length - shown.length;
        let list = shown.length > 1
            ? `${shown.slice(0, -1).join(', ')} und ${shown[shown.length - 1]}`
            : String(shown[0]);
        if (rest > 0) list = `${shown.join(', ')} und ${rest} weiteren`;
        return `In Excel-Zeile${rows.length > 1 ? 'n' : ''} ${list}`;
    }

    /** Text sicher in HTML und Attribute einsetzen (schneller als escapeHtml fuer viele Zellen) */
    function escapeAttr(text) {
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // ============================================================
    // Vorschautabelle
    // ============================================================

    /**
     * Aktualisiert die Vorschautabelle mit allen aktuellen Transaktionen.
     * Zeigt Zusammenfassung (Anzahl, Gesamtbetrag) und eine Tabelle mit
     * allen Transaktionen inkl. Loeschen-Button.
     *
     * Wird nach jeder Aenderung der Liste aufgerufen und verwirft deshalb den
     * Stand fuer Rueckgaengig: Er wuerde sonst neuere Daten ueberschreiben,
     * etwa nach einem weiteren Import.
     */
    function updatePreview() {
        updateFileSummary();
        if (bulkUndoList) {
            bulkUndoList = null;
            bulkUndo.hidden = true;
        }

        // Keine Transaktionen: Vorschau ausblenden
        if (currentTransactions.length === 0) {
            previewSection.style.display = 'none';
            return;
        }

        previewSection.style.display = '';

        // Zusammenfassung berechnen und anzeigen
        const totalAmount = currentTransactions.reduce((sum, t) => sum + t.amount, 0);
        const count = currentTransactions.length;
        summary.textContent = `${count} Zahlung${count === 1 ? '' : 'en'}, zusammen ${formatCurrency(totalAmount)}`;
        renderIbanSummary();

        // Tabellenzeilen erstellen: Name mit IBAN darunter, Verwendungszweck
        // mit Referenz darunter – so passt die Liste ohne seitliches Scrollen.
        // Frueher fehlte bei Ueberweisungen die Referenzzelle, und die Spalten
        // rutschten gegenueber dem Tabellenkopf um eine nach links.
        const isDD = currentPaymentType === 'directDebit';
        const refLabel = isDD ? 'Mandatsreferenz' : 'Referenz';
        previewBody.innerHTML = '';
        currentTransactions.forEach((t, index) => {
            const row = document.createElement('tr');
            // Das Mandatsdatum steht auch hier, damit es vor dem Download prüfbar ist.
            const refParts = [];
            if (t.mandateId) refParts.push(`${refLabel}: ${t.mandateId}`);
            if (isDD) refParts.push(`Mandatsdatum: ${mandateDateLabel(t.mandateSignatureDate)}`);
            const ref = refParts.length
                ? `<span class="cell-sub">${escapeHtml(refParts.join(' · '))}</span>`
                : '';
            row.innerHTML = `
                <td class="num">${index + 1}</td>
                <td><span class="cell-main">${escapeHtml(t.name)}</span><span class="cell-sub code">${escapeHtml(formatIban(t.iban))}</span>${ibanStateHtml(t.iban)}</td>
                <td><span class="cell-main">${escapeHtml(t.remittanceInfo)}</span>${ref}</td>
                <td class="num">${formatCurrency(t.amount)}</td>
                <td class="action"><button type="button" class="btn-remove btn-edit" data-edit="${index}" aria-label="Zahlung ${index + 1} bearbeiten">Bearbeiten</button><button type="button" class="btn-remove" onclick="removeTransaction(${index})" aria-label="Zahlung ${index + 1} entfernen">Entfernen</button></td>
            `;
            if (!Zahlungen.ibanStatus(t.iban).valid) row.classList.add('row--invalid');
            previewBody.appendChild(row);
        });
    }

    /**
     * Globale Funktion zum Entfernen einer Transaktion aus der Liste.
     * Wird ueber onclick-Attribut in den Tabellenzeilen aufgerufen.
     *
     * @param {number} index - Index der zu entfernenden Transaktion
     */
    window.removeTransaction = function(index) {
        currentTransactions.splice(index, 1);
        updatePreview();
    };

    // ============================================================
    // Zahlungsliste: IBAN-Pruefung, Bearbeiten, Verwendungszweck fuer alle
    // ============================================================

    const ibanSummary = document.getElementById('ibanSummary');
    const bulkRemittance = document.getElementById('bulkRemittance');
    const bulkOnlyEmpty = document.getElementById('bulkOnlyEmpty');
    const bulkApply = document.getElementById('bulkApply');
    const bulkUndo = document.getElementById('bulkUndo');

    /** Zeigt ueber der Liste, ob alle IBANs gueltig sind */
    function renderIbanSummary() {
        const bad = currentTransactions
            .map((t, i) => ({ nr: i + 1, status: Zahlungen.ibanStatus(t.iban) }))
            .filter(x => !x.status.valid);
        const count = currentTransactions.length;
        ibanSummary.classList.toggle('iban-summary--bad', bad.length > 0);
        if (bad.length === 0) {
            ibanSummary.textContent = count === 1
                ? 'Die IBAN ist gültig.'
                : `Alle ${count} IBANs sind gültig.`;
            return;
        }
        const nrs = bad.slice(0, 10).map(x => x.nr).join(', ') + (bad.length > 10 ? ' …' : '');
        ibanSummary.textContent =
            `${bad.length} von ${count} IBANs ${bad.length === 1 ? 'ist' : 'sind'} ungültig (Nr. ${nrs}). ` +
            'Korrigieren Sie sie mit „Bearbeiten“, bevor Sie die Datei erstellen.';
    }

    /** IBAN-Status als kleine Zeile unter der IBAN */
    function ibanStateHtml(iban) {
        const status = Zahlungen.ibanStatus(iban);
        return status.valid
            ? '<span class="iban-state iban-state--ok">✓ IBAN gültig</span>'
            : `<span class="iban-state iban-state--bad">✗ IBAN ungültig: ${escapeHtml(status.reason)}</span>`;
    }

    // Knoepfe in der Liste: Bearbeiten
    previewBody.addEventListener('click', e => {
        const btn = e.target.closest('button[data-edit]');
        if (btn) openEditDialog(Number(btn.dataset.edit));
    });

    bulkApply.addEventListener('click', () => {
        const text = bulkRemittance.value.trim();
        if (!text && !bulkOnlyEmpty.checked &&
            !confirm('Das Feld ist leer. Wirklich den Verwendungszweck bei allen Zahlungen löschen?')) {
            return;
        }
        const before = currentTransactions.map(t => ({ ...t }));
        const { list, changed } = Zahlungen.setRemittanceForAll(currentTransactions, text, bulkOnlyEmpty.checked);
        if (changed === 0) {
            showSuccess('Keine Zahlung geändert.', 'info');
            return;
        }
        const tooLong = list.filter(t => t.remittanceInfo.length > 140).length;
        currentTransactions = list;
        updatePreview();
        bulkUndoList = before;
        bulkUndo.hidden = false;
        showSuccess(`Verwendungszweck bei ${changed} Zahlung${changed === 1 ? '' : 'en'} eingetragen.` +
            (tooLong ? ` Achtung: ${tooLong} sind länger als 140 Zeichen.` : ''), tooLong ? 'info' : undefined);
    });

    bulkUndo.addEventListener('click', () => {
        if (!bulkUndoList) return;
        currentTransactions = bulkUndoList;
        updatePreview();
        showSuccess('Verwendungszwecke wiederhergestellt.');
    });

    // ---------- Bearbeiten ----------

    const editDialog = document.getElementById('editDialog');
    const editEls = {
        form: document.getElementById('editForm'),
        step: document.getElementById('editStep'),
        name: document.getElementById('editName'),
        iban: document.getElementById('editIban'),
        ibanState: document.getElementById('editIbanState'),
        amount: document.getElementById('editAmount'),
        bic: document.getElementById('editBic'),
        remittance: document.getElementById('editRemittance'),
        reference: document.getElementById('editReference'),
        referenceLabel: document.getElementById('editReferenceLabel'),
        mandateDateField: document.getElementById('editMandateDateField'),
        mandateDate: document.getElementById('editMandateDate'),
        mandateDateHint: document.getElementById('editMandateDateHint'),
        error: document.getElementById('editError')
    };
    let editIndex = -1;

    function openEditDialog(index) {
        const t = currentTransactions[index];
        if (!t) return;
        editIndex = index;
        const isDD = currentPaymentType === 'directDebit';
        editEls.step.textContent = `Zahlung ${index + 1} von ${currentTransactions.length}`;
        editEls.name.value = t.name || '';
        editEls.iban.value = t.iban || '';
        editEls.amount.value = Number.isFinite(t.amount) && t.amount
            ? t.amount.toFixed(2).replace('.', ',')
            : '';
        editEls.bic.value = t.bic || '';
        editEls.remittance.value = t.remittanceInfo || '';
        editEls.reference.value = t.mandateId || '';
        editEls.referenceLabel.innerHTML = isDD
            ? 'Mandatsreferenz'
            : 'Referenz <span class="optional">optional</span>';
        editEls.mandateDateField.hidden = !isDD;
        const date = isDD ? t.mandateSignatureDate : '';
        const iso = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
        editEls.mandateDate.value = iso;
        editEls.mandateDateHint.textContent = !isDD ? ''
            : (date && !iso ? `Bisheriger Wert „${date}“ ist kein lesbares Datum.` : 'Leer: In der Datei steht das heutige Datum.');
        editEls.error.hidden = true;
        updateEditIbanState();
        editDialog.showModal();
        editEls.name.focus();
    }

    function updateEditIbanState() {
        const status = Zahlungen.ibanStatus(editEls.iban.value);
        editEls.ibanState.className = `iban-state ${status.valid ? 'iban-state--ok' : 'iban-state--bad'}`;
        editEls.ibanState.textContent = status.valid ? '✓ IBAN gültig' : `✗ ${status.reason}`;
    }
    editEls.iban.addEventListener('input', updateEditIbanState);

    function editError(message, input) {
        editEls.error.textContent = message;
        editEls.error.hidden = false;
        if (input) input.focus();
    }

    editEls.form.addEventListener('submit', e => {
        e.preventDefault();
        const t = currentTransactions[editIndex];
        if (!t) return;
        const isDD = currentPaymentType === 'directDebit';

        const name = editEls.name.value.trim();
        if (!name) return editError('Bitte einen Namen eingeben.', editEls.name);
        const amount = ExcelMapping.parseAmount(editEls.amount.value);
        if (!Number.isFinite(amount) || amount < 0.01 || amount > 999999999.99) {
            return editError('Der Betrag muss zwischen 0,01 und 999.999.999,99 Euro liegen, z. B. 45,00.', editEls.amount);
        }
        const bic = editEls.bic.value.replace(/\s/g, '').toUpperCase();
        if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) {
            return editError('Ein BIC hat 8 oder 11 Zeichen, z. B. COBADEFFXXX. Er darf auch leer bleiben.', editEls.bic);
        }
        const reference = editEls.reference.value.trim();
        if (isDD && !reference) return editError('Bei Lastschriften ist die Mandatsreferenz Pflicht.', editEls.reference);

        const updated = {
            ...t,
            name,
            iban: Zahlungen.cleanIban(editEls.iban.value),
            bic,
            amount: Math.round(amount * 100) / 100,
            remittanceInfo: editEls.remittance.value.trim(),
            mandateId: reference
        };
        if (isDD) updated.mandateSignatureDate = editEls.mandateDate.value || '';
        currentTransactions[editIndex] = updated;
        editDialog.close();
        updatePreview();
        const status = Zahlungen.ibanStatus(updated.iban);
        showSuccess(status.valid
            ? `Zahlung ${editIndex + 1} gespeichert.`
            : `Zahlung ${editIndex + 1} gespeichert. Die IBAN ist noch ungültig: ${status.reason}.`,
            status.valid ? undefined : 'info');
    });

    document.getElementById('editCancel').addEventListener('click', () => editDialog.close());
    document.getElementById('editClose').addEventListener('click', () => editDialog.close());

    // ============================================================
    // Abgleich mit der SEPA-Datei der Bank
    // ============================================================
    //
    // Ihre Liste (meist aus Excel) und die SEPA-Datei vom letzten Einzug
    // werden ueber die IBAN zugeordnet. Unterschiede werden hervorgehoben.
    // Je Eintrag waehlt man eine ganze Version (Kopfzeile) oder einzelne
    // Angaben von der einen oder anderen Seite (Klick auf den Wert). Der
    // BIC wird nicht verglichen. Eintraege nur in der Liste bzw. nur in der Bank-Datei
    // stehen in eigenen Tabellen und werden per Haekchen uebernommen.

    const bankFile = document.getElementById('bankFile');
    const mergeDialog = document.getElementById('mergeDialog');
    const mergeBody = document.getElementById('mergeBody');
    const mergeResult = document.getElementById('mergeResult');
    let mergeState = null;

    document.getElementById('bankCompareBtn').addEventListener('click', () => bankFile.click());

    // Mehrere Dateien sind erlaubt: Ein Einzug kann auf mehrere Dateien
    // aufgeteilt gewesen sein. Ihre Eintraege werden zusammengefuehrt.
    bankFile.addEventListener('change', () => {
        const files = Array.from(bankFile.files);
        bankFile.value = '';
        handleBankFiles(files);
    });

    // Dateien auch per Drag & Drop auf den Abgleich-Kasten
    const bankTool = document.getElementById('bankCompareBtn').closest('.tool');
    bankTool.addEventListener('dragover', e => {
        e.preventDefault();
        bankTool.classList.add('is-dragover');
    });
    bankTool.addEventListener('dragleave', e => {
        if (!bankTool.contains(e.relatedTarget)) bankTool.classList.remove('is-dragover');
    });
    bankTool.addEventListener('drop', e => {
        e.preventDefault();
        bankTool.classList.remove('is-dragover');
        handleBankFiles(Array.from(e.dataTransfer.files));
    });

    /** Liest eine oder mehrere Bank-Dateien und oeffnet den Abgleich */
    async function handleBankFiles(files) {
        if (files.length === 0) return;
        hideError();
        let current = '';
        try {
            const read = [];
            for (const file of files) {
                current = file.name;
                const text = await file.text();
                read.push({ name: file.name, text, parsed: Zahlungen.parseBankXml(text, DOMParser) });
            }
            current = '';
            const combined = Zahlungen.combineBankFiles(read, compareNormalize);
            if (combined.kind !== currentPaymentType) {
                const was = combined.kind === 'directDebit' ? 'Lastschriften' : 'Überweisungen';
                const is = currentPaymentType === 'directDebit' ? 'Lastschrift' : 'Überweisung';
                throw new Error(`Die Datei${files.length === 1 ? '' : 'en'} enthält ${was}, eingestellt ist ${is}. Bitte die passende Datei wählen.`);
            }
            if (combined.entries.length === 0) throw new Error('Die Dateien enthalten keine Zahlungen.');
            openMergeDialog(combined);
        } catch (error) {
            showError(`Die Bank-Datei${current ? ` „${current}“` : ''} konnte nicht gelesen werden: ${error.message}`);
            console.error(error);
        }
    }

    /** Vergleich wie die Bank: nach SEPA-Zeichenumwandlung (Müller = Mueller) */
    function compareNormalize(value) {
        const s = value === null || value === undefined ? '' : String(value);
        return SEPA.toSepaText(s, 1000).replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function openMergeDialog(combined) {
        const list = currentTransactions.map(t => ({ ...t }));
        const cmp = Zahlungen.compareByIban(list, combined.entries, currentPaymentType, compareNormalize);
        mergeState = {
            list, bank: combined.entries, cmp, multiple: combined.files.length > 1,
            fields: Zahlungen.COMPARE_FIELDS[currentPaymentType],
            // Je Angabe die gewaehlte Seite; Vorgabe: Ihre Liste ist die neuere Quelle
            choices: cmp.matched.map(pair => Object.fromEntries(pair.diffs.map(k => [k, 'excel']))),
            takeListOnly: new Set(cmp.excelOnly.map(x => x.index)),
            takeBankOnly: new Set()
        };
        const n = combined.entries.length;
        document.getElementById('mergeFile').textContent =
            `${combined.files.join(', ')} · ${combined.formats.join(', ')} · ${n} Zahlung${n === 1 ? '' : 'en'}` +
            (combined.files.length > 1 ? ` aus ${combined.files.length} Dateien` : '') +
            (combined.skipped.length ? ` · doppelt gewählt und übersprungen: ${combined.skipped.join(', ')}` : '') +
            (combined.duplicatesRemoved ? ` · ${combined.duplicatesRemoved} doppelte${combined.duplicatesRemoved === 1 ? 'r' : ''} Eintr${combined.duplicatesRemoved === 1 ? 'ag' : 'äge'} entfernt` : '');
        renderMerge();
        mergeDialog.showModal();
        mergeBody.scrollTop = 0;
    }

    function closeMergeDialog() {
        if (mergeDialog.open) mergeDialog.close();
        mergeState = null;
        mergeBody.innerHTML = '';
    }

    /** Anzeigetext einer Angabe */
    function mergeValueText(key, value) {
        if (value === null || value === undefined || String(value).trim() === '') return '';
        if (key === 'amount') return formatCurrency(Number(value) || 0);
        if (key === 'mandateSignatureDate') {
            return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? germanDate(String(value)) : String(value);
        }
        return String(value);
    }

    /** Wert mit hervorgehobenem Unterschied; side = 'a' (Liste) oder 'b' (Bank) */
    function markedValue(key, own, other, side) {
        const text = mergeValueText(key, own);
        if (!text) return '<span class="merge__empty">leer</span>';
        const otherText = mergeValueText(key, other);
        if (key === 'amount' || key === 'mandateSignatureDate' || !otherText) {
            return `<mark>${escapeAttr(text)}</mark>`;
        }
        const d = side === 'a' ? Zahlungen.diffParts(text, otherText) : Zahlungen.diffParts(otherText, text);
        const middle = side === 'a' ? d.a : d.b;
        return escapeAttr(d.prefix) + (middle ? `<mark>${escapeAttr(middle)}</mark>` : '<span class="merge__gap" title="hier fehlt Text"></span>') + escapeAttr(d.suffix);
    }

    function renderMerge() {
        const s = mergeState;
        const { matched, excelOnly, bankOnly, duplicateIbans } = s.cmp;
        const withDiffs = matched.map((pair, i) => ({ pair, i })).filter(x => x.pair.diffs.length);
        const same = matched.length - withDiffs.length;
        const label = key => (s.fields.find(f => f.key === key) || {}).label || key;

        const parts = [];
        parts.push(`<p class="merge__summary">
            <span><strong>${matched.length}</strong> IBAN${matched.length === 1 ? '' : 's'} in beiden Dateien,
            davon <strong>${withDiffs.length}</strong> mit Unterschieden</span>
            <span><strong>${excelOnly.length}</strong> nur in Ihrer Liste</span>
            <span><strong>${bankOnly.length}</strong> nur in der Bank-Datei</span></p>`);
        if (duplicateIbans.length) {
            parts.push(`<p class="merge__note">Mehrfach vorkommende IBAN${duplicateIbans.length === 1 ? '' : 's'} (${duplicateIbans.map(escapeAttr).join(', ')}): Die Einträge wurden in ihrer Reihenfolge zugeordnet. Bitte prüfen.</p>`);
        }

        // 1. Unterschiede
        parts.push(`<section class="merge__section" aria-labelledby="mergeH1">
            <div class="merge__section-head">
                <h3 id="mergeH1">Unterschiede bei gleicher IBAN <span class="merge__count">${withDiffs.length}</span></h3>
                ${withDiffs.length ? `<div class="merge__bulk">
                    <button type="button" class="btn btn--small" data-all="excel">Überall Ihre Liste</button>
                    <button type="button" class="btn btn--small" data-all="bank">Überall Bank-Datei</button>
                </div>` : ''}
            </div>
            <p class="merge__hint">${withDiffs.length
                ? 'Unterschiede sind gelb markiert. In der Kopfzeile wählen Sie die ganze Version eines Eintrags; mit einem Klick auf einen einzelnen Wert übernehmen Sie nur diese Angabe von der jeweiligen Seite.'
                : 'Keine Unterschiede.'}${same ? ` ${same} Eintr${same === 1 ? 'ag stimmt' : 'äge stimmen'} überein und ${same === 1 ? 'bleibt' : 'bleiben'} unverändert.` : ''}</p>`);
        withDiffs.forEach(({ pair, i }) => {
            const choice = s.choices[i];
            const side = Zahlungen.choiceSide(choice);
            const cell = (key, value, other, which) => {
                const id = `m${i}_${key}_${which}`;
                const chosen = choice[key] === which;
                return `<td class="merge__opt${chosen ? ' is-chosen' : ''}" data-side="${which}" data-key="${key}">
                <label class="merge__field" for="${id}"><input type="radio" id="${id}" name="m${i}_${key}" value="${which}" data-pair="${i}" data-key="${key}"${chosen ? ' checked' : ''} aria-label="${label(key)} aus ${which === 'excel' ? 'Ihrer Liste' : 'der Bank-Datei'}">
                <span class="merge__val">${markedValue(key, value, other, which === 'excel' ? 'a' : 'b')}</span></label></td>`;
            };
            const rows = pair.diffs.map(key =>
                `<tr><th scope="row">${label(key)}</th>${cell(key, pair.excel[key], pair.bank[key], 'excel')}${cell(key, pair.bank[key], pair.excel[key], 'bank')}</tr>`).join('');
            const head = (which, title) => `<th scope="col" class="merge__opt merge__col${side === which ? ' is-chosen' : ''}" data-side="${which}">
                <label class="merge__choose"><input type="radio" name="m${i}" value="${which}" data-entry="${i}"${side === which ? ' checked' : ''}> ${title}</label></th>`;
            parts.push(`<article class="merge__item" data-item="${i}">
                <header class="merge__item-head">
                    <div><strong>${escapeAttr(pair.excel.name || pair.bank.name || '–')}</strong>
                    <span class="code merge__iban">${escapeAttr(Zahlungen.cleanIban(pair.excel.iban))}</span>
                    <span class="merge__rows">Liste Nr. ${pair.excelIndex + 1} · ${pair.diffs.length} Unterschied${pair.diffs.length === 1 ? '' : 'e'}${s.multiple ? ` · Bank: ${escapeAttr(pair.bank.source)}` : ''}</span></div>
                    <span class="merge__mixed" ${side === 'mixed' ? '' : 'hidden'}>gemischt: einzelne Angaben aus beiden Seiten</span>
                </header>
                <div class="table-scroll"><table class="merge__table">
                    <thead><tr><th scope="col">Angabe</th>${head('excel', 'Ihre Liste – ganzer Eintrag')}${head('bank', 'Bank-Datei – ganzer Eintrag')}</tr></thead>
                    <tbody>${rows}</tbody>
                </table></div>
            </article>`);
        });
        parts.push('</section>');

        // 2. + 3. Nur auf einer Seite
        const onlyTable = (id, title, hint, items, set, kind) => {
            const showSource = kind === 'bank' && s.multiple;
            const all = items.length > 0 && items.every(x => set.has(x.index));
            const rows = items.map(({ index, entry }) => `<tr class="${set.has(index) ? '' : 'is-off'}">
                <td><input type="checkbox" data-take="${kind}" data-index="${index}"${set.has(index) ? ' checked' : ''} aria-label="${escapeAttr(entry.name || entry.iban)} übernehmen"></td>
                <td>${escapeAttr(entry.name || '')}</td>
                <td class="code">${escapeAttr(Zahlungen.cleanIban(entry.iban))}<br>${ibanStateHtml(entry.iban)}</td>
                <td class="num">${formatCurrency(entry.amount || 0)}</td>
                <td>${escapeAttr(entry.remittanceInfo || '')}</td>
                <td class="code">${escapeAttr(entry.mandateId || '')}</td>
                ${showSource ? `<td>${escapeAttr(entry.source || '')}</td>` : ''}
            </tr>`).join('');
            return `<section class="merge__section" aria-labelledby="${id}">
                <div class="merge__section-head"><h3 id="${id}">${title} <span class="merge__count">${items.length}</span></h3></div>
                <p class="merge__hint">${hint}</p>
                ${items.length ? `<div class="table-scroll"><table class="merge__only">
                    <thead><tr>
                        <th scope="col"><input type="checkbox" data-take-all="${kind}"${all ? ' checked' : ''} aria-label="Alle übernehmen"></th>
                        <th scope="col">Name</th><th scope="col">IBAN</th><th scope="col" class="num">Betrag</th>
                        <th scope="col">Verwendungszweck</th><th scope="col">${currentPaymentType === 'directDebit' ? 'Mandatsreferenz' : 'Referenz'}</th>
                        ${showSource ? '<th scope="col">Datei</th>' : ''}
                    </tr></thead><tbody>${rows}</tbody></table></div>` : ''}
            </section>`;
        };
        parts.push(onlyTable('mergeH2', 'Neu in Ihrer Liste',
            excelOnly.length ? 'Diese IBANs standen nicht in der Bank-Datei. Angehakte Einträge bleiben in der Liste.' : 'Keine neuen Einträge.',
            excelOnly, s.takeListOnly, 'list'));
        parts.push(onlyTable('mergeH3', 'Nur in der Bank-Datei',
            bankOnly.length ? 'Diese IBANs fehlen in Ihrer Liste, z. B. ausgetretene Mitglieder oder vergessene Einträge. Angehakte Einträge werden ergänzt.' : 'Alle Einträge der Bank-Datei sind in Ihrer Liste.',
            bankOnly, s.takeBankOnly, 'bank'));

        mergeBody.innerHTML = parts.join('');
        updateMergeResult();
    }

    /** Ergebnis des Abgleichs in Reihenfolge der Liste, Bank-Ergaenzungen am Ende */
    function mergedList() {
        const s = mergeState;
        const byList = new Map(s.cmp.matched.map((pair, i) => [pair.excelIndex, i]));
        const result = [];
        let changed = 0;
        s.list.forEach((entry, index) => {
            if (byList.has(index)) {
                const i = byList.get(index);
                const pair = s.cmp.matched[i];
                if (Object.values(s.choices[i]).includes('bank')) changed++;
                result.push(Zahlungen.mergeFields(pair, s.choices[i]));
            } else if (s.takeListOnly.has(index)) {
                result.push(entry);
            }
        });
        s.cmp.bankOnly.forEach(({ index, entry }) => {
            if (s.takeBankOnly.has(index)) {
                const { source, ...clean } = entry;
                result.push(clean);
            }
        });
        return { result, changed, added: s.takeBankOnly.size, dropped: s.cmp.excelOnly.length - s.takeListOnly.size };
    }

    function updateMergeResult() {
        const { result } = mergedList();
        const total = result.reduce((sum, t) => sum + (t.amount || 0), 0);
        mergeResult.textContent = `Ergebnis: ${result.length} Zahlung${result.length === 1 ? '' : 'en'}, ${formatCurrency(total)}`;
    }

    /** Version eines Eintrags waehlen und die gewaehlte Spalte hervorheben */
    /** Ganze Version eines Eintrags waehlen: alle Angaben von einer Seite */
    function setChoice(i, side) {
        const choice = mergeState.choices[i];
        Object.keys(choice).forEach(key => { choice[key] = side; });
        refreshMergeItem(i);
    }

    /** Eine einzelne Angabe von einer Seite uebernehmen */
    function setFieldChoice(i, key, side) {
        mergeState.choices[i][key] = side;
        refreshMergeItem(i);
    }

    /** Radios, Hervorhebung und "gemischt"-Hinweis eines Eintrags nachziehen */
    function refreshMergeItem(i) {
        const choice = mergeState.choices[i];
        const side = Zahlungen.choiceSide(choice);
        const item = mergeBody.querySelector(`[data-item="${i}"]`);
        if (!item) return;
        item.querySelectorAll('td.merge__opt').forEach(cell => {
            const chosen = choice[cell.dataset.key] === cell.dataset.side;
            cell.classList.toggle('is-chosen', chosen);
            cell.querySelector('input').checked = chosen;
        });
        item.querySelectorAll('th.merge__col').forEach(th => {
            const chosen = th.dataset.side === side;
            th.classList.toggle('is-chosen', chosen);
            th.querySelector('input').checked = chosen;
        });
        item.querySelector('.merge__mixed').hidden = side !== 'mixed';
    }

    mergeBody.addEventListener('change', e => {
        if (!mergeState) return;
        const el = e.target;
        if (el.dataset.entry !== undefined) {
            setChoice(Number(el.dataset.entry), el.value);
        } else if (el.dataset.pair !== undefined) {
            setFieldChoice(Number(el.dataset.pair), el.dataset.key, el.value);
        } else if (el.dataset.take) {
            const set = el.dataset.take === 'list' ? mergeState.takeListOnly : mergeState.takeBankOnly;
            const index = Number(el.dataset.index);
            if (el.checked) set.add(index); else set.delete(index);
            el.closest('tr').classList.toggle('is-off', !el.checked);
            const table = el.closest('table');
            table.querySelector('[data-take-all]').checked =
                Array.from(table.querySelectorAll('[data-take]')).every(c => c.checked);
        } else if (el.dataset.takeAll) {
            el.closest('table').querySelectorAll('[data-take]').forEach(c => {
                if (c.checked !== el.checked) {
                    c.checked = el.checked;
                    c.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        }
        updateMergeResult();
    });

    mergeBody.addEventListener('click', e => {
        if (!mergeState) return;
        const allBtn = e.target.closest('button[data-all]');
        if (!allBtn) return;
        mergeState.cmp.matched.forEach((pair, i) => setChoice(i, allBtn.dataset.all));
        updateMergeResult();
    });

    document.getElementById('mergeApply').addEventListener('click', () => {
        if (!mergeState) return;
        const { result, changed, added, dropped } = mergedList();
        if (result.length === 0) {
            alert('Das Ergebnis enthält keine Zahlung. Bitte mindestens einen Eintrag übernehmen.');
            return;
        }
        currentTransactions = result;
        closeMergeDialog();
        updatePreview();
        const info = [];
        if (changed) info.push(`${changed} mit Angaben aus der Bank-Datei`);
        if (added) info.push(`${added} aus der Bank-Datei ergänzt`);
        if (dropped) info.push(`${dropped} neue nicht übernommen`);
        showSuccess(`Abgleich übernommen: ${result.length} Zahlung${result.length === 1 ? '' : 'en'}` +
            (info.length ? ` (${info.join(', ')}).` : '.'), info.length ? 'info' : undefined);
    });

    document.getElementById('mergeCancel').addEventListener('click', closeMergeDialog);
    document.getElementById('mergeClose').addEventListener('click', closeMergeDialog);
    mergeDialog.addEventListener('cancel', e => {
        e.preventDefault();
        closeMergeDialog();
    });

    // ============================================================
    // SEPA-XML-Generierung und Download
    // ============================================================

    /**
     * Generiert eine SEPA-XML-Datei und loeut den Browser-Download aus.
     *
     * Ablauf:
     *   1. Konfigurationsfelder validieren (Pflichtfelder pruefen)
     *   2. SEPA.Document erstellen (mit gewaehltem Pain-Format)
     *   3. GroupHeader konfigurieren (ID, Erstellungszeitpunkt, Initiator)
     *   4. PaymentInfo erstellen und konfigurieren:
     *      - Lastschrift: Glaeubigeor-Daten, Sequenztyp, Instrumentierung, Einzugsdatum
     *      - Ueberweisung: Auftraggeber-Daten, Ausfuehrungsdatum
     *   5. Transaktionen erstellen und hinzufuegen
     *   6. PaymentInfo zum Dokument hinzufuegen
     *   7. XML-String generieren (doc.toString())
     *   8. Als Blob herunterladen
     */
    function generateAndDownload() {
        // === Schritt 1: Validierung ===

        if (currentTransactions.length === 0) {
            showError('Bitte fügen Sie zuerst mindestens eine Zahlung hinzu.');
            return;
        }

        // pain-Format ist Single-Source-of-Truth: Die Lib leitet method/_type
        // intern daraus ab. currentPaymentType (UI-Variable) kann theoretisch
        // davon abweichen (z.B. nach manuellem Format-Wechsel), deshalb basieren
        // wir Validation und Lib-Konfiguration auf dem painFormat.
        const painFormat = painFormatSelect.value;
        const isDirectDebit = painFormat.indexOf('pain.008') === 0;

        if (isDirectDebit) {
            if (!creditorNameInput.value || !creditorIBANInput.value || !creditorIdInput.value) {
                showError('Bitte tragen Sie unter „Ihr Konto“ Kontoinhaber, IBAN und Gläubiger-ID ein. Das sind Ihre eigenen Daten – sie kommen nicht aus der Excel-Datei.');
                return;
            }
            // Mandatsreferenz ist bei Lastschrift Pflicht – ohne Wert wird die XML
            // mit leerem <MndtId/> erzeugt und von Bank-Software (z.B. Proficash,
            // Hannoversche Volksbank) wegen "invaliden Wert" abgelehnt. Geprueft
            // wird der bereinigte Wert: "///" bliebe sonst als leere ID uebrig.
            const missingMandate = currentTransactions.findIndex(t => !SEPA.toSepaId(t.mandateId));
            if (missingMandate !== -1) {
                showError(`Mandatsreferenz fehlt für Transaktion ${missingMandate + 1} (${currentTransactions[missingMandate].name || 'ohne Namen'}). Bei Lastschriften ist die Mandatsreferenz Pflicht – bitte Excel-Spalte "Mandatsreferenz" befüllen.`);
                return;
            }
            // Mandatsreferenz darf 35 Zeichen nicht überschreiten (Max35Text).
            // Die Library prüft die Länge hier NICHT – ohne diesen Guard entstünde
            // eine XML, die erst die Bank mit einer kryptischen Schema-Meldung
            // ablehnt. Gemessen wird nach der Zeichensatz-Umwandlung, weil
            // "ß" → "ss" die Referenz verlängern kann.
            const longMandate = currentTransactions.findIndex(
                t => SEPA.toSepaId(t.mandateId).length > 35
            );
            if (longMandate !== -1) {
                showError(`Die Mandatsreferenz für Transaktion ${longMandate + 1} (${currentTransactions[longMandate].name || 'ohne Namen'}) ist zu lang: maximal 35 Zeichen sind erlaubt. Bitte in der Excel-Spalte „Mandatsreferenz" kürzen.`);
                return;
            }
            // Mandatsdatum (Unterschriftsdatum) darf nicht NACH dem Fälligkeits-/
            // Einzugsdatum liegen: ein Mandat muss vor dem Einzug unterschrieben
            // sein. Sonst lehnt die Bank die Datei ab mit "ungültiger Wert beim
            // Element DtOfSgntr". Wir fangen das ab, bevor die Datei entsteht.
            //
            // Ein nicht lesbares Datum stoppt ebenfalls: Das Unterschriftsdatum ist
            // eine Angabe zum Mandat und darf nicht still ersetzt werden. "Nr." ist
            // die Nummer in der Liste "Ihre Zahlungen".
            const collStr = SEPA.toIsoDate(executionDateInput.value) || localToday();
            const unreadableDates = [];
            const lateDates = [];
            currentTransactions.forEach((t, i) => {
                const row = `Nr. ${i + 1} (${t.name || 'ohne Namen'})`;
                const sigStr = SEPA.toIsoDate(t.mandateSignatureDate);
                if (sigStr === null) unreadableDates.push(`${row}: „${t.mandateSignatureDate}“`);
                else if (sigStr > collStr) lateDates.push(`${row}: ${germanDate(sigStr)}`);
            });
            if (unreadableDates.length) {
                showError(`Das Mandatsdatum ist nicht lesbar. Bitte als Datum oder im Format TT.MM.JJJJ eintragen: ${summarizeRows(unreadableDates)}`);
                return;
            }
            if (lateDates.length) {
                showError(`Das Mandatsdatum (Unterschriftsdatum) darf nicht nach dem Fälligkeitsdatum (${germanDate(collStr)}) liegen – ein SEPA-Mandat muss vor dem Einzug unterschrieben sein. Bitte korrigieren Sie die Spalte „Mandatsdatum“: ${summarizeRows(lateDates)}`);
                return;
            }
        } else {
            if (!debtorNameInput.value || !debtorIBANInput.value) {
                showError('Bitte tragen Sie unter „Ihr Konto“ Kontoinhaber und IBAN ein. Das ist das Konto, von dem überwiesen wird – es kommt nicht aus der Excel-Datei.');
                return;
            }
        }

        try {
            // Protokoll der Zeichensatz-Umwandlungen fuer diesen Lauf zuruecksetzen
            sepaTextChanges = [];

            // === Schritt 2: SEPA-Dokument erstellen ===
            const doc = new SEPA.Document(painFormat);

            // === Schritt 3: GroupHeader konfigurieren ===
            doc.grpHdr.id = generateMessageId();       // Eindeutige Nachrichten-ID
            doc.grpHdr.created = new Date();            // Erstellungszeitpunkt (muss Date-Objekt sein!)
            // Ersteller der Datei (InitgPty): optional – ohne eigene Angabe ist
            // es der Kontoinhaber, so wie in den allermeisten Faellen.
            const initiator = initiatorNameInput.value.trim()
                || (isDirectDebit ? creditorNameInput.value : debtorNameInput.value);
            doc.grpHdr.initiatorName = sepaText(initiator, 70, painFormat);

            // === Schritt 4: PaymentInfo erstellen und konfigurieren ===
            const info = doc.createPaymentInfo();

            // Bewusst HIER (und nicht erst am Ende): addPaymentInfo setzt die
            // PmtInfId aus der MsgId zusammen, und addTransaction leitet daraus
            // die InstrId ab. Erst nach den Transaktionen aufgerufen war info.id
            // noch leer und jede InstrId hiess ".0", ".1", ...
            doc.addPaymentInfo(info);

            // Ausfuehrungsdatum setzen. Wir setzen BEIDE Felder unabhängig vom
            // pain-Format, damit die Lib-Validierung robust ist – egal ob sie
            // collectionDate (Lastschrift) oder requestedExecutionDate
            // (Ueberweisung) prueft. Verhindert "invalid date null".
            const executionDate = new Date(SEPA.toIsoDate(executionDateInput.value) || localToday());
            info.collectionDate = executionDate;
            info.requestedExecutionDate = executionDate;

            // BtchBookg: Wunsch an die Bank, die Zahlungen einzeln (false) oder als
            // eine Summe (true) auf dem eigenen Konto zu buchen. Banken duerfen
            // stattdessen ihre Kontovereinbarung anwenden – darauf weist der
            // Hinweis unter dem Auswahlfeld hin.
            info.batchBooking = batchBookingSelect.value === 'true';

            if (isDirectDebit) {
                // --- Lastschrift-Konfiguration ---
                info.creditorName = sepaText(creditorNameInput.value, 70, painFormat);
                info.creditorIBAN = Zahlungen.cleanIban(creditorIBANInput.value);
                // BIC aus Eingabe oder – falls leer – aus der IBAN ableiten (siehe deriveBIC).
                info.creditorBIC = creditorBICInput.value
                    ? creditorBICInput.value.trim().toUpperCase()
                    : deriveBIC(info.creditorIBAN);
                info.creditorId = creditorIdInput.value.trim().toUpperCase();
                info.sequenceType = sequenceTypeSelect.value;             // FRST/RCUR/OOFF/FNAL
                info.localInstrumentation = localInstrumentationSelect.value;  // CORE oder B2B

                // === Schritt 5a: Lastschrift-Transaktionen hinzufuegen ===
                currentTransactions.forEach(t => {
                    const transaction = info.createTransaction();
                    transaction.debtorName = sepaText(t.name, 70, painFormat);         // Schuldner-Name
                    transaction.debtorIBAN = String(t.iban || '').toUpperCase();  // Schuldner-IBAN (uppercase fuer Bank-Konformitaet)
                    // BIC aus Excel oder – falls leer – aus der IBAN ableiten (siehe deriveBIC).
                    transaction.debtorBIC = String(t.bic || '').toUpperCase() || deriveBIC(transaction.debtorIBAN);
                    transaction.amount = parseFloat(t.amount);             // Betrag in EUR
                    transaction.mandateId = sepaId(t.mandateId, 35);     // Mandatsreferenz
                    // Ende-zu-Ende-Referenz: mandateId weiterverwenden mit Fallback.
                    // Ohne diese Zeile bleibt end2endId "" (Lib-Default) und das XML
                    // enthaelt <EndToEndId></EndToEndId> – Banken lehnen den leeren
                    // Wert ab ("Datei enthaelt folgenden invaliden Wert: ").
                    transaction.end2endId = sepaId(t.mandateId, 35) || 'NOTPROVIDED';

                    // Mandats-Unterschriftsdatum: Aus Eingabe oder heute (Hinweis nach
                    // dem Download). Nicht lesbare Werte hat die Pruefung oben gestoppt.
                    transaction.mandateSignatureDate = new Date(SEPA.toIsoDate(t.mandateSignatureDate) || localToday());

                    transaction.remittanceInfo = sepaText(t.remittanceInfo, 140, painFormat);  // Verwendungszweck

                    info.addTransaction(transaction);
                });
            } else {
                // --- Ueberweisungs-Konfiguration ---
                info.debtorName = sepaText(debtorNameInput.value, 70, painFormat);
                info.debtorIBAN = Zahlungen.cleanIban(debtorIBANInput.value);
                // BIC aus Eingabe oder – falls leer – aus der IBAN ableiten (siehe deriveBIC).
                info.debtorBIC = debtorBICInput.value
                    ? debtorBICInput.value.trim().toUpperCase()
                    : deriveBIC(info.debtorIBAN);

                // === Schritt 5b: Ueberweisungs-Transaktionen hinzufuegen ===
                currentTransactions.forEach(t => {
                    const transaction = info.createTransaction();
                    transaction.creditorName = sepaText(t.name, 70, painFormat);       // Empfaenger-Name
                    transaction.creditorIBAN = String(t.iban || '').toUpperCase();  // Empfaenger-IBAN (uppercase)
                    // BIC aus Excel oder – falls leer – aus der IBAN ableiten (siehe deriveBIC).
                    transaction.creditorBIC = String(t.bic || '').toUpperCase() || deriveBIC(transaction.creditorIBAN);
                    transaction.amount = parseFloat(t.amount);             // Betrag in EUR
                    transaction.remittanceInfo = sepaText(t.remittanceInfo, 140, painFormat);  // Verwendungszweck
                    // Ende-zu-Ende-Referenz: Nutzer-Referenz oder Fallback "NOTPROVIDED"
                    transaction.end2endId = sepaId(t.mandateId, 35) || 'NOTPROVIDED';

                    info.addTransaction(transaction);
                });
            }

            // === Schritt 6: (entfaellt – addPaymentInfo passiert oben, vor den
            // Transaktionen, damit die InstrId korrekt praefixt wird) ===

            // === Schritt 7: XML-String generieren ===
            // Hinweis: doc.toString() liest xmlVersion/xmlEncoding vom DOM-Document.
            // Im Browser sind diese Properties read-only und ergeben encoding="null"
            // im Header (in Node.js / @xmldom funktioniert das Setzen, deshalb fangen
            // unsere Tests den Bug nicht). Banking-Software (z.B. die der HypoVereinsbank)
            // lehnt encoding="null" mit "Dateiformat nicht unterstützt" ab.
            // Wir ersetzen den XML-Header deterministisch durch UTF-8.
            let xml = doc.toString();
            xml = xml.replace(/^<\?xml[^?]*\?>/, '<?xml version="1.0" encoding="UTF-8"?>');

            // === Schritt 8: Download ausloesen ===
            const blob = new Blob([xml], { type: 'application/xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;

            // Dateiname: YYYY-MM-DD_SEPA_Lastschrift.xml bzw. _Überweisung.xml
            const type = isDirectDebit ? 'Lastschrift' : 'Überweisung';
            a.download = `${localToday()}_SEPA_${type}.xml`;

            // Unsichtbaren Link erstellen, klicken und aufraeuamen
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            lastDownload = {
                key: currentListKey(),
                fileName: a.download,
                msgId: doc.grpHdr.id,
                pmtInfId: info.id
            };

            showSuccess('Die XML-Datei wurde heruntergeladen. Laden Sie sie jetzt in Ihrem Online-Banking hoch.');

            // Wenn Text umgeschrieben wurde, den Nutzer darueber informieren –
            // sonst wirkt "Mueller" statt "Müller" in der Datei wie ein Fehler.
            if (sepaTextChanges.length) {
                const examples = sepaTextChanges
                    .slice(0, 3)
                    .map(c => `„${c.from}" → „${c.to}"`)
                    .join(', ');
                const more = sepaTextChanges.length > 3
                    ? ` (und ${sepaTextChanges.length - 3} weitere)`
                    : '';
                // AT erlaubt Umlaute in Freitexten – dort betrifft die Umwandlung nur
                // Referenzen und Zeichen ausserhalb des PSA-Zeichensatzes.
                const reason = SEPA.isAustrianFormat(painFormat)
                    ? 'Referenzen und nicht zugelassene Zeichen wurden an den PSA-Zeichensatz angepasst'
                    : 'Umlaute und Sonderzeichen wurden in den SEPA-Zeichensatz umgewandelt';
                const why = SEPA.isAustrianFormat(painFormat)
                    ? 'Referenzen erlauben auch in Österreich keine Umlaute.'
                    : 'Das ist gewollt – viele Banken lehnen Umlaute ab.';
                showSuccess(`${reason}: ${examples}${more}. ${why}`, 'info');
            }

            // Das Mandatsdatum wird leicht mit der Faelligkeit verwechselt. Was in
            // der Datei anders steht als erwartet, soll hier auffallen, nicht erst
            // beim Nachsehen in der XML.
            if (isDirectDebit) {
                const today = localToday();
                const payments = n => `${n} Zahlung${n === 1 ? '' : 'en'}`;
                const withoutDate = currentTransactions.filter(t => !t.mandateSignatureDate).length;
                const futureDate = currentTransactions.filter(t => SEPA.toIsoDate(t.mandateSignatureDate) > today).length;
                if (withoutDate) {
                    showSuccess(`Bei ${payments(withoutDate)} fehlt das Mandatsdatum, in der Datei steht dafür das heutige Datum (${germanDate(today)}). Tragen Sie das Datum der Unterschrift unter „Mandatsdatum“ ein, wenn es davon abweicht, und erstellen Sie die Datei neu.`, 'info');
                }
                if (futureDate) {
                    showSuccess(`Bei ${payments(futureDate)} liegt das Mandatsdatum in der Zukunft. Unter „Mandatsdatum“ gehört das Datum der Unterschrift hin, nicht die Fälligkeit.`, 'info');
                }
            }

        } catch (error) {
            showError(`Die Datei konnte nicht erstellt werden: ${error.message}`);
            console.error(error);
        }
    }

    // ============================================================
    // Excel-Vorlage-Download
    // ============================================================

    /**
     * Erstellt eine Excel-Vorlage mit Beispieldaten und loeut den Download aus.
     * Die Vorlage enthaelt die erwarteten Spaltennamen und 2 Beispielzeilen.
     *
     * Lastschrift-Vorlage: Name, IBAN, BIC, Betrag, Verwendungszweck, Mandatsreferenz, Mandatsdatum
     * Ueberweisungs-Vorlage: Name, IBAN, BIC, Betrag, Verwendungszweck, Referenz
     */
    async function downloadExcelTemplate() {
        let XLSX;
        try {
            XLSX = await ensureXlsx();
        } catch (error) {
            showError(error.message);
            return;
        }
        const wb = XLSX.utils.book_new();

        // Beispieldaten je nach Zahlungsart
        let data;
        if (currentPaymentType === 'directDebit') {
            data = [
                ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Mandatsreferenz', 'Mandatsdatum'],
                ['Max Mustermann', 'DE89370400440532013000', 'COBADEFFXXX', 45.00, 'Mitgliedsbeitrag Januar 2025', 'MAND-001-2025', '2025-01-01'],
                ['Erika Musterfrau', 'DE02120300000000202051', '', 30.00, 'Mitgliedsbeitrag Januar 2025', 'MAND-002-2025', '2025-01-01']
            ];
        } else {
            data = [
                ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Referenz'],
                ['Max Mustermann', 'DE89370400440532013000', 'COBADEFFXXX', 1500.00, 'Gehalt Januar 2025', 'REF-001'],
                ['Erika Musterfrau', 'DE02120300000000202051', '', 2000.00, 'Gehalt Januar 2025', 'REF-002']
            ];
        }

        const ws = XLSX.utils.aoa_to_sheet(data);

        // Spaltenbreiten fuer bessere Lesbarkeit
        ws['!cols'] = [
            { wch: 25 },  // Name
            { wch: 30 },  // IBAN
            { wch: 15 },  // BIC
            { wch: 10 },  // Betrag
            { wch: 35 },  // Verwendungszweck
            { wch: 20 },  // Mandatsreferenz/Referenz
            { wch: 15 }   // Mandatsdatum (nur Lastschrift)
        ];

        XLSX.utils.book_append_sheet(wb, ws, 'Transaktionen');

        // Dateiname: SEPA_Lastschrift_Vorlage.xlsx bzw. SEPA_Überweisung_Vorlage.xlsx
        const type = currentPaymentType === 'directDebit' ? 'Lastschrift' : 'Überweisung';
        XLSX.writeFile(wb, `SEPA_${type}_Vorlage.xlsx`);

        showSuccess('Vorlage heruntergeladen. Tragen Sie Ihre Zahlungen ein und laden Sie die Datei hier hoch.');
    }

    // ============================================================
    // Einzelpostenliste (Drucken / Excel)
    // ============================================================
    // Nachweis der einzelnen Zahlungen, etwa fuer die Steuerberatung. Viele
    // Banken buchen eine SEPA-Datei als eine Summe auf dem Kontoauszug – die
    // Liste zeigt, woraus sich diese Summe zusammensetzt.

    /**
     * Fingerabdruck aller Angaben, die in die XML-Datei einfliessen. Stimmt er
     * mit lastDownload.key ueberein, beschreibt die Liste genau die zuletzt
     * heruntergeladene Datei.
     *
     * @returns {string}
     */
    function currentListKey() {
        return JSON.stringify([
            painFormatSelect.value, executionDateInput.value, initiatorNameInput.value,
            creditorNameInput.value, creditorIBANInput.value, creditorBICInput.value, creditorIdInput.value,
            debtorNameInput.value, debtorIBANInput.value, debtorBICInput.value,
            sequenceTypeSelect.value, localInstrumentationSelect.value, batchBookingSelect.value,
            currentTransactions
        ]);
    }

    /**
     * Kopfangaben der Einzelpostenliste als [Bezeichnung, Wert]-Paare –
     * gemeinsam fuer Druck und Excel-Export. Dateiname und Nachrichten-ID
     * erscheinen nur, wenn die Liste zur zuletzt heruntergeladenen Datei passt;
     * mit ihnen ordnet die Buchhaltung die Liste der Buchung auf dem
     * Kontoauszug zu.
     *
     * @returns {Array<Array<string>>}
     */
    function paymentListFacts() {
        const isDD = currentPaymentType === 'directDebit';
        const name = (isDD ? creditorNameInput : debtorNameInput).value.trim();
        const iban = Zahlungen.cleanIban((isDD ? creditorIBANInput : debtorIBANInput).value);
        const date = executionDateInput.value
            ? new Date(executionDateInput.value + 'T00:00:00')
            : new Date();
        const total = currentTransactions.reduce((sum, t) => sum + (t.amount || 0), 0);

        const facts = [
            ['Zahlungsart', isDD ? 'SEPA-Lastschrift' : 'SEPA-Überweisung'],
            ['Kontoinhaber', name || '–'],
            ['IBAN', iban ? formatIban(iban) : '–']
        ];
        if (isDD) {
            facts.push(['Gläubiger-ID', creditorIdInput.value.trim().toUpperCase() || '–']);
        }
        facts.push(
            [isDD ? 'Fällig am' : 'Ausführung am', date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })],
            ['Anzahl Zahlungen', String(currentTransactions.length)],
            ['Summe', formatCurrency(total)]
        );
        if (lastDownload && lastDownload.key === currentListKey()) {
            facts.push(
                ['XML-Datei', lastDownload.fileName],
                ['Nachrichten-ID', lastDownload.msgId],
                ['Sammler-Referenz', lastDownload.pmtInfId]
            );
        }
        return facts;
    }

    /**
     * Dateiname ohne Endung, passend zur XML-Datei des Tages,
     * z.B. "2026-10-26_SEPA_Lastschrift_Einzelposten".
     *
     * @returns {string}
     */
    function listFileBase() {
        const type = currentPaymentType === 'directDebit' ? 'Lastschrift' : 'Überweisung';
        return `${localToday()}_SEPA_${type}_Einzelposten`;
    }

    /**
     * Fuellt die Druckvorlage mit der Zahlungsliste und oeffnet den
     * Druckdialog; dort laesst sich die Liste auch als PDF speichern. Im
     * Druck erscheint nur die Vorlage, solange <body> die Klasse
     * "is-printing-list" traegt (siehe style.css). Der Seitentitel wird
     * voruebergehend zum Dateinamen, weil Browser ihn als PDF-Namen vorschlagen.
     */
    function printPaymentList() {
        if (currentTransactions.length === 0) return;

        const isDD = currentPaymentType === 'directDebit';
        const count = currentTransactions.length;
        const total = currentTransactions.reduce((sum, t) => sum + (t.amount || 0), 0);
        const stand = new Date().toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

        const facts = paymentListFacts()
            .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
            .join('');
        const rows = currentTransactions.map((t, index) => `
            <tr>
                <td class="num">${index + 1}</td>
                <td><span class="cell-main">${escapeHtml(t.name)}</span><span class="cell-sub code">${escapeHtml(formatIban(t.iban))}</span></td>
                <td>${escapeHtml(t.mandateId || '–')}</td>
                <td>${escapeHtml(t.remittanceInfo || '–')}</td>
                <td class="num">${formatCurrency(t.amount)}</td>
            </tr>`).join('');

        printSheet.innerHTML = `
            <header class="print-sheet__head">
                <h1>Einzelpostenliste zur ${isDD ? 'SEPA-Lastschrift' : 'SEPA-Überweisung'}</h1>
                <p>Stand: ${escapeHtml(stand)} Uhr</p>
            </header>
            <dl class="print-sheet__facts">${facts}</dl>
            <table>
                <thead>
                    <tr>
                        <th scope="col" class="num">Nr.</th>
                        <th scope="col">Name und IBAN</th>
                        <th scope="col">${isDD ? 'Mandatsreferenz' : 'Referenz'}</th>
                        <th scope="col">Verwendungszweck</th>
                        <th scope="col" class="num">Betrag</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
                <tfoot>
                    <tr>
                        <td colspan="4">Summe (${count} Zahlung${count === 1 ? '' : 'en'})</td>
                        <td class="num">${formatCurrency(total)}</td>
                    </tr>
                </tfoot>
            </table>
            <p class="print-sheet__note">${isDD ? 'Die Liste zeigt die eingereichten Lastschriften; Rücklastschriften bucht die Bank gesondert. ' : ''}Erstellt mit dem SEPA-XML-Generator, <span>www.sepa-xml-generator.de</span></p>`;

        const pageTitle = document.title;
        document.title = listFileBase();
        document.body.classList.add('is-printing-list');
        window.addEventListener('afterprint', () => {
            document.body.classList.remove('is-printing-list');
            document.title = pageTitle;
        }, { once: true });
        window.print();
    }

    /**
     * Speichert die Zahlungsliste als Excel-Datei. Das erste Blatt hat
     * dieselben Spalten wie die Vorlage, die Datei laesst sich also wieder
     * hochladen – auch wenn die Zahlungen von Hand eingegeben wurden. Das
     * zweite Blatt enthaelt die Kopfangaben mit Anzahl und Summe.
     */
    async function exportPaymentList() {
        if (currentTransactions.length === 0) return;

        let XLSX;
        try {
            XLSX = await ensureXlsx();
        } catch (error) {
            showError(error.message);
            return;
        }

        const isDD = currentPaymentType === 'directDebit';
        const header = isDD
            ? ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Mandatsreferenz', 'Mandatsdatum']
            : ['Name', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Referenz'];
        const rows = currentTransactions.map(t => {
            const row = [t.name, t.iban, t.bic || '', t.amount, t.remittanceInfo, t.mandateId || ''];
            if (isDD) row.push(isoDate(t.mandateSignatureDate));
            return row;
        });

        const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
        // Betraege bleiben Zahlen (Excel kann damit rechnen), angezeigt mit
        // zwei Nachkommastellen
        rows.forEach((row, i) => {
            const cell = ws[XLSX.utils.encode_cell({ r: i + 1, c: 3 })];
            if (cell && cell.t === 'n') cell.z = '#,##0.00';
        });
        ws['!cols'] = [{ wch: 25 }, { wch: 30 }, { wch: 15 }, { wch: 12 }, { wch: 40 }, { wch: 20 }, { wch: 15 }];

        const overview = XLSX.utils.aoa_to_sheet([
            ...paymentListFacts(),
            ['Stand', new Date().toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })]
        ]);
        overview['!cols'] = [{ wch: 20 }, { wch: 45 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Einzelposten');
        XLSX.utils.book_append_sheet(wb, overview, 'Übersicht');
        XLSX.writeFile(wb, `${listFileBase()}.xlsx`);

        showSuccess('Einzelpostenliste gespeichert. Sie können die Datei hier auch wieder hochladen.');
    }

    // ============================================================
    // Zuruecksetzen
    // ============================================================

    /**
     * Setzt die Anwendung zurueck: Loescht alle Transaktionen und den Datei-Upload.
     * Erfordert eine Bestaetigung durch den Benutzer.
     */
    function resetApp() {
        if (!confirm('Möchten Sie wirklich alle Transaktionen löschen und von vorne beginnen?')) {
            return;
        }

        currentTransactions = [];
        fileInput.value = '';
        fileName.textContent = '';
        updatePreview();
        hideError();
    }

    // ============================================================
    // Konfigurationsverwaltung: localStorage
    // ============================================================

    /**
     * Speichert die aktuelle Konfiguration im localStorage des Browsers.
     * Wird bei jeder Feldaenderung automatisch aufgerufen (Auto-Save).
     *
     * Gespeicherte Felder: Zahlungsart, Pain-Format, Initiator, Datum,
     * Glaeubigeor-Daten, Sequenztyp, Instrumentierung, Buchungswunsch,
     * Auftraggeber-Daten.
     */
    function saveConfigToStorage() {
        const config = {
            paymentType: currentPaymentType,
            painFormat: painFormatSelect.value,
            initiatorName: initiatorNameInput.value,
            executionDate: executionDateInput.value,
            creditorName: creditorNameInput.value,
            creditorIBAN: creditorIBANInput.value,
            creditorBIC: creditorBICInput.value,
            creditorId: creditorIdInput.value,
            sequenceType: sequenceTypeSelect.value,
            localInstrumentation: localInstrumentationSelect.value,
            batchBooking: batchBookingSelect.value,
            debtorName: debtorNameInput.value,
            debtorIBAN: debtorIBANInput.value,
            debtorBIC: debtorBICInput.value
        };

        try {
            localStorage.setItem('sepaConfig', JSON.stringify(config));
        } catch (e) {
            // localStorage kann voll sein oder im privaten Modus blockiert
            console.warn('Could not save config to localStorage:', e);
        }
    }

    // ============================================================
    // Konfigurationsverwaltung: JSON-Datei
    // ============================================================

    /**
     * Speichert die aktuelle Konfiguration als JSON-Datei (Download).
     * Die Datei kann spaeter wieder geladen werden, auch auf anderen Geraeten.
     *
     * Dateiname: sepa-config-YYYY-MM-DD.json
     */
    /**
     * Loescht die im localStorage gespeicherten Kontoangaben und Einstellungen
     * und leert die zugehoerigen Felder. Die Zahlungsliste bleibt unberuehrt.
     */
    function clearSavedConfig() {
        if (!confirm('Gespeicherte Kontoangaben und Einstellungen in diesem Browser löschen?')) {
            return;
        }

        try {
            localStorage.removeItem('sepaConfig');
        } catch (e) {
            console.warn('Could not clear localStorage:', e);
        }

        [initiatorNameInput, executionDateInput, creditorNameInput, creditorIBANInput,
         creditorBICInput, creditorIdInput, debtorNameInput, debtorIBANInput, debtorBICInput].forEach(field => {
            field.value = '';
            field.classList.remove('valid', 'invalid');
            removeValidationMessage(field);
        });
        sequenceTypeSelect.value = 'RCUR';
        localInstrumentationSelect.value = 'CORE';
        batchBookingSelect.value = 'false';
        updatePainFormatOptions(currentPaymentType);
        [painFormatSelect, sequenceTypeSelect, localInstrumentationSelect, batchBookingSelect].forEach(select => {
            select.classList.remove('valid', 'invalid');
        });

        updateFileSummary();
        showSuccess('Die gespeicherten Angaben wurden aus diesem Browser gelöscht.');
    }

    function saveConfigToFile() {
        const config = {
            paymentType: currentPaymentType,
            painFormat: painFormatSelect.value,
            initiatorName: initiatorNameInput.value,
            executionDate: executionDateInput.value,
            creditorName: creditorNameInput.value,
            creditorIBAN: creditorIBANInput.value,
            creditorBIC: creditorBICInput.value,
            creditorId: creditorIdInput.value,
            sequenceType: sequenceTypeSelect.value,
            localInstrumentation: localInstrumentationSelect.value,
            batchBooking: batchBookingSelect.value,
            debtorName: debtorNameInput.value,
            debtorIBAN: debtorIBANInput.value,
            debtorBIC: debtorBICInput.value
        };

        // JSON mit Einrueckung fuer Lesbarkeit formatieren
        const jsonString = JSON.stringify(config, null, 2);

        // JSON-Datei als Download ausloesen
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sepa-config-${localToday()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showSuccess('Einstellungen als Datei gespeichert.');
    }

    /**
     * Laedt die Konfiguration aus dem localStorage und befuellt die Formularfelder.
     * Wird beim Seitenstart aufgerufen, um die letzte Konfiguration wiederherzustellen.
     */
    function loadConfigFromStorage() {
        try {
            const savedConfig = localStorage.getItem('sepaConfig');
            if (!savedConfig) return;

            const config = JSON.parse(savedConfig);

            // Zahlungsart wiederherstellen (loeut auch UI-Aktualisierung aus)
            if (config.paymentType) switchPaymentType(config.paymentType);

            // Alle Felder befuellen (nur wenn Wert vorhanden)
            if (config.painFormat) painFormatSelect.value = config.painFormat;
            if (config.initiatorName) initiatorNameInput.value = config.initiatorName;
            if (config.executionDate) executionDateInput.value = config.executionDate;
            if (config.creditorName) creditorNameInput.value = config.creditorName;
            if (config.creditorIBAN) creditorIBANInput.value = config.creditorIBAN;
            if (config.creditorBIC) creditorBICInput.value = config.creditorBIC;
            if (config.creditorId) creditorIdInput.value = config.creditorId;
            if (config.sequenceType) sequenceTypeSelect.value = config.sequenceType;
            if (config.localInstrumentation) localInstrumentationSelect.value = migrateLocalInstrument(config.localInstrumentation);
            if (config.batchBooking !== undefined) batchBookingSelect.value = String(config.batchBooking) === 'true' ? 'true' : 'false';
            if (config.debtorName) debtorNameInput.value = config.debtorName;
            if (config.debtorIBAN) debtorIBANInput.value = config.debtorIBAN;
            if (config.debtorBIC) debtorBICInput.value = config.debtorBIC;

        } catch (e) {
            console.warn('Could not load config from localStorage:', e);
        }
    }

    // ============================================================
    // Benachrichtigungen (Erfolg/Fehler)
    // ============================================================

    /**
     * Zeigt eine Fehlermeldung im Error-Banner an und scrollt dorthin.
     *
     * @param {string} message - Fehlermeldungstext
     */
    function showError(message) {
        errorSection.style.display = 'block';
        errorMessage.textContent = message;
        errorSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    /**
     * Versteckt die Fehlermeldung.
     */
    function hideError() {
        errorSection.style.display = 'none';
    }

    /**
     * Zeigt eine temporaere Erfolgsmeldung als Toast-Notification an.
     * Die Nachricht erscheint oben rechts und verschwindet nach 3 Sekunden.
     *
     * @param {string} message - Erfolgsmeldungstext
     */
    function showSuccess(message, variant) {
        const isInfo = variant === 'info';
        const toast = document.createElement('div');
        toast.className = isInfo ? 'toast toast--info' : 'toast';
        toast.textContent = message;
        toastContainer.appendChild(toast);

        // Hinweise stehen laenger, weil sie mehr Text zum Lesen enthalten.
        setTimeout(() => {
            toast.classList.add('is-leaving');
            setTimeout(() => toast.remove(), 200);
        }, isInfo ? 9000 : 4000);
    }

    // ============================================================
    // Hilfsfunktionen
    // ============================================================

    /**
     * Generiert eine eindeutige Nachrichten-ID fuer den SEPA GroupHeader.
     * Format: MSG-{timestamp}-{random}
     *
     * @returns {string} Eindeutige ID (z.B. "MSG-1706180400000-a1b2c3d4e")
     */
    function generateMessageId() {
        return 'MSG-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    }

    /**
     * Leitet den BIC aus einer deutschen IBAN ab (Bankleitzahl = Stellen 5-12).
     *
     * Hintergrund: Seit 2016 ist der BIC im SEPA-Raum optional. Ohne BIC erzeugt
     * die Lib <FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>. Manche
     * (aeltere) Bankprogramme validieren aber gegen ein Schema, dessen
     * <FinInstnId> nur <BIC> erlaubt, und lehnen dann jedes <Othr> ab
     * ("no declaration found for element 'Othr'"). Damit Nutzer keinen BIC
     * eintippen muessen, ermitteln wir ihn aus der IBAN.
     *
     * Die Zuordnung stammt aus der offiziellen Bankleitzahlendatei der Deutschen
     * Bundesbank (blz-bic.js, per <script> geladen). Fehlt die Tabelle oder ist
     * die BLZ unbekannt/die IBAN nicht deutsch, wird '' zurueckgegeben – dann
     * bleibt es beim NOTPROVIDED-Fallback der Lib (schadet SEPA-konformen Banken
     * nicht).
     *
     * @param {string} iban - IBAN (mit oder ohne Leerzeichen)
     * @returns {string} Abgeleiteter BIC (8 oder 11 Zeichen) oder ''
     */
    function deriveBIC(iban) {
        const clean = Zahlungen.cleanIban(iban);
        // Nur deutsche IBANs (DE + 2 Pruefziffern + 8 BLZ + 10 Konto = 22 Zeichen)
        if (!/^DE\d{20}$/.test(clean)) return '';
        const table = (typeof window !== 'undefined' && window.SEPA_BLZ_BIC) || {};
        return table[clean.substr(4, 8)] || '';
    }

    /**
     * Migriert gespeicherte Konfigurationen auf gueltige Lastschrift-Arten.
     *
     * COR1 ("Eil-Lastschrift") wurde zum 21.11.2016 abgeschafft; CORE hat die
     * verkuerzte Vorlaufzeit uebernommen. Die Option ist deshalb aus dem
     * Auswahlfeld entfernt. Ohne diese Migration wuerde ein alter Wert aus dem
     * localStorage oder einer exportierten Konfigurationsdatei das Auswahlfeld
     * auf einen nicht existierenden Eintrag setzen – der Wert waere dann leer
     * und die XML enthielte ein leeres <Cd/>.
     *
     * @param {string} value - Gespeicherter Wert
     * @returns {string} Gueltiger Wert (CORE oder B2B)
     */
    function migrateLocalInstrument(value) {
        return value === 'COR1' ? 'CORE' : value;
    }

    /**
     * Sammelt waehrend einer Generierung alle Felder, die durch die
     * Zeichensatz-Umwandlung veraendert wurden – damit der Nutzer nicht
     * raetselt, warum in der XML ploetzlich "Mueller" statt "Müller" steht.
     * Wird zu Beginn von generateAndDownload() geleert.
     */
    let sepaTextChanges = [];

    /**
     * Wandelt Freitext in den SEPA-Zeichensatz (EPC217-08) um und kuerzt ihn
     * auf die Feldlaenge. Delegiert an SEPA.toSepaText() aus sepa.min.js, damit
     * Browser und Tests dieselbe Implementierung verwenden.
     *
     * Hintergrund: Die XML ist zwar UTF-8-kodiert, viele Bankprogramme
     * akzeptieren aber nur den EPC-Zeichenvorrat und lehnen Umlaute ab bzw.
     * ersetzen sie still durch Fragezeichen. Umlaute werden deshalb nach
     * deutscher Konvention aufgeloest (ä→ae, ö→oe, ü→ue, ß→ss).
     *
     * Ausnahme Oesterreich: Mit einem PSA-Format bleiben Umlaute und die
     * weiteren dort erlaubten Zeichen (€ & @ ...) erhalten – die PSA-Schemata
     * sehen sie ausdruecklich vor.
     *
     * Bewusst NUR fuer Freitext (Namen, Verwendungszweck) – Referenzen laufen
     * ueber sepaId(), und IBAN, BIC, Glaeubiger-ID oder Datumsfelder gar nicht:
     * die sind bereits auf A-Z/0-9 beschraenkt und wuerden durch eine
     * Umwandlung nur riskieren, ihre Pruefziffer zu verlieren.
     *
     * @param {*} value - Eingabewert (auch Zahlen aus Excel-Importen)
     * @param {number} maxLen - Maximale Feldlaenge (70 Nm, 140 Ustrd)
     * @param {string} painFormat - Gewaehltes Format (bestimmt den Zeichensatz)
     * @returns {string} Text im SEPA-Zeichensatz
     */
    function sepaText(value, maxLen, painFormat) {
        return convertForSepa(value, maxLen, (s, n) => SEPA.toSepaText(s, n, painFormat));
    }

    /**
     * Wandelt eine Referenz (EndToEndId, Mandatsreferenz) in eine SEPA-konforme
     * ID um: immer Basiszeichensatz – auch in Oesterreich, dort erlaubt der Typ
     * Max35Text_REF keine Umlaute –, kein "/" am Anfang/Ende, kein "//".
     *
     * @param {*} value - Eingabewert (auch Zahlen aus Excel-Importen)
     * @param {number} maxLen - Maximale Laenge (35)
     * @returns {string} Bereinigte ID (leer, wenn nichts uebrig bleibt)
     */
    function sepaId(value, maxLen) {
        return convertForSepa(value, maxLen, SEPA.toSepaId);
    }

    /**
     * Gemeinsamer Ablauf von sepaText()/sepaId(): umwandeln, ggf. kuerzen,
     * Aenderung fuer den Hinweis nach dem Download protokollieren.
     *
     * @param {*} value - Eingabewert
     * @param {number} maxLen - Maximale Feldlaenge
     * @param {function(string, number=): string} convert - Umwandlung aus sepa.min.js
     * @returns {string} Umgewandelter Wert
     */
    function convertForSepa(value, maxLen, convert) {
        const original = (value === null || value === undefined ? '' : String(value)).trim();
        let converted = convert(original);

        // Nur kuerzen, wenn erst die Umwandlung das Feld ueberlaufen laesst
        // ("ß" → "ss", "€" → "EUR" verlaengern den Text). War die Eingabe schon
        // zu lang, bleibt sie zu lang – dann schlaegt die Laengenpruefung der
        // Library an und der Nutzer bekommt eine Fehlermeldung, statt dass
        // seine Daten still abgeschnitten werden.
        if (original.length <= maxLen && converted.length > maxLen) {
            converted = convert(original, maxLen);
        }

        if (original && converted !== original) {
            sepaTextChanges.push({ from: original, to: converted });
        }
        return converted;
    }

    /**
     * Formatiert einen Betrag als Euro-Waehrungsstring (deutsches Format).
     * Beispiel: 1234.56 → "1.234,56 €"
     *
     * @param {number} amount - Betrag
     * @returns {string} Formatierter Waehrungsstring
     */
    function formatCurrency(amount) {
        return new Intl.NumberFormat('de-DE', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    }

    /**
     * Escaped HTML-Sonderzeichen in einem Text (XSS-Schutz).
     * Verwendet ein temporaeres DOM-Element fuer sicheres Escaping.
     *
     * @param {string} text - Zu escapender Text
     * @returns {string} HTML-sicherer Text
     */
    /**
     * Anzeige einer IBAN: ohne Leerzeichen, genau so, wie sie in die
     * XML-Datei geschrieben wird (frueher in Vierergruppen).
     * @param {string} iban
     * @returns {string} z.B. "DE89370400440532013000"
     */
    function formatIban(iban) {
        return Zahlungen.cleanIban(iban);
    }

    /**
     * Datum als JJJJ-MM-TT, so wie es in der XML steht – damit Excel-Export
     * und Datei dasselbe Datum zeigen. Nicht lesbare Werte bleiben unveraendert.
     *
     * @param {*} value - Datum aus Excel-Import oder Eingabe
     * @returns {string}
     */
    function isoDate(value) {
        const iso = SEPA.toIsoDate(value);
        return iso === null ? String(value) : iso;
    }

    /**
     * Das heutige Datum auf dem Geraet des Nutzers. toISOString() waere UTC
     * und zeigte in Deutschland bis 1 bzw. 2 Uhr nachts noch den Vortag.
     *
     * @returns {string} JJJJ-MM-TT
     */
    function localToday() {
        return SEPA.toIsoDate(new Date());
    }

    /**
     * @param {string} iso - Datum als JJJJ-MM-TT
     * @returns {string} z.B. "06.11.2026"
     */
    function germanDate(iso) {
        return iso.split('-').reverse().join('.');
    }

    /**
     * Anzeige des Mandatsdatums in der Zahlungsliste.
     *
     * @param {*} value - Mandatsdatum einer Zahlung
     * @returns {string}
     */
    function mandateDateLabel(value) {
        const iso = SEPA.toIsoDate(value);
        if (iso === null) return `„${value}“ nicht lesbar`;
        return iso ? germanDate(iso) : 'nicht angegeben';
    }

    /**
     * Kuerzt eine Zeilenliste fuer Fehlermeldungen: Wenn eine ganze Spalte nicht
     * passt, waeren sonst alle 200 Zeilen in der Meldung aufgezaehlt.
     *
     * @param {string[]} rows - Beschreibung der betroffenen Zeilen
     * @returns {string}
     */
    function summarizeRows(rows) {
        const shown = rows.slice(0, 5).join('; ');
        return rows.length > 5 ? `${shown} und ${rows.length - 5} weitere.` : `${shown}.`;
    }

    /**
     * Laedt die Excel-Bibliothek (SheetJS) erst bei Bedarf. Sie ist mit
     * rund 880 KB groesser als der ganze Rest der Seite und wird nur fuer
     * Import und Vorlage gebraucht. Sie liegt lokal unter vendor/, damit kein
     * Abruf bei einem fremden CDN entsteht.
     *
     * @returns {Promise<Object>} Das XLSX-Objekt
     */
    let xlsxPromise = null;
    function ensureXlsx() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        if (!xlsxPromise) {
            xlsxPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'vendor/xlsx-0.18.5.full.min.js';
                script.onload = () => resolve(window.XLSX);
                script.onerror = () => {
                    xlsxPromise = null;
                    reject(new Error('Die Excel-Funktion konnte nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung und laden Sie die Seite neu.'));
                };
                document.head.appendChild(script);
            });
        }
        return xlsxPromise;
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
});
