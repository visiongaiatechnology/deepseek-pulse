![DeepSeek-Pulse-Logo](assets/deepseek-pulse-logo.png)

# DeepSeek Pulse

[English](README.md) · **Deutsch** · [Русский](README.ru.md) · [中文](README.zh.md)

DeepSeek Pulse ist ein lokales Plugin-Bundle für
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). Es
zeigt fortlaufend den aktuellen DeepSeek-Tarifstatus, die Token-Nutzung der
geöffneten Sitzung als nachvollziehbare USD-Kostenschätzung – einschließlich
Cache-Hits und der dadurch vermiedenen Kosten – und, sofern ein DeepSeek-Konto
angemeldet ist, das verbleibende Kontoguthaben.

Version 0.5 führt ein persistentes lokales Nutzungs-Ledger und ein
**Pulse Dashboard** in der rechten DSH-Seitenleiste ein. Das Dashboard
aggregiert die aufgezeichnete Nutzung über Sitzungen, Zeiträume und
Arbeitsbereiche hinweg, verfolgt lokale Budgets, zeigt den Verlaufs-Scan an und
exportiert exakte CSV-Zeilen. Mit dem Tool `deepseek_pulse_report` lässt sich
außerdem ein darstellbarer, eigenständiger HTML-Bericht (oder CSV) erzeugen.

Die Aufschlüsselung der aktuellen Sitzung ist als eigener
**DeepSeek Pulse**-Abschnitt in das rechte Sitzungspanel des Hosts integriert
(neben „Umgebung“ und den laufenden Aktivitäten). Ein schwebendes Popup gibt es
nicht mehr; der kompakte Eintrag unter dem Composer bleibt als stets sichtbare
Zusammenfassung erhalten.

