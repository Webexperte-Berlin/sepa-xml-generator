# SEPA-XML Generator

Kostenloser, datenschutzfreundlicher SEPA-XML Generator fuer Lastschriften (pain.008) und Ueberweisungen (pain.001). Laeuft vollstaendig im Browser - keine Daten verlassen Ihren Computer.

**Live-Version:** [sepa-xml-generator.de](https://www.sepa-xml-generator.de)

---

## Funktionen

- **SEPA-Lastschrift** (Geld einziehen) - pain.008.001.02 / pain.008.001.08
- **SEPA-Ueberweisung** (Geld senden) - pain.001.001.03 / pain.001.001.08 / pain.001.001.09
- **Oesterreich** - Profile der PSA (Payment Services Austria): pain.001.001.09.austrian.005 / pain.008.001.08.austrian.004
- **Excel-Upload** - Transaktionen per Excel-Datei (.xlsx/.xls) importieren; nach dem Hochladen Bereich markieren und Spalten zuordnen, Zeilen ohne IBAN auf Wunsch auslassen
- **Name aus Vor- und Nachname** - beim Excel-Import zwei Spalten zu einem Namen zusammensetzen ("Max Mustermann" oder "Mustermann, Max")
- **Manuelle Eingabe** - Transaktionen einzeln hinzufuegen
- **Liste bearbeiten** - jede Zahlung vor dem Export aendern; jede IBAN wird angezeigt als gueltig/ungueltig (Land, Laenge, Pruefziffer), IBANs werden einheitlich ohne Leerzeichen gespeichert
- **Verwendungszweck fuer alle** - einen Text bei allen Zahlungen (oder nur bei leeren) eintragen, Platzhalter `{name}`, rueckgaengig machbar
- **Abgleich mit der Bank** - SEPA-Datei(en) vom letzten Einzug (pain.008, pain.001, camt.052/053/054) einlesen, auch mehrere Dateien gleichzeitig (Mehrfachauswahl oder Drag & Drop); doppelte Eintraege werden entfernt; Zuordnung ueber die IBAN, Unterschiede hervorgehoben, je Eintrag die ganze Version waehlen (Ihre Liste oder Bank-Datei) oder einzelne Angaben von der einen oder anderen Seite uebernehmen (BIC wird nicht verglichen); eigene Tabellen fuer Eintraege nur in der Liste bzw. nur in der Bank-Datei
- **Einzelpostenliste** - Zahlungen mit Summe drucken, als PDF oder als Excel-Datei sichern (wieder einlesbar)
- **Sammel- oder Einzelbuchung** - Buchungswunsch an die Bank (BtchBookg), Voreinstellung Einzelbuchung
- **Konfiguration speichern/laden** - Bankdaten als JSON-Datei sichern
- **Auto-Save** - Einstellungen werden automatisch im Browser (localStorage) gespeichert
- **Echtzeit-Validierung** - IBAN-Checksumme, BIC-Format, Betraege, Glaeubiger-ID
- **Offline-Version** - Download als ZIP; eine einzige HTML-Datei, die per Doppelklick ohne Internet und ohne Installation laeuft

## Datenschutz & Sicherheit

| Eigenschaft | Status |
|---|---|
| Datenverarbeitung | 100% lokal im Browser |
| Serveruebertragung | Keine |
| Cookies / Tracking | Keine |
| DSGVO-konform | Ja |
| Open Source | Ja - vollstaendig einsehbar |
| Abhaengigkeiten | Nur SheetJS (Excel-Parsing), lokal eingebunden |
| Externe Anfragen | Keine – Schriften und Bibliotheken liegen auf dem eigenen Server |

**Alle Bankdaten, IBANs, Namen und Betraege werden ausschliesslich in Ihrem Browser verarbeitet. Es findet keinerlei Kommunikation mit externen Servern statt.**

## Projektstruktur

```
sepa-xml-generator/
├── index.html            # Seite: Generator, Anleitung, Formate, FAQ, strukturierte Daten
├── sepa-generator.js     # Anwendungslogik (Event-Handling, Validierung, XML-Erzeugung)
├── sepa.min.js           # SEPA-Bibliothek (XML-Dokumentstruktur, ISO 20022 Standard)
├── blz-bic.js            # BLZ->BIC-Tabelle der Bundesbank
├── excel-mapping.js      # Excel-Import: Bereich und Spalten erkennen, Betraege lesen
├── zahlungen.js          # IBAN-Pruefung, Verwendungszweck fuer alle, Bank-Datei lesen und abgleichen
├── style.css             # Gestaltung (responsive, ohne Framework)
├── fonts/                # Source Sans 3 und Atkinson Hyperlegible Mono (SIL OFL), selbst gehostet
├── vendor/               # SheetJS 0.18.5, wird erst bei Bedarf nachgeladen
├── favicon.svg, apple-touch-icon.png, og-image.png
├── robots.txt, sitemap.xml, llms.txt
├── package.json          # Node.js-Konfiguration (Tests und Build)
├── tools/
│   ├── build.mjs         # Paket fuer den Webserver mit Offline-Version (npm run build)
│   ├── fetch-xsd.mjs     # Schemata fuer die Tests laden
│   └── build-blz-bic.mjs # BLZ->BIC-Tabelle erzeugen
├── tests/
│   ├── sepa.test.js      # Automatisierte Tests
│   ├── excel-mapping.test.js # Bereich, Spaltenzuordnung, Vor-/Nachname, Betraege, IBAN-Filter
│   ├── zahlungen.test.js # IBAN-Pruefung, Sammel-Verwendungszweck, Bank-Datei, Abgleich
│   ├── oberflaeche.test.js # Import, Liste und Abgleich im Browser (Playwright, optional)
│   ├── build.test.js     # Paket, Offline-Version, FAQ-Abgleich (20 Tests)
│   └── xsd/              # ISO-Schemata, psa/ = Profile fuer Oesterreich
└── README.md             # Diese Datei
```

## Unterstuetzte SEPA-Formate

### Lastschrift (Direct Debit)
| Format | Beschreibung | Empfehlung |
|---|---|---|
| pain.008.001.02 | Aeltere Version | Nur bei Kompatibilitaetsproblemen |
| pain.008.001.08 | Aktuelle Version | Empfohlen |
| pain.008.001.08.austrian.004 | PSA-Profil fuer Oesterreich (CORE + B2B) | Konto bei einer oesterreichischen Bank |

### Ueberweisung (Credit Transfer)
| Format | Beschreibung | Empfehlung |
|---|---|---|
| pain.001.001.03 | Aeltere Version | Nur bei Kompatibilitaetsproblemen |
| pain.001.001.08 | Neuere Version | - |
| pain.001.001.09 | Neueste Version | Empfohlen |
| pain.001.001.09.austrian.005 | PSA-Profil fuer Oesterreich | Konto bei einer oesterreichischen Bank |

### Oesterreich (PSA)
Oesterreichische Banken pruefen Einreichungen gegen die Spezifikation der
[PSA Payment Services Austria](https://zv.psa.at/de/download/xml/kunde-bank/rb-2023/xml-schemata-2.html)
(Regelwerk RB 2023). Die Profile fuehren keinen eigenen Namespace ein: Die Datei
ist ein gewoehnliches pain.001.001.09 bzw. pain.008.001.08, das die PSA per
`xs:redefine` einschraenkt. Unterschiede zur Standardausgabe:

| | Standard (.09 / .08) | Oesterreich (PSA) |
|---|---|---|
| Umlaute, `& € @ § % ...` in Namen/Verwendungszweck | umgewandelt (ae/oe/ue, `&`->`+`) | bleiben erhalten |
| Referenzen (EndToEndId, Mandatsreferenz) | Basiszeichensatz | Basiszeichensatz (Typ `Max35Text_REF`) |
| Ueberweisung ohne Empfaenger-BIC | `<CdtrAgt>` mit `Othr/NOTPROVIDED` | `<CdtrAgt>` entfaellt (nur `BICFI` zulaessig) |
| Adresse Auftraggeberseite (`Dbtr` bzw. `Cdtr` im PmtInf) | `Ctry` + `AdrLine` | entfaellt (nicht zulaessig) |
| Adresse Gegenpartei | `Ctry` + `AdrLine` | strukturiert: `StrtNm`, `TwnNm` (max. 35), `Ctry` |
| `xsi:schemaLocation` | `pain.001.001.09.xsd` | `ISO.pain.001.001.09.austrian.005.xsd` |

Fuer alle Formate gilt: Referenzen beginnen und enden nicht mit `/` und enthalten
kein `//` (EPC-Regel; das PSA-Schema prueft sie per Muster).

## Benutzung

### 1. Zahlungsart waehlen
- **Lastschrift**: Fuer Mitgliedsbeitraege, Abos, wiederkehrende Einzuege
- **Ueberweisung**: Fuer Gehaelter, Lieferanten, Auszahlungen

### 2. Konfiguration eingeben
- Initiator-Name (wer erstellt die Datei)
- Ausfuehrungsdatum (optional, Standard: heute)
- **Bei Lastschrift**: Glaeubiger-Name, IBAN, BIC, Glaeubiger-ID, Sequenztyp, Instrumentierung
- **Bei Ueberweisung**: Auftraggeber-Name, IBAN, BIC

### 3. Transaktionen hinzufuegen

**Per Excel-Upload:**
1. Vorlage herunterladen und Daten eintragen – oder eine eigene Excel-Datei verwenden
2. Datei hochladen (Drag & Drop oder Klick)
3. **Bereich markieren:** Der Generator zeigt das Arbeitsblatt mit Spaltenbuchstaben
   und Zeilennummern. Den Bereich mit den Zahlungen mit der Maus ziehen
   (oder Klick + Umschalt-Klick, oder ueber die Felder Von/Bis Spalte und Zeile).
   Bei mehreren Arbeitsblaettern laesst sich das Blatt waehlen. Ein Vorschlag
   ist schon markiert: ab der Zeile mit erkannten Ueberschriften, ohne Summenzeile.
4. **Spalten zuordnen:** Fuer jede Angabe die passende Spalte waehlen; Vorschlaege
   anhand der Ueberschriften (bzw. bei IBAN und BIC anhand des Inhalts) sind
   eingetragen. Mit "Zeilen ohne IBAN auslassen" fallen Zeilen mit leerer IBAN weg.
   Eine Vorschau zeigt die ersten Zahlungen und die Summe.
5. "Zahlungen uebernehmen" – danach geht es wie gewohnt weiter.

Betraege duerfen Zahlen oder Text sein (`45,00`, `1.234,56 €`, `1.234`, `1,234.56`).

**Erwartete Spalten (Lastschrift):**
| Name | IBAN | BIC | Betrag | Verwendungszweck | Mandatsreferenz | Mandatsdatum |
|---|---|---|---|---|---|---|

**Erwartete Spalten (Ueberweisung):**
| Name | IBAN | BIC | Betrag | Verwendungszweck | Referenz |
|---|---|---|---|---|---|

Die Spaltenbezeichnungen werden flexibel erkannt (deutsch/englisch, gross/klein); andere Bezeichnungen ordnen Sie im Dialog selbst zu.

Das Mandatsdatum ist das Datum der Unterschrift, nicht die Faelligkeit. Es darf
eine Excel-Datumszelle oder Text (`TT.MM.JJJJ`, `JJJJ-MM-TT`) sein und landet
tagesgenau in der Datei. Fehlt es, steht das heutige Datum in der Datei und der
Generator weist darauf hin; nicht lesbare Werte stoppt er mit einer Meldung.

**Per manueller Eingabe:**
- Formular ausfuellen und "Zahlung hinzufuegen" klicken
- Beliebig viele Transaktionen nacheinander hinzufuegen

### 4. XML generieren
- Vorschau pruefen
- "SEPA-XML generieren und herunterladen" klicken
- Datei wird automatisch heruntergeladen
- XML-Datei im Online-Banking hochladen

## Konfigurationsdateien

Bankdaten koennen als JSON-Datei gespeichert und spaeter wieder geladen werden:

```json
{
  "paymentType": "transfer",
  "painFormat": "pain.001.001.09",
  "initiatorName": "Meine Firma GmbH",
  "executionDate": "2026-02-15",
  "debtorName": "Meine Firma GmbH",
  "debtorIBAN": "DE89370400440532013000",
  "debtorBIC": "COBADEFFXXX"
}
```

## Technische Details

### Architektur
Die Anwendung besteht aus drei Schichten:

1. **UI-Schicht** (`index.html` + `style.css`) - HTML-Formulare, Vorschautabelle, FAQ
2. **Anwendungslogik** (`sepa-generator.js`) - Event-Handling, Validierung, Datentransformation
3. **SEPA-Bibliothek** (`sepa.min.js`) - ISO 20022 XML-Dokumenterzeugung mit Validierung

### XML-Erzeugungsablauf
```
Excel/Manuelle Eingabe
        ↓
Transaktions-Objekte (JS)
        ↓
SEPA.Document erstellen (pain-Format)
        ↓
PaymentInfo erstellen + konfigurieren
        ↓
Transaktionen erstellen + hinzufuegen
        ↓
doc.addPaymentInfo(info)
        ↓
doc.toString() → XML-String
        ↓
Blob → Download
```

### Validierungen
- **IBAN**: Mod-97-Checksumme (ISO 13616)
- **BIC**: 8 oder 11 Zeichen, Format [A-Z]{6}[A-Z0-9]{2,5}
- **Glaeubiger-ID**: Mod-97-Checksumme (Bundesbank-Format)
- **Betrag**: 0.01 - 999.999.999,99 EUR, max. 2 Dezimalstellen
- **Verwendungszweck**: Max. 140 Zeichen
- **Mandatsreferenz**: Max. 35 Zeichen, SEPA-Zeichensatz
- **BIC/IBAN-Land**: Laendercode-Abgleich

### SEPA-Zeichensatz (EPC217-08)
Freitextfelder (Namen, Verwendungszweck, Referenzen) werden vor der XML-Erzeugung
automatisch in den EPC-Zeichenvorrat umgewandelt:

    a-z A-Z 0-9 Leerzeichen und / - ? : ( ) . , ' +

Umlaute werden nach deutscher Konvention aufgeloest (ae/oe/ue/ss), Akzente anderer
Sprachen auf den Grundbuchstaben reduziert (é -> e), und Sonderzeichen sinnvoll
ersetzt (& -> +, EUR-Zeichen -> EUR). Hintergrund: Viele Bankprogramme akzeptieren
nur diesen Zeichenvorrat und lehnen Umlaute ab oder ersetzen sie still durch
Fragezeichen -- auch wenn die Datei korrekt UTF-8-kodiert ist.

Nicht umgewandelt werden IBAN, BIC, Glaeubiger-ID und Datumsfelder: die sind
bereits auf A-Z/0-9 beschraenkt und wuerden durch eine Umwandlung nur riskieren,
ihre Pruefziffer zu verlieren.

### Lastschrift-Arten (LclInstrm/Cd)
- **CORE** -- Basisverfahren fuer alle Kunden (Privat + Firma), Vorlaufzeit
  1 Bankarbeitstag. Vorauswahl.
- **B2B** -- Firmenlastschrift, keine Rueckgabe moeglich, setzt ein B2B-Mandat voraus.

**COR1** (die fruehere "Eil-Lastschrift" mit D-1) wurde am 21.11.2016
abgeschafft: seither gilt die verkuerzte Vorlaufzeit fuer CORE, und CORE hat die
Funktion uebernommen. Die Schemata der Kreditwirtschaft kennen den Code nicht
mehr und lehnen ab mit `Element 'Cd': [facet 'enumeration'] The value 'COR1' is
not an element of the set`. Der Code wurde aus der Auswahl entfernt; gespeicherte
Konfigurationen mit COR1 werden beim Laden auf CORE gehoben.

### Formatabhaengige Schema-Unterschiede
Die pain-Formate ab `.08` setzen auf den ISO-20022-Basistypen von 2019 auf und
unterscheiden sich in zwei Elementen von `.02`/`.03`:

| | pain.008.001.02 / pain.001.001.03 | pain.008.001.08 / pain.001.001.08 / .09 |
|---|---|---|
| BIC in `<FinInstnId>` | `<BIC>` | `<BICFI>` (auch in den PSA-Profilen) |
| `<ReqdExctnDt>` (nur pain.001) | flache ISODate | `<ReqdExctnDt><Dt>...</Dt></ReqdExctnDt>` |

Ein pauschales Ersetzen von `BIC` durch `BICFI` waere deshalb falsch -- es wuerde
die weiterhin verbreiteten Formate `.02`/`.03` ungueltig machen.

### Browser-APIs
- `localStorage` - Persistente Konfigurationsspeicherung
- `File API` - Excel-Datei-Upload
- `Blob API` - XML-Datei-Download
- `DOMImplementation` - XML-Dokumenterzeugung
- `XMLSerializer` - XML-zu-String-Serialisierung

### Externe Bibliotheken
- [SheetJS (XLSX)](https://sheetjs.com/) v0.18.5 - Excel-Dateien lesen/schreiben. Liegt unter
  `vendor/` und wird erst geladen, wenn jemand den Excel-Bereich nutzt (rund 880 KB, die
  beim ersten Seitenaufruf nicht anfallen). In der Offline-Version ist es eingebettet.
- Schriften (SIL Open Font License, Lizenztexte in `fonts/`):
  [Source Sans 3](https://github.com/adobe-fonts/source-sans) fuer Text und Ueberschriften,
  [Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono)
  fuer IBAN, BIC und andere Codes – sie unterscheidet 0/O und 1/l/I eindeutig.
- Keine weiteren Laufzeit-Abhaengigkeiten. Die Seite stellt keine Anfragen an fremde Server
  (frueher wurden SheetJS vom CDN und damit die IP-Adresse an Cloudflare uebertragen).

### SEO und Auffindbarkeit in KI-Suchen
- `index.html` enthaelt strukturierte Daten (JSON-LD: `WebApplication`, `Organization`,
  `FAQPage`). Die FAQ-Texte im JSON-LD muessen woertlich dem sichtbaren Abschnitt
  "Haeufige Fragen" entsprechen – bei Aenderungen beide Stellen anpassen.
- `robots.txt` erlaubt Suchmaschinen und KI-Crawlern (GPTBot, ClaudeBot, PerplexityBot ...)
  den Zugriff; `sitemap.xml` und `llms.txt` (Kurzbeschreibung fuer Sprachmodelle) liegen im
  Wurzelverzeichnis. `lastmod` in der Sitemap und `dateModified` im JSON-LD bei inhaltlichen
  Aenderungen mitziehen.

## Tests

```bash
# Abhaengigkeiten installieren (nur xmldom fuer Node.js-XML-Verarbeitung)
npm install

# Tests ausfuehren
npm test
```

Die Tests der Oberflaeche laufen im echten Browser und brauchen Playwright.
Ohne Playwright werden sie uebersprungen. Einmalig einrichten:

```bash
npm install --no-save playwright && npx playwright install chromium
```

### Testabdeckung (467 Tests)
| Suite | Beschreibung |
|---|---|
| Lastschrift x Formate | Alle pain.008-Formate mit verschiedenen Optionen |
| Ueberweisung x Formate | Alle pain.001-Formate mit verschiedenen Optionen |
| Sequenztyp x Lastschrift-Art | Matrix (FRST/RCUR/OOFF/FNAL x CORE/B2B) |
| IBAN-Validierung | Gueltige + ungueltige IBANs |
| Glaeubiger-ID-Validierung | Gueltige + ungueltige IDs |
| Fehlerfaelle & Grenzwerte | Betraege, BIC, Mandate, Zeichenlaengen |
| Dokumentstruktur | addPaymentInfo-Verhalten |
| Typbehandlung | Date vs. String fuer grpHdr.created |
| Integration | Vollstaendige Ablauf-Simulationen |
| Excel-Import | Spalten-Mapping, Datenverarbeitung, End-to-End |
| BLZ->BIC-Ableitung | Bundesbank-Tabelle, Fallbacks |
| **Schema-Validierung (XSD)** | Jedes erzeugte Dokument gegen das echte ISO- bzw. PSA-Schema |
| BIC vs. BICFI | Formatabhaengiger Elementname |
| ReqdExctnDt-Struktur | ISODate vs. DateAndDateTime2Choice |
| SEPA-Zeichensatz | Umwandlung und Wirkung im XML, PSA-Profil, Referenzen (`toSepaId`) |
| PSA-Profile | Formatzuordnung, Namespace, AT-spezifische Auslassungen |
| Lastschrift-Art | CORE/B2B gueltig, COR1 abgelehnt |
| Konfigurations-Migration | Gespeichertes COR1 wird auf CORE gehoben |
| Sammelbuchung (BtchBookg) | true/false an der Schema-Position nach PmtMtd, alle Formate, XSD |
| Build und Offline-Version | Paket enthaelt jede verlinkte Datei, Offline-Datei ohne Verweise auf lokale Dateien |
| FAQ und JSON-LD | Sichtbare Fragen und strukturierte Daten wortgleich |

### Schema-Validierung
Die Zeichenketten-Pruefungen der uebrigen Suiten reichen nicht aus: drei
schema-brechende Fehler sind so unentdeckt in Produktion gelangt und erst durch
Nutzer-Rueckmeldungen aufgefallen. Seither wird jedes erzeugte Dokument mit
`xmllint` gegen das echte ISO-Schema validiert.

Die XSDs liegen eingecheckt in `tests/xsd/`, damit die Tests ohne Netzzugriff
laufen. Aktualisieren:

```bash
node tools/fetch-xsd.mjs
```

Die eingecheckten Schemata sind die vom EPC veroeffentlichte **Core**-Variante
(Typname `..._SDD_Core_C2PSP`). Sie lassen in `LclInstrm/Cd` ausschliesslich
`CORE` zu; B2B-Lastschriften haben ein eigenes Schema, das die Bezugsquelle
nicht anbietet, und werden deshalb strukturell statt per XSD geprueft. Im
oesterreichischen Lastschrift-Profil ist B2B enthalten und wird dort per XSD
validiert.

Die PSA-Schemata fuer Oesterreich liegen **unveraendert** in `tests/xsd/psa/`
(Profil, PSA-Fassung des Basisschemas, Codelisten). `fetch-xsd.mjs` laedt sie
per `curl` und entpackt sie mit `unzip` -- Node-`fetch` scheitert an der
unvollstaendigen Zertifikatskette des PSA-Servers. Die Profile sind **XSD 1.1**
mit `xs:assert`, was `xmllint` nicht kann. Die Tests entfernen die Asserts
deshalb in einer temporaeren Arbeitskopie und pruefen deren Regeln (Summen,
Eindeutigkeit, "genau ein Kindelement" ...) separat in `assertPsaRules`. Eine
Gegenprobe stellt sicher, dass `xmllint` das `xs:redefine` tatsaechlich anwendet.

`xmllint` ist auf macOS vorinstalliert; unter Debian/Ubuntu liefert es
`apt-get install libxml2-utils`. Fehlt es, wird die Suite sichtbar uebersprungen
statt fehlzuschlagen.

## Kompatibilitaet

Die generierte XML-Datei ist kompatibel mit:
- Sparkassen-Banking
- VR-NetWorld
- Deutsche Bank Business Banking
- DATEV
- StarMoney
- Und allen weiteren Systemen, die ISO 20022 SEPA-XML unterstuetzen

## Lokale Entwicklung

Die Anwendung benoetigt keinen Build-Prozess. Einfach `index.html` im Browser oeffnen:

```bash
# Mit Python (einfacher HTTP-Server)
python3 -m http.server 8080

# Oder direkt im Browser oeffnen
open index.html
```

Direkt per `file://` geoeffnet, blockiert Chrome die Schriften (CORS); die Seite
zeigt dann die Ersatzschrift. Ueber den HTTP-Server tritt das nicht auf.

## Veroeffentlichen

```bash
npm test
npm run build
```

`npm run build` legt in `dist/` den Ordner `sepa-xml-generator-<Datum>-<Commit>/`
an, daneben dasselbe als ZIP. Sein Inhalt kommt ins Webroot, einschliesslich
`download/sepa-xml-generator-offline.zip`: Unter diesem festen Namen verlinkt
die Seite die Offline-Version. Weil das ZIP bei jedem Build aus denselben
Dateien wie die Seite entsteht, steht zum Download immer genau die Version
bereit, die online ist. Enthaelt das Arbeitsverzeichnis nicht committete
Aenderungen, endet der Ordnername auf `-dirty`.

Vor jedem Release das Datum an allen Stellen angleichen: `dateModified` im
JSON-LD, "Zuletzt aktualisiert" (Abschnitt Sicherheit und Fusszeile),
`sitemap.xml` und `?v=` an geaenderten Dateien. Fuer den Download-Link prueft
der Build, dass `?v=` zu `dateModified` passt, und bricht sonst ab – sonst
liefern Browser-Caches womoeglich noch das alte ZIP.

### Offline-Version
Das ZIP enthaelt `SEPA-XML-Generator.html`, `Anleitung.txt` und `Lizenzen.txt`.
Die HTML-Datei bettet Stylesheet, Schriften, Favicon und alle Skripte ein, auch
SheetJS. Mit mehreren Dateien wuerde der Generator unter Windows leer bleiben,
wenn jemand die HTML-Datei direkt aus der ZIP-Ansicht oeffnet, ohne zu
entpacken; ausserdem blockiert Chrome unter `file://` nachgeladene Schriften.
Der Build ergaenzt eine Leiste mit dem Stand und einem Link auf die neueste
Version und bricht ab, sobald eine Ersetzung in `index.html` nicht mehr greift
oder die Datei noch auf eine lokale Datei verweist.

## Lizenz

Open Source - Der vollstaendige Quellcode ist oeffentlich einsehbar.

## Kontakt

Entwickelt von [Webexperte.Berlin](https://webexperte.berlin)

- Website: [webexperte.berlin](https://webexperte.berlin)
- SEPA-Generator: [sepa-xml-generator.de](https://www.sepa-xml-generator.de)
- GitHub: [github.com/mriege/sepa-xml-generator](https://github.com/mriege/sepa-xml-generator)