**Schnellstart:** Öffnen Sie **Plugins → Plugin hinzufügen** in
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), geben Sie
die Repository-Adresse
`https://github.com/visiongaiatechnology/deepseek-pulse` ein und aktivieren Sie
das Bundle. Details finden Sie unter
[Installation](#installation-in-deepseek-harness).

## Screenshots

![DeepSeek Pulse in DeepSeek Harness: Sitzungs-Sektion und Composer-Dock links, Pulse-Dashboard in der rechten Seitenleiste rechts (synthetische Beispieldaten)](assets/screenshots/overview-de.webp)

*Die Screenshots verwenden synthetische Beispieldaten. Links: die
DeepSeek-Pulse-Sektion mit dem Composer-Dock darüber. Rechts: das Pulse-Dashboard
in der rechten Seitenleiste.*

## Verwendung

Im Composer-Dock gibt es rechts neben den eingebauten Statistik-Pills eine neue
zweizeilige Anzeige:

```text
Off-peak · $0.4384
Balance $0.96
```

Die erste Zeile zeigt den Tarifstatus und die geschätzten Sitzungskosten; die
zweite Zeile zeigt das verbleibende Guthaben. Der Status wird einmal pro Sekunde
aktualisiert; Kosten und Guthaben folgen neuen Modellaufrufen.
Guthabenaktualisierungen während aktiver Nutzung werden gebündelt (höchstens
einmal alle 15 Sekunden), sodass nicht jedes Token-Ereignis eine Anfrage an die
Plattform auslöst. Das Öffnen des Sitzungspanel-Abschnitts und das Drücken von
**Aktualisieren** lesen das Guthaben sofort aus.

Der Abschnitt **DeepSeek Pulse** sitzt im Sitzungspanel direkt nach „Umgebung“
(`order: 50`) und wird vom Host wie jeder andere Abschnitt gerendert, mit
Titel, Einklapp-Schalter und Ziehgriff. Er enthält:

- den aktuellen Status als Text-Badge (Peak-Zeit / Off-Peak),
- die nächste Tarifänderung mit Countdown, lokaler Zeit und Pekinger Zeit,
- eine 24-Stunden-Tarifleiste mit Peak- und Off-Peak-Intervallen,
- geschätzte Sitzungskosten, Cache-Ersparnisse, Cache-Hit-Rate und Aufrufmix,
- DeepSeek-Guthaben mit Zeitstempel, Schaltfläche „Aktualisieren“, Gesamtbetrag
  sowie getrenntem Auflade- und Bonusguthaben,
- bepreiste Tokens, aufgeteilt in Cache-Miss, Cache-Hit und Ausgabe,
- einen Modellhinweis und bei gemischten Sitzungen die Kosten nach Flash/Pro,
- die aktuell geltende USD-Preisliste pro 1 Million Tokens,
- eine obere Credit-Zeile **„Entworfen von VisionGaiaTechnology“** über dem
  Tarif-Hero, verlinkt auf <https://visiongaiatechnology.de>.

Der Abschnitt scrollt innerhalb des Host-Panels; die Panel-Umschaltung in der
Kopfzeile der Sitzung blendet das gesamte Panel ein oder aus. Die Dock-Anzeige
ist nicht mehr anklickbar; sie ist eine einfache Statuszeile, und ihr Tooltip
verweist auf den Abschnitt im Sitzungspanel. Wenn der Feiertagskalender für das
betreffende Jahr nicht mitgeliefert ist, tragen Status- und Detailansichten ein
`*` und weisen genau dort, wo Status und Kosten angezeigt werden, auf die
vorläufige Einstufung hin. Nicht bepreiste Aufrufe werden sowohl in der
Dock-Anzeige als auch im Abschnitt gemeldet.

### Subagent-Nutzung

Die Dock-Anzeige und das Sitzungspanel zeigen die kombinierte Nutzung der
aktuellen Sitzung und jedes lokalen Nachfahren in ihrem DSH-Subagent-Baum. Der
Client liest die vorhandene `subagentCatalog`-Projektion, folgt den
untergeordneten Sitzungen rekursiv und addiert die eigene
`deepseekPulse`-Zusammenfassungsansicht jedes Nachfahren genau einmal. Wenn
Nachfahren Nutzung aufweisen, ergänzt die Kostenkarte eine lokalisierte Zeile wie
„Subagenten enthalten: 3 Aufrufe · $0.0123“.

Wenn die Listen-Zusammenfassung eines Nachfahren die Ansicht `deepseekPulse` noch
nicht enthält (beispielsweise bei einer Sitzung, die vor dieser Plugin-Version
zwischengespeichert wurde), fragt der Client den offiziellen
DSH-Sitzungscontroller einmalig nach den vollständigen Projektionen dieser
Sitzung über `ctx.sessions.refreshProjections(id)`. Dafür wird vom Plugin kein
Transkript abgerufen; dieselbe lokale Projektionsfaltung liefert die fehlende
Ansicht.

Subagent-Aufrufe werden mit Tarif und Zeitstempel des jeweiligen untergeordneten
Aufrufs bepreist und anschließend in Kosten, Buckets, Cache-Effizienz,
Aufrufzahlen und Modellaufteilung summiert. Bei untergeordneten Sitzungen, die von
einem Fork vorbefüllt wurden, werden nur Ereignisse nach dem Fork-Schnitt gezählt:
Das von der übergeordneten Sitzung geerbte Präfix ist ausgeschlossen, damit deren
Nutzung nicht doppelt zählt. Externe Subagenten ohne lokale DSH-Sitzung sowie
Nachfahren, deren Sitzungszusammenfassung der Client nicht erhalten hat, können
nicht einbezogen werden.

### Glass-Pulse-Design

Die visuelle Sprache ist ein zustandsgetöntes Glas-Instrument. Ein weiches
Umgebungsfeld folgt dem aktuellen Tarifstatus (grün für Off-Peak,
bernsteinfarben für Peak). Der Tarif-Hero, die Kostenanzeige, der Guthabenbeleg,
der Ledger der bepreisten Tokens, die Karte der aktuellen Preisliste, die
Preishinweise und die Composer-Anzeige verwenden durchscheinende
Host-Token-Flächen mit feinen Rändern. Der Backdrop-Blur ist auf die zentralen
Anzeigewerte begrenzt; die Karten für Ledger und Kleingedrucktes bewahren ihren
Kontrast durch Flächen mit höherer Deckkraft. Ein `forced-colors`-Fallback, ein
Fallback ohne `backdrop-filter` und eine Behandlung von `prefers-reduced-motion`
sind enthalten. Die Flächen sind für das schmale Sitzungspanel mit kompakter
Typografie, kompakten Abständen und Radien kalibriert.

## Nutzungs-Dashboard

DeepSeek Pulse registriert einen **Pulse Dashboard**-Tab in der rechten
DSH-Seitenleiste (`@local/deepseek-pulse/dashboard`) sowie eine Schaltfläche
**Nutzungs-Dashboard öffnen** oben im Sitzungspanel-Abschnitt. Der Tab öffnet
neben dem Chat, ohne die Sitzung zu verlassen. Ein lokales, persistentes Ledger
liefert die Daten, sodass das Dashboard auch Nutzung jenseits der geöffneten
Sitzung abdeckt.

### Ansichten und Steuerelemente

- **Zeitraum:** Heute, 7 Tage, 30 Tage oder Gesamtzeitraum. „Heute“, „7 Tage“ und
  „30 Tage“ sind lokale Kalenderfenster, die jetzt enden; die Zeitzone wird aus
  dem Browser gelesen und vom Host validiert. Der Gesamtzeitraum beginnt beim
  frühesten aufgezeichneten Eintrag.
- **Bereich:** „Alle Sitzungen“ oder „Diese Sitzung“. „Diese Sitzung“ umfasst die
  aktuelle Sitzung und ihren lokalen Subagent-Baum; „Alle Sitzungen“ deckt jede
  auf diesem Host aufgezeichnete Sitzung ab. Budgets bleiben stets kontoweit.
- **Ausgabendiagramm:** gestapelte Peak-/Off-Peak-Balken mit Legende, exakten
  Werten im Hover-Titel und einer barrierefreien Datentabelle. Das Diagramm
  verwendet Tages-Buckets; der Gesamtzeitraum wechselt oberhalb von 92 Tagen auf
  Wochen-Buckets und oberhalb von 730 Tagen auf Monats-Buckets. Tage und Wochen
  beginnen um lokale Mitternacht, auch über Sommerzeitwechsel hinweg.
- **Aufschlüsselungen:** Ranglisten nach Modell, Route (Provider/Modell),
  Arbeitsbereich und Sitzung. Jede Gruppe zeigt Aufrufe, Tokens und geschätzte
  Listenpreiskosten; die Subagent-Nutzung wird in ihrer Stammsitzung
  zusammengefasst.
- **Abdeckungskarte:** Aufgezeichnete Sitzungen und Ledger-Einträge, ausgewählte
  Zeitzone, Stand des Verlaufs-Scans mit Fortschrittsbalken und CSV-Export.
  Übersprungene beschädigte Datensätze und nicht lesbare Sitzungen werden
  ausdrücklich gemeldet, statt verborgen zu werden.
- **Aktualisierung:** Das Dashboard lädt alle 15 Sekunden neu, solange sein Tab
  sichtbar und das Dokument im Vordergrund ist, außerdem bei manuellem
  **Ledger aktualisieren** und bei Budgetänderungen. Schlägt eine stille
  Aktualisierung fehl, bleibt der letzte Datenstand mit einem Fehlerbanner
  sichtbar.

<a id="persistent-usage-ledger"></a>

### Persistentes Nutzungs-Ledger

Das Ledger gehört dem Host; der Client fordert lediglich Aggregate an und zeigt
sie an. Die Daten liegen unter dem Harness-Home (`$DSH_HOME/deepseek-pulse`,
standardmäßig `~/.dsh/deepseek-pulse`):

```text
sessions/<sha256(session-id)>.json   per-session metadata and folded usage entries
budgets.json                         local budget definitions
reports/                             reports and CSV files written by the report tool
```

Ein Sitzungsdatensatz enthält die DSH-Sitzungs-ID, den Titel, den Arbeitsbereich
(`cwd`), die Herkunft, die ID der übergeordneten Sitzung, den Erstellungszeitpunkt
und die gefaltete Projektion sowie einen Eintrag pro Nutzungsversuch mit
Zeitstempel, Provider, Modell, Token-Buckets, Turn, Step, Sequenz, Versuchsindex
und dem Provider der letzten Route. Es speichert rohe Token-Zahlen und
Zeitstempel; Preise werden zur Abfragezeit neu berechnet, sodass eine
Tarifaktualisierung auch historische Aufrufe neu bepreist. Die Faltung bildet
DSHs Ersetzungsregeln für `tokenUsage` nach: Eine spätere Stichprobe im selben
Slot `(turn, step)` ersetzt die frühere; `llm/retry-started` und ein
abgeschlossener `assistant/attempt` schließen den Slot, sodass der nächste
Versuch des Schritts separat zählt. Von einem Fork geerbte Ereignisse werden
nicht erneut gezählt.

Live-Ereignisse werden über `session/created` und `session/event` mitverfolgt.
Beim Start erfasst der Host zudem bestehende Verläufe per Verlaufs-Scan und
liest dafür die gespeicherten DSH-Sitzungsprotokolle über die offiziellen Dienste
`sessionQuery.listSessions` / `readSession` mit drei parallelen Workern.
Dateigröße und Änderungszeit der Sitzungsprotokolle dienen als Signaturen; dadurch
überspringt ein Neustart unveränderte Sitzungen und setzt bei Bedarf an der
richtigen Stelle fort. Der Scan läuft im Hintergrund; solange er aktiv ist,
weisen Dashboard und HTML-Berichte darauf hin, dass Summen unvollständig sein
können. Sitzungen, die `sessionQuery` nicht auflisten oder lesen kann, sowie
Fehler bei einzelnen Sitzungen bleiben in der Abdeckungskarte sichtbar. Es gibt
kein Aufbewahrungslimit: Die Ledger-Dateien wachsen mit der Zahl der
aufgezeichneten Sitzungen und Einträge.

### Budgets

Budgets sind kontoweite Limits in USD für bepreiste Nutzung, unabhängig vom
ausgewählten Dashboard-Zeitraum und Sitzungsbereich. Jedes Budget hat einen
Namen, ein Limit zwischen $0.01 und $1,000,000 (Eingabe mit Punkt oder Komma als
Dezimaltrennzeichen) und einen lokalen Kalenderzeitraum: täglich, wöchentlich,
monatlich oder Gesamtzeitraum. Ein Budget wechselt bei 80 % in einen Warnzustand
und wird erst dann als überschritten markiert, wenn die Ausgaben das Limit strikt
übersteigen; die Karte zeigt Ausgegeben vs. Limit, den verbleibenden oder den
Überschreitungsbetrag und einen Fortschrittsbalken. Budgets können im Dashboard
hinzugefügt, bearbeitet und gelöscht werden; sie werden atomar in `budgets.json`
gespeichert. Sie sind lokal auf diesen Host beschränkt und werden nicht
synchronisiert. Nicht bepreiste Aufrufe werden separat gezählt und fließen nicht
in die Budgetausgaben ein. Es werden höchstens 12 Budgets unterstützt.

### CSV-Export

**CSV exportieren** (in der Abdeckungskarte) exportiert eine Zeile pro
Ledger-Eintrag für den ausgewählten Zeitraum und Bereich über den Browser-Download.
Die Datei ist UTF-8 mit BOM und CRLF-Zeilenenden, RFC-4180-Quoting und leeren
Zellen für fehlende Metadaten. Textzellen, die mit `=`, `+`, `-` oder `@` beginnen
(einschließlich führendem Leerraum), erhalten ein vorangestelltes `'`, damit eine
Tabellenkalkulation sie nicht als Formel auswertet. Kosten erscheinen sowohl als
exakte ganzzahlige Nano-USD als auch als USD mit neun Dezimalstellen; die Spalten
für Baseline und Cache-Ersparnisse folgen denselben Regeln. Die 28 Spalten sind:

```text
timestamp_utc, local_datetime, local_date, time_zone, session_id, session_title,
root_session_id, workspace, origin, provider, model, model_key, priced,
unpriced_reason, band, provisional, tokens_uncached_input, tokens_cache_read,
tokens_cache_write, tokens_output, cost_usd, cost_nano_usd, baseline_usd,
cache_savings_usd, turn, step, seq, entry_id
```

Der Dateiname ist stabil und für Dateisysteme sicher:
`deepseek-pulse-<all|session[-<first 8 id chars>]>-<start>_<end>.csv`, zum
Beispiel `deepseek-pulse-session-d047a93e-2026-12-31_2026-12-31.csv`.

### Darstellbare Berichte

Wenn die DSH-Tool-Registry verfügbar ist, registriert das Bundle das portable
Tool `deepseek_pulse_report`:

| Argument | Werte | Standard |
|---|---|---|
| `scope` | `all` (alle aufgezeichneten Sitzungen) oder `session` (aktueller Sitzungsbaum) | `all` |
| `range` | `today`, `7d`, `30d`, `all` | `30d` |
| `format` | `html` oder `csv` | `html` |
| `lang` | `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt` | `en` |

Das Tool nutzt denselben Ledger-, Analyse- und CSV-Code wie das Dashboard und
schreibt das Ergebnis unter `$DSH_HOME/deepseek-pulse/reports/` mit einem
zeitgestempelten Namen und zufälligem Suffix; es gibt den absoluten Pfad und eine
kurze Zusammenfassung zurück. HTML-Berichte sind eigenständig: Inline-CSS und
-SVG, keine Skripte, keine externen Assets, eine restriktive
Content-Security-Policy und HTML-escapter Text. Sie zeigen Ausgaben über die
Zeit, Aufschlüsselungen nach Modell/Route/Sitzung/Arbeitsbereich,
Budgetfortschritt, Abdeckung und einen lokalisierten Erstellungszeitpunkt. Das
Tool kann aus einem Agent-Turn aufgerufen und der Pfad an DSHs `present`-Tool
übergeben werden, um den Bericht anzuzeigen. CSV aus dem Tool verwendet dasselbe
Zeilenformat wie der Dashboard-Export. Der Sitzungsbereich erfordert eine
Agent-Sitzung und schlägt andernfalls sauber fehl. Während eines laufenden
Verlaufs-Scans enthält das Ergebnis außerdem `backfillRunning`, und der
gerenderte Text sowie der Bericht warnen, dass Summen noch unvollständig sein
können.

![DeepSeek-Pulse-HTML-Berichtsvorschau mit synthetischen Beispieldaten](assets/screenshots/report-de.webp)

*Berichtsvorschau (synthetische Beispieldaten): Ausgaben, Modell- und
Cache-Aufschlüsselung sowie Budgetfortschritt aus dem eigenständigen HTML-Bericht.*

## Sprachen

Die Oberfläche ist für alle acht im DSH-Client verfügbaren Sprachen lokalisiert:
**中文, English, 日本語, Español, Français, Deutsch, Русский, Português**. Die
Texte werden über den DSH-Locale-Dienst (`ctx.locale`) registriert und folgen
einem Sprachwechsel automatisch, ohne das Plugin neu zu laden. Zahlen, Währungen
sowie Datums- und Zeitangaben werden zusätzlich an die aktive Dokumentsprache
angepasst, die der DSH-Locale-Dienst festlegt, und dabei mit `Intl` formatiert.
Für eine externe, nicht mitgelieferte Sprache greift der normale DSH-Fallback auf
Englisch.

Die Plugin-Manager-Metadaten (Titel und Beschreibung) sind ebenfalls in allen
acht Sprachen unter `locale/` verfügbar. `scripts/check-manifest.mjs` prüft die
vollständige Parität von Schlüsseln und Ersetzungstokens über alle acht
Wörterbücher. Die Tests prüfen, dass jeder Dashboard- und Berichtsschlüssel
(einschließlich dynamisch zusammengesetzter Schlüssel) in allen acht Sprachen
mit passenden Platzhaltern vorhanden ist, dass der HTML-Bericht in jeder Sprache
ohne rohe Schlüssel gerendert wird und dass alle acht
Plugin-Manager-Beschreibungen dem ausgelieferten Funktionsumfang entsprechen.
Formatierungs- und Sprachauswahlprüfungen decken auch die Dashboard-Helfer ab.

## Kostenmodell

DSH liefert die Nutzungs-Buckets bereits disjunkt: `inputTokens` (Cache-Miss),
`cacheReadTokens` (Cache-Hit), `cacheWriteTokens` und `outputTokens`. Daher zählt
das Plugin Cache-Hit-Tokens nicht erneut als Eingabe. Für DeepSeek berechnet es:

```text
cost = (input_uncached + cache_write) × cache_miss_price
     + cache_read × cache_hit_price
     + output × output_price
```

`cache_write` wird konservativ wie ein Cache-Miss behandelt, weil die DeepSeek
API keinen separaten Cache-Write-Preis veröffentlicht. Die Cache-Ersparnisse sind
die Differenz zwischen den tatsächlichen Kosten und dem Betrag, den die Nutzung
gekostet hätte, wenn alle Eingabe-Tokens als Cache-Misses abgerechnet worden
wären. Die Kosten jedes Buckets werden separat geführt, sodass die drei
Tabellenzeilen wieder exakt die Gesamtkosten ergeben.

Jeder Aufruf wird mit dem Tarif bepreist, der zum **im Sitzungsprotokoll
aufgezeichneten Abschlusszeitpunkt** galt – nicht mit dem Tarif beim Öffnen der
Ansicht und auch nicht einfach mit der neuesten Preisliste. Die Projektion folgt
den Ersetzungsregeln der DSH-`tokenUsage`-Faltung: Eine spätere Stichprobe an
derselben Position `(turn, step)` ersetzt die frühere; `llm/retry-started` oder
ein abgeschlossener `assistant/attempt` schließt den Slot, sodass der nächste
Versuch separat zählt. Beträge werden
als ganzzahlige Nano-USD pro Token geführt, auf Additionsüberlauf geprüft und nur
für die Anzeige gerundet. Sehr kleine positive Beträge unter einem Mikro-USD
werden als `<…` und nicht fälschlich als null angezeigt.

Nur die offiziellen Routen `deepseek-official` und `deepseek-account` sowie die
folgenden dokumentierten Modellnamen werden bepreist:

- Flash: `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp`
- Pro: `deepseek-v4-pro`

Andere Provider, unbekannte Modelle, Aufrufe vor dem Tarifzeitraum und nicht
zuordenbare Stichproben werden als „nicht bepreist“ gemeldet und nie mit einem
erfundenen Preis in die Summe einbezogen.

### Preis-Snapshot und Historie (USD pro 1 Million Tokens)

Verifiziert am **2026-12-31**. Die folgenden Sätze gelten seit
**2026-09-10 04:00 UTC**:

| Modell | Zeitraum | Cache-Hit | Cache-Miss | Ausgabe |
|---|---|---:|---:|---:|
| Flash | Off-Peak | 0.003 | 0.150 | 0.600 |
| Flash | Peak | 0.006 | 0.300 | 1.200 |
| Pro | Off-Peak | 0.022 | 0.660 | 1.980 |
| Pro | Peak | 0.044 | 1.320 | 3.960 |

Für Aufrufe zwischen **2026-08-16 16:00 UTC** und **2026-09-10 04:00 UTC** galt
die ursprüngliche V4-Preisliste; die Pro-Sätze waren bereits identisch:

| Modell | Zeitraum | Cache-Hit | Cache-Miss | Ausgabe |
|---|---|---:|---:|---:|
| Flash | Off-Peak | 0.007 | 0.220 | 0.660 |
| Flash | Peak | 0.014 | 0.440 | 1.320 |

Quellen:
[DeepSeek API – Modelle & Preise](https://api-docs.deepseek.com/quick_start/pricing/),
[V4-Pro GA / erste Peak-Preise](https://api-docs.deepseek.com/news/news260813/),
[V4.1-Flash / Preissenkung ab 2026-09-10](https://api-docs.deepseek.com/news/news260910/),
[Änderungsprotokoll (einschließlich Fortbestand der Pro-Abrechnung)](https://api-docs.deepseek.com/updates/).

Die Peak-Zeit gilt Montag bis Freitag, **09:00–12:00 und 14:00–18:00 Pekinger
Zeit** (UTC+8), mit Ausnahme der gesetzlichen chinesischen Feiertage. Alle
übrigen Zeiten sind Off-Peak; Off-Peak kostet die Hälfte des Peak-Preises. Die
offiziellen Feiertagszeiträume für 2026 und 2027 sind hier zusammengestellt:

- **2026:** 1.–3. Januar, 15.–23. Februar, 4.–6. April, 1.–5. Mai, 19.–21. Juni,
  25.–27. September und 1.–7. Oktober.
- **2027:** 1.–3. Januar, 5.–13. Februar, 3.–5. April, 1.–5. Mai, 9. Juni, 15. September
  und 1.–7. Oktober.

Quellen:
[Staatsrat der VR China – Mitteilung zu den Feiertagen 2026](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm)
und [Mitteilung zu den Feiertagen 2027](https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm).

Als Arbeitstage ausgewiesene Wochenendtage werden keine Peak-Tage, weil sich die
DeepSeek-Regel ausdrücklich auf Montag–Freitag und nicht auf gesetzliche
Arbeitstage bezieht.

### Guthaben

Das Guthaben stammt vom offiziellen DSH-Kontodienst
(`ctx.remote.account.getBalance`) und wird nur für ein angemeldetes
DeepSeek-Konto zurückgegeben. Die Antwort kann Auflade- und Bonusguthaben in USD
oder CNY enthalten. Das Plugin addiert die Beträge je Währung exakt und zeigt die
Summe sowie die positiven Einzelposten; das Bonusguthaben wird nur bei positivem
Wert separat angezeigt. Die Anzeige folgt derselben Regel mit zwei Dezimalstellen
wie die DSH-Kontoeinstellungen (abschneiden statt runden, Beträge unter einem
Cent als `<…`). Das Guthaben ist ein Kontostand und wird nicht von der
Kostenschätzung abgezogen. Die Dock-Anzeige und der Sitzungspanel-Abschnitt teilen
sich einen gemeinsamen, nicht persistierten Store, sodass dieselbe Antwort beide
Oberflächen speist.

## Einschränkungen

- **Listenpreis-Schätzung, keine Rechnung.** Freikontingente, Rabatte, Steuern,
  Rechnungsrundung und abweichende Preise eines Drittanbieter-Endpunkts sind
  nicht enthalten. Die Anzeige rechnet in USD, nicht in EUR.
- Es sind nur Modell-Token-Kosten enthalten. Separat abgerechnete Tool- oder
  Produkt-APIs (beispielsweise Search-/Fetch-API-Aufrufe der DSH-Webtools, OCR,
  TTS, ASR) sind nicht Teil der Summe.
- Der tatsächliche Abrechnungszeitpunkt eines Aufrufs kann vom protokollierten
  Abschlusszeitpunkt abweichen. Ein Aufruf, der eine Tarifgrenze überschreitet,
  ist daher eine Schätzung.
- Die Preisliste ist bewusst statisch und wird nicht aus dem Netzwerk geladen.
  Bei Preisänderungen muss `src/shared/tariff.js` aktualisiert werden.
- Der Feiertagskalender ist für 2026 und 2027 verifiziert. Für spätere Jahre
  bleibt die Wochentagsregel aktiv, wird aber als vorläufig markiert, bis
  `src/shared/holiday-calendar.js` aktualisiert wird.
- Nur bereits im Sitzungsprotokoll festgeschriebene Nutzungsstichproben werden
  gezählt; eine noch laufende Anfrage erscheint erst nach ihrem Abschluss.
- Subagent-Summen erfordern DSH-Sitzungszusammenfassungen für lokale
  untergeordnete Sitzungen. Externe Subagenten (beispielsweise untergeordnete
  ACP-, Codex- oder Claude-Code-Agenten) besitzen keine lokale DSH-Sitzung und
  sind nicht enthalten. Ein Zweig, dessen Zusammenfassung nicht an den Client
  geliefert wurde, wird ausgelassen, bis DSH sie bereitstellt.
- Das Guthaben ist nur mit einem angemeldeten DeepSeek-Konto verfügbar. Eine
  reine API-Key-Einrichtung sieht hier kein Kontoguthaben. Bei starker Nutzung
  werden Guthabenaktualisierungen auf ein Intervall von 15 Sekunden gebündelt und
  können daher kurz hinter dem tatsächlichen Wert zurückliegen; **Aktualisieren**
  erzwingt eine neue Anfrage.
- Die vollständige Aufschlüsselung erscheint nur in der Chat-Ansicht, wenn das
  Sitzungspanel sichtbar ist. Andere Ansichten behalten die Dock-Anzeige.
- Der Verlaufs-Scan hängt von `sessionQuery` ab und liest DSH-Sitzungsprotokolle
  von der Festplatte. Sitzungen, die DSH nie aufgezeichnet hat, oder deren
  Protokolle der Dienst nicht auflisten oder lesen kann, sind nicht enthalten; die
  Abdeckungskarte meldet fehlgeschlagene Sitzungen. Eine große Historie kann
  einige Zeit zum Scannen benötigen, und die Summen sind bis zum Abschluss des
  Scans unvollständig. Unveränderte Protokolle werden bei späteren Starts über
  Dateisignaturen übersprungen, es gibt jedoch keinen wiederaufnehmbaren
  Checkpoint über diese Signaturen hinaus.
- **Lokale Historie, keine Plattformauskunft.** Das Ledger enthält nur Nutzung,
  die in lokalen DSH-Sitzungsprotokollen aufgezeichnet und über den Verlaufs-Scan
  lesbar ist. Es wird nicht von DeepSeek heruntergeladen; seine Summen und sein
  Budgetfortschritt können daher vom Guthaben oder der Rechnung der
  DeepSeek-Plattform abweichen. Es gibt kein automatisches Aufbewahrungslimit und
  keine automatische Bereinigung; die Ledger-Dateien wachsen mit der
  aufgezeichneten Historie.
- Budgets sind lokal auf diesen Host/dieses Profil beschränkt, werden nicht
  synchronisiert und senden weder Benachrichtigungen noch blockieren sie
  Anfragen. Sie messen ausschließlich bepreiste Listenpreiskosten; nicht bepreiste
  Aufrufe werden separat gezählt und verringern das verbleibende Budget nicht.
  Ein Budgetzeitraum folgt dem lokalen Kalender des anfragenden Browsers, und
  Budgets für den Gesamtzeitraum umfassen das gesamte aufgezeichnete Ledger.
- CSV-Exporte, HTML-Berichte und das Ledger enthalten Sitzungstitel und
  Arbeitsbereichspfade. Erzeugte Berichte werden nicht automatisch gelöscht.
  `reports/` und heruntergeladene CSV-Dateien gelten als lokale Nutzungsdaten und
  sollten entfernt werden, wenn sie nicht mehr benötigt werden.
- Das Berichtstool wird nur registriert, wenn die DSH-Tool-Registry verfügbar
  ist. HTML-Berichte sind statische, eigenständige Dateien; sie aktualisieren
  sich nach Abschluss des Verlaufs-Scans nicht selbst.
- Dashboard und Sitzungspanel wurden im dunklen Desktop-Layout visuell
  verifiziert; das helle Design wurde auf den Kontrast der Host-Farbtokens hin
  geprüft. Die Layouts für das helle Design sowie für schmale und Touch-Viewports
  wurden noch nicht vollständig visuell verifiziert.

## Datenschutz und Sicherheit

Das Plugin verwendet keine direkten Browser-Netzwerkprimitive (`fetch`,
`XMLHttpRequest`, `WebSocket`), kein `eval`, keine HTML-Sinks und keinen
Browser-Speicher. Das Browser-Modul lädt nur `react` und `react/jsx-runtime` aus
der DSH-Modultabelle (kein `react-dom`-Portal mehr). Alle sichtbaren Texte laufen
durch die DSH-Lokalisierung; die Oberfläche verwendet ausschließlich die
Alias-Farbtokens des Hosts.

Für das Guthaben ruft das Plugin das offizielle DSH-Remote `account/getBalance`
über `ctx.remote.account.getBalance(...)` auf. Die Anfrage läuft über den
lokalen DSH-Host, der die Kontoberechtigung anhängt und Zugriffsrechte durchsetzt.
Das Plugin selbst liest keine Anmeldedaten und sieht in der Antwort nur
normalisierte Wallet-Daten. Die von DSH erwarteten Client-Metadaten (`version`,
`locale`, `timezoneOffsetSeconds`) werden über den vorhandenen
`accountUi`-Dienst erzeugt. Die Anfrage läuft beim Laden der Ansicht, beim Öffnen
des Sitzungspanel-Abschnitts, bei manueller Aktualisierung und gebündelt nach
neuen Nutzungsereignissen; sie enthält keine Prompt-Inhalte.

Die eigene Sitzungsprojektion `deepseekPulse` des Plugins enthält nur
Modellnamen, die Provider-Kennung der letzten Route, Token-Zahlen, Aufrufzähler
und berechnete Nano-USD-Beträge. Es werden keine Prompt-Inhalte gespeichert.

Das persistente Ledger speichert nur die Aufrufmetadaten, die unter
[Persistent usage ledger](#persistent-usage-ledger) beschrieben sind:
Sitzungs-ID, Titel, Arbeitsbereich (`cwd`), Herkunft, ID der übergeordneten
Sitzung, Zeitstempel, Provider, Modell, Token-Zahlen und Positionsnummern. Es
speichert keine Prompt-Texte, Antworten, Anhänge, Tool-Eingaben oder -Ausgaben
und keine Anmeldedaten. Der Verlaufs-Scan liest DSH-Sitzungsprotokolle über den
`sessionQuery`-Dienst des Hosts und faltet nur Nutzungs-/Tarifereignisse und
Sitzungsmetadaten; das Transkript wird nicht ins Ledger kopiert. Dashboard und
Berichtstool laufen auf dem Host und kommunizieren über den
namensraumgebundenen `deepseekPulse`-Remote-Dienst (`deepseekPulseUsage`);
Anfragen werden validiert und unbekannte Felder abgelehnt. Budgets werden lokal
mit Name, Limit, Zeitraum und Zeitstempeln gespeichert.

CSV-Exporte, HTML-Berichte und das Ledger enthalten Sitzungstitel und
Arbeitsbereichspfade und werden auf die lokale Festplatte geschrieben
(Download-Ordner des Browsers oder `$DSH_HOME/deepseek-pulse/reports/`). Das
Plugin implementiert weder Telemetrie noch Uploads. Erzeugte Berichte werden
nicht automatisch gelöscht. Das Datenverzeichnis kann entfernt werden, während
DSH beendet ist, um lokale Historie, Budgets und erzeugte Berichte zurückzusetzen;
der Verlaufs-Scan baut die Nutzung anschließend aus den noch vorhandenen
DSH-Sitzungsprotokollen neu auf.

HTML-Berichte escapen allen dynamischen Text und beschränken Inhalte mit
`default-src 'none'; style-src 'unsafe-inline'; img-src data:`. CSV-Exporte
schützen vor Formel-Injektion in Tabellenkalkulationen, und Dateischreibvorgänge
verwenden einen atomaren Schreib-und-Umbenennungs-Pfad. Ledger- und
Budget-Lesevorgänge validieren ihre Eingaben und melden beschädigte Datensätze,
statt ihnen stillschweigend zu vertrauen.

## Repository-Struktur

```text
index.js                       Host entry: projection, ledger, Remote service, report tool
cordis.patch.yml               Bundle entry
client.js                      built browser module (do not edit by hand)
locale/                        plugin-manager metadata (8 languages)
assets/deepseek-pulse-logo.png official logo lockup for the READMEs
assets/deepseek-pulse-mark.png official emblem (plugin icon and UI mark)
assets/screenshots/*.webp      README screenshots (synthetic sample data)
README*.md                     documentation (English, German, Russian, Chinese)
src/shared/tariff.js           time-indexed USD prices, model/provider allowlist
src/shared/holiday-calendar.js 2026–2027 PRC public holidays
src/shared/peak-time.js        peak detection, next transition, 24h rail
src/shared/money.js            exact nano-USD parsing and conversion
src/shared/pulse-contract.js   request validation, enums, budget and Remote constants
src/shared/pulse-remote.js     client Remote contribution for the dashboard
src/host/usage.js              event extraction and price calculation
src/host/totals.js             immutable aggregation and overflow check
src/host/schemas.js            parse schemas for projection and checkpoints
src/host/projection.js         session projection `deepseekPulse`
src/host/time.js               DST-safe local day/week/month boundaries
src/host/ledger.js             persistent session ledger, backfill, budgets
src/host/budgets.js            budget validation, periods and status
src/host/analytics.js          dashboard aggregation, scope and coverage
src/host/csv.js                RFC 4180 CSV with formula protection
src/host/report.js             self-contained localized HTML report
src/host/report-tool.js        `deepseek_pulse_report` portable tool
src/host/remote.js             Host Remote service for dashboard, CSV and budgets
src/host/fs-atomic.js          atomic UTF-8 file writes
src/client/index.jsx           client entry, balance Remote, slots and sidebar tab
src/client/dictionary.js       eight locale dictionaries, DSH namespace
src/client/locales/*.js        181 UI texts per language (zh, en, ja, es, fr, de, ru, pt)
src/client/PulseDock.jsx       two-line dock readout
src/client/PulseSection.jsx    session panel embedded in the page
src/client/BalanceSection.jsx  balance block with refresh/error states
src/client/balance.js          validation and exact balance formatting
src/client/balanceStore.js     shared, coalesced balance store
src/client/useDeepSeekBalance.js  React binding to the balance store
src/client/subagentUsage.js     recursive sum of local subagent sessions
src/client/useSessionUsage.js   shared session hook for dock and panel
src/client/PulseDashboard.jsx  right-sidebar dashboard shell, controls, CSV export
src/client/Dashboard*.jsx      chart, breakdowns, budgets, sessions, coverage, icons
src/client/dashboardData.js    chart/formatting/validation helpers
src/client/dashboard.css       dashboard styling (host tokens, reduced motion, forced colors)
src/client/pulseRemote.js      lazy binding to the dashboard Remote contribution
src/client/download.js         safe filename and browser CSV download
src/client/format.js           localized number, time, and currency formats
src/client/styles*.css         modular styling (host tokens)
scripts/build-client.mjs       esbuild bundle for the client loader
scripts/check-manifest.mjs     manifest, locale, and icon checks
test/                          Node tests: tariff, ledger, analytics, CSV, reports, UI helpers, localization
dist/                          local build output directory (not versioned)
```

Das mitgelieferte `client.js` ist ein generiertes Artefakt; bearbeiten Sie die
Quellen unter `src/` und bauen Sie es neu.

## Entwicklung und Aktualisierung

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
```

`--ignore-scripts` ist ausreichend, weil die plattformspezifische
esbuild-Binärdatei als optionale Abhängigkeit mitgeliefert wird und kein
Installationsskript erforderlich ist. `pnpm run check` prüft JavaScript-Syntax,
Manifest und Lokalisierung und führt alle 121 Tests aus. Die Lokalisierungstests
prüfen jeden Dashboard- und Berichtsschlüssel in allen acht Sprachen,
einschließlich der Plugin-Metadaten. Nach Änderungen unter `src/client/` muss
`client.js` neu gebaut und committet werden.

<a id="installation-in-deepseek-harness"></a>

## Installation in DeepSeek Harness

Voraussetzung ist [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
`^0.4.0-rc.1` (getestet mit `0.4.0-rc.1`) in einem Web- oder Desktop-Profil mit
den Standard-UI-Paketen. Das Manifest injiziert `@deepseek-ai/dsh-api-remotes`
und `@deepseek-ai/dsh-client-ui-sidebar-right` für das Dashboard-Remote und den
Seitenleisten-Tab. Das Plugin wird als npm-fähiges Bundle über die normale
Plugin-Verwaltung installiert; das vorgebaute `client.js` liegt bereits im
Repository, sodass auf dem Zielsystem kein Build-Schritt erforderlich ist.

### Direkt von GitHub über Plugins

1. Öffnen Sie **Plugins → Plugin hinzufügen** in DeepSeek Harness.
2. Geben Sie die Repository-Adresse
   `https://github.com/visiongaiatechnology/deepseek-pulse`
   (oder `github:visiongaiatechnology/deepseek-pulse`) ein.
3. Installieren Sie das Plugin und aktivieren Sie das Bundle. Wenn der Host einen
   Neustart anfordert, starten Sie DeepSeek Harness einmal neu.

Wichtig für die GitHub-Variante:

- Das Repository muss **öffentlich** sein; andernfalls kann pnpm es nicht ohne
  Anmeldedaten klonen.
- Das Paket muss im **Repository-Stamm** liegen (`package.json`,
  `cordis.patch.yml`, `index.js`, `client.js`).
- `client.js` muss nach jeder Quelländerung neu gebaut und committet werden.
- Für reproduzierbare Versionen wird ein GitHub-Release mit Tarball empfohlen:
  Der Workflow `.github/workflows/release.yml` läuft für einen Tag `vX.Y.Z` (oder
  kann für einen vorhandenen Tag manuell ausgelöst werden) und hängt das
  Tarball-Archiv samt SHA-256-Prüfsumme an das Release an.

Alternativ kann ein Tarball-Archiv aus einem GitHub-Release heruntergeladen
werden. Der Agent-/Plugin-Manager-Weg akzeptiert `action: install_bundle` mit
`target` als absolutem Tarball-Pfad oder Repository-URL. Der Dialog
**Plugin hinzufügen** akzeptiert einen Paketnamen, eine
GitHub-Repository-Adresse oder einen lokalen Verzeichnispfad.

### Selbst bauen und verpacken

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
pnpm pack --out dist/deepseek-pulse-0.5.0.tgz
```

Das Tarball-Archiv enthält `index.js`, das vorgebaute `client.js`, `src/`, alle
acht Metadaten-Locales, das Icon, den Patch, die README (Englisch, mit deutschen,
russischen und chinesischen Übersetzungen), die Lizenz und `package.json`, aber
keine Tests, Entwicklungsnotizen, QA-Bilder oder Entwicklungstools. Zur Laufzeit
werden keine npm-Abhängigkeiten benötigt.

### Hinweise zur Veröffentlichung

- Das Manifest heißt derzeit `@local/deepseek-pulse` (Version 0.5.0) und ist
  nicht für eine öffentliche npm-Veröffentlichung unter diesem Namensraum
  vorgesehen. Für eine Veröffentlichung in einer Registry oder einem Marketplace
  benennen Sie das Paket in Ihren eigenen öffentlichen Namensraum um und
  entfernen `private`.
- Die Lizenz ist die **Apache License 2.0**; der vollständige Text steht in
  [`LICENSE`](LICENSE). Quellcode und Dokumentation sind eigene Werke dieses
  Projekts. Logo und Emblem in `assets/` sind die offiziellen DeepSeek-Pulse-
  Projektarbeiten, vom Projektinhaber (VisionGaiaTechnology) bereitgestellt und
  unter derselben Lizenz mit dem Projekt veröffentlicht; Herkunft und Inhalte
  Dritter sind in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) dokumentiert.
- Dieses unabhängige Community-Plugin steht in keiner Verbindung zu DeepSeek und
  wird von DeepSeek nicht unterstützt. DeepSeek-Namen werden nur zur Beschreibung
  der unterstützten API verwendet. Das DeepSeek-Pulse-Logo kennzeichnet
  ausschließlich dieses Projekt; eine Markenfreigabe oder Billigung durch
  DeepSeek wird nicht beansprucht.

## GitHub und Releases

Quellcode und Releases: <https://github.com/visiongaiatechnology/deepseek-pulse>.
Die CI in
`.github/workflows/ci.yml` baut den Client und prüft Tests, Manifest und
Lokalisierung unter Linux und Windows. Der Release-Workflow
`.github/workflows/release.yml` läuft für einen Tag `vX.Y.Z` (oder eine manuelle
Auslösung für einen vorhandenen Tag) und veröffentlicht das Tarball-Archiv und
die SHA-256-Prüfsumme als GitHub-Release.

Version 0.5.0 führt das persistente Nutzungs-Ledger, das Dashboard in der rechten
Seitenleiste, Budgets, den CSV-Export und das darstellbare Berichtstool ein. Die
Release-Artefakte sind `deepseek-pulse-0.5.0.tgz` und `SHA256SUMS.txt`.

So veröffentlichen Sie ein Release:

1. Prüfen Sie, dass `CHANGELOG.md`, `package.json` und der Tag-Name dieselbe
   Version verwenden.
2. Führen Sie `git push origin main` und
   `git tag -a v0.5.0 -m "DeepSeek Pulse 0.5.0"` aus und danach
   `git push origin v0.5.0`.
3. Prüfen Sie die CI- und Release-Läufe auf GitHub.

## Mehr von VisionGaiaTechnology

DeepSeek Pulse wird von [VisionGaiaTechnology](https://visiongaiatechnology.de)
entwickelt. Entdecken Sie unsere weiteren Produkte:

### Die souveräne GeDefense-Fabric über alle Plattformen

| Plattform | Fokus | Repository |
|---|---|---|
| **GeDefense Linux** | Kernel-eBPF/XDP, L7-WAF, Host-XDR, `AP-0`–`AP-9` Anti-Spyware | [`visiongaiatechnology/gedefense`](https://github.com/visiongaiatechnology/gedefense) |
| **GeDefense Windows** | Lokale souveräne Defender-, ASR-, WFP- und App-Control-Funktionen, MHX EDR & Evidence | [`visiongaiatechnology/gedefensewin`](https://github.com/visiongaiatechnology/gedefensewin) |
| **GeDefense Android** | Lokale VPN-Durchsetzung, XDR/EDR-Korrelation und verschlüsselte Nachweise | [`visiongaiatechnology/gedefenseandroid`](https://github.com/visiongaiatechnology/gedefenseandroid) |
| **GeDefense Android TV** | Loopback-VPN für TV/Google TV, Traffic-Map und Kinetic-Lite-Eindämmung | [`visiongaiatechnology/gedefense_androidtv`](https://github.com/visiongaiatechnology/gedefense_androidtv) |
| **GeDefense WordPress** | AGPL-3.0-WP-Sicherheitssuite (ZEUS WAF, AEGIS, TRINITY XDR, HADES) | [`visiongaiatechnology/gedefensewp`](https://github.com/visiongaiatechnology/gedefensewp) |

## Lizenz

DeepSeek Pulse ist unter der **Apache License 2.0** lizenziert. Den vollständigen
Lizenztext finden Sie in [`LICENSE`](LICENSE).
