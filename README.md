# DeepSeek Pulse

> **English summary:** DeepSeek Pulse is a local plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
> that shows DeepSeek peak/off-peak status, an estimated USD session cost
> including cache hits, and the remaining DeepSeek account balance. Its UI is
> available in all eight DSH languages. Install it directly from this GitHub
> repository with **Plugins → Add plugin** and
> `https://github.com/visiongaiatechnology/deepseek-pulse`; see
> [Installation](#installation-in-deepseek-harness).

**Schnellstart:** In [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
**Plugins → Add plugin** öffnen, die Repository-Adresse
`https://github.com/visiongaiatechnology/deepseek-pulse` eingeben und das
Bundle aktivieren.

Lokales Plugin-Bundle für [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
(DSH). Es zeigt dauerhaft den
aktuellen DeepSeek-Tarifstatus, die Token-Nutzung der geöffneten Sitzung als
nachvollziehbare USD-Kostenschätzung – einschließlich Cache-Hits und der dadurch
vermiedenen Kosten – und, sofern ein DeepSeek-Konto angemeldet ist, das
verbleibende Kontoguthaben.

Die vollständige Auswertung ist als eigene Sektion **DeepSeek Pulse** in das
rechte Sitzungs-Panel des Hosts eingebaut (neben „Umgebung“ und den laufenden
Aktivitäten). Es gibt kein schwebendes Pop-up mehr; der schlanke Eintrag unter
dem Composer bleibt als immer sichtbare Zusammenfassung erhalten.

## Bedienung

Im Composer-Dock steht rechts neben den eingebauten Statistik-Pills ein neuer,
zweizeiliger Readout:

```text
Off-Peak · 0,4384 $
Guthaben 0,96 $
```

Die erste Zeile zeigt Tarifstatus und geschätzte Sitzungskosten, die zweite das
verbleibende Guthaben. Der Status wird im Sekundentakt aktualisiert; Kosten und
Guthaben folgen neuen Modellaufrufen. Guthabenaktualisierungen während laufender
Nutzung werden gebündelt (höchstens einmal pro 15 Sekunden), damit nicht jeder
Token-Event eine Platform-Abfrage auslöst. Beim Öffnen der Sitzungs-Panel-Sektion
und per Schaltfläche „Aktualisieren“ wird sofort neu gelesen.

Die Sektion **DeepSeek Pulse** sitzt im Sitzungs-Panel direkt nach „Umgebung“
(`order: 50`) und wird vom Host wie jede andere Sektion mit Titel,
Einklapp-Schalter und Drag-Griff gerendert. Sie enthält:

- aktuellen Status als Text-Badge (Peak-Zeit / Off-Peak),
- nächste Tarifumstellung mit Countdown, Ortszeit und Peking-Zeit,
- 24-Stunden-Tarifband mit Peak- und Off-Peak-Abschnitten,
- geschätzte Sitzungskosten, Cache-Ersparnis, Cache-Hit-Rate und Aufrufmix,
- DeepSeek-Guthaben mit Stand, Aktualisieren-Schaltfläche, Gesamtbetrag sowie
  getrenntem Auflade- und Bonusguthaben,
- bepreiste Tokens getrennt nach Cache-Miss, Cache-Hit und Output,
- Modellhinweis; bei gemischten Sitzungen zusätzlich die Kosten nach Flash/Pro,
- die aktuell gültige USD-Preisliste pro 1 Million Tokens.

Die Sektion ist im Host-Panel scrollbar; der Panel-Schalter im Sitzungskopf
blendet das gesamte Panel ein oder aus. Der Dock-Readout ist nicht mehr
anklickbar, sondern eine reine Statuszeile; sein Tooltip verweist auf die
Sektion im Sitzungs-Panel. Ist der Feiertagskalender für das relevante Jahr
nicht hinterlegt, tragen Status und Detailansicht einen `*` und weisen direkt
bei Status und Kosten auf die vorläufige Einordnung hin. Nicht bepreiste Aufrufe
werden sowohl in der Leiste als auch in der Sektion ausgewiesen.

## Sprachen

Die Oberfläche ist für alle acht im DSH-Client verfügbaren Sprachen lokalisiert:
**中文, English, 日本語, Español, Français, Deutsch, Русский, Português**.
Die Texte werden über den DSH-Locale-Dienst (`ctx.locale`) registriert und
folgen dem aktiven Sprachwechsel automatisch, ohne Neuladen des Plugins.
Zahlen, Währungen und Datums-/Zeitangaben werden zusätzlich mit `Intl` an die
aktive Dokumentensprache angepasst, die der DSH-Locale-Dienst setzt. Für eine
externe, nicht mitgelieferte Sprache greift der normale DSH-Fallback auf
Englisch.

Die Plugin-Manager-Metadaten (Titel und Beschreibung) liegen ebenfalls in allen
acht Sprachen unter `locale/` vor. `scripts/check-manifest.mjs` prüft die
vollständige Schlüssel- und Platzhalterparität aller acht Wörterbücher; die
Tests ergänzen Formatierungs- und Sprachwahlprüfungen.

## Rechenmodell

DSH liefert die Nutzungsbuckets bereits disjunkt:
`inputTokens` (Cache-Miss), `cacheReadTokens` (Cache-Hit),
`cacheWriteTokens` und `outputTokens`. Das Plugin zählt Cache-Hit-Tokens
deshalb nicht noch einmal als Input. Für DeepSeek wird

```text
Kosten = (Input_uncached + Cache_Write) × Cache-Miss-Preis
       + Cache_Read × Cache-Hit-Preis
       + Output × Output-Preis
```

gerechnet. `Cache_Write` wird konservativ wie Cache-Miss behandelt, weil die
DeepSeek-API keinen separaten Cache-Write-Preis veröffentlicht. Die
Cache-Ersparnis ist die Differenz zwischen tatsächlichen Kosten und dem
Gegenwert, wenn alle Input-Tokens als Cache-Miss abgerechnet würden. Die
Kosten je Bucket werden getrennt geführt, sodass die drei Tabellenzeilen
zusammen wieder exakt die Gesamtkosten ergeben.

Jeder Aufruf wird mit dem Tarif bewertet, der zum **im Sitzungslog
protokollierten Abschlusszeitpunkt** galt – nicht mit dem Tarif beim Öffnen der
Ansicht und nicht pauschal mit der aktuellsten Preistabelle. Die Projektion
übernimmt die Ersetzungsregel des DSH-`tokenUsage`-Folds: Ein späteres Sample
derselben `(turn, step)`-Position ersetzt das frühere; `llm/retry-started`
schließt den Slot, sodass ein Retry eigenständig zählt. Beträge werden als
ganzzahlige Nano-USD pro Token geführt, auf Additionsüberlauf geprüft und erst
zur Anzeige gerundet. Sehr kleine positive Beträge unter einer Mikro-US-Dollar
werden als `<…` statt fälschlich als null angezeigt.

Bepreist werden ausschließlich die offiziellen Routen `deepseek-official` und
`deepseek-account` sowie die dokumentierten Modellnamen:

- Flash: `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp`
- Pro: `deepseek-v4-pro`

Andere Anbieter, unbekannte Modelle, Aufrufe vor Tarifbeginn und nicht
attributierbare Samples werden als „nicht bepreist“ ausgewiesen und nie mit
einem erfundenen Preis in die Summe aufgenommen.

### Tarifstand und Historie (USD pro 1 Million Tokens)

Geprüft am **17.12.2026**. Seit **10.09.2026 04:00 UTC** gilt:

| Modell | Zeitraum | Cache-Hit | Cache-Miss | Output |
|---|---|---:|---:|---:|
| Flash | Off-Peak | 0,003 | 0,150 | 0,600 |
| Flash | Peak | 0,006 | 0,300 | 1,200 |
| Pro | Off-Peak | 0,022 | 0,660 | 1,980 |
| Pro | Peak | 0,044 | 1,320 | 3,960 |

Für Aufrufe zwischen **16.08.2026 16:00 UTC** und **10.09.2026 04:00 UTC**
galt die ursprüngliche V4-Preistabelle; Pro war darin bereits identisch:

| Modell | Zeitraum | Cache-Hit | Cache-Miss | Output |
|---|---|---:|---:|---:|
| Flash | Off-Peak | 0,007 | 0,220 | 0,660 |
| Flash | Peak | 0,014 | 0,440 | 1,320 |

Quellen:
[DeepSeek API – Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/),
[V4-Pro GA / erste Peak-Preise](https://api-docs.deepseek.com/news/news260813/),
[V4.1-Flash / Preissenkung ab 10.09.2026](https://api-docs.deepseek.com/news/news260910/),
[Änderungsprotokoll (u. a. Fortbestand der Pro-Abrechnung)](https://api-docs.deepseek.com/updates/).

Peak-Zeit gilt montags bis freitags **09:00–12:00 und 14:00–18:00
Peking-Zeit** (UTC+8), ausgenommen chinesische gesetzliche Feiertage. Alle
übrigen Zeiten sind Off-Peak; Off-Peak kostet jeweils die Hälfte des
Peak-Preises. Für 2026 sind die amtlichen Feiertagszeiträume eincompiliert:
1.–3. Januar, 15.–23. Februar, 4.–6. April, 1.–5. Mai, 19.–21. Juni,
25.–27. September und 1.–7. Oktober. Quelle:
[Staatsrat der VR China – Mitteilung zu den Feiertagen 2026](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm).
Als Arbeitstage ausgewiesene Wochenendtage werden nicht zu Peak-Tagen, weil
die DeepSeek-Regel ausdrücklich auf Montag–Freitag und nicht auf amtliche
Arbeitstage abstellt.

### Guthaben

Das Guthaben stammt aus dem offiziellen DSH-Kontodienst
(`ctx.remote.account.getBalance`) und wird ausschließlich für ein angemeldetes
DeepSeek-Konto geliefert. Die Antwort kann Auflade- und Bonusguthaben in USD
oder CNY enthalten. Das Plugin addiert die Kontingente je Währung exakt und
zeigt die Summe sowie die positiven Einzelposten; Bonusguthaben werden nur bei
positivem Stand separat ausgewiesen. Die Anzeige folgt derselben
zwei-Dezimal-Regel wie die DSH-Kontoeinstellungen (abschneiden statt aufrunden,
Beträge unter einem Cent als `<…`). Das Guthaben ist eine Kontostandsanzeige und
wird nicht von der Kostenschätzung abgezogen. Der Dock-Readout und die
Panel-Sektion teilen sich einen gemeinsamen, nicht persistierten Store, sodass
dieselbe Antwort beide Oberflächen versorgt.

## Grenzen

- **Listenpreis-Schätzung, keine Abrechnung.** Freikontingente, Rabatte,
  Steuern, Rundung der Rechnung und abweichende Preise eines
  Drittanbieter-Endpunkts sind nicht enthalten. Die Anzeige rechnet in USD,
  nicht in EUR.
- Nur Modell-Tokenkosten. Separat abgerechnete Tool- oder Produkt-APIs
  (zum Beispiel Search-/Fetch-API-Aufrufe der DSH-Webtools, OCR, TTS, ASR)
  sind nicht Teil der Summe.
- Der tatsächliche Abrechnungszeitpunkt eines Aufrufs kann vom protokollierten
  Abschlusszeitpunkt abweichen. Ein Aufruf, der genau über eine Tarifgrenze
  läuft, ist daher eine Schätzung.
- Die Preisliste ist bewusst statisch und wird nicht aus dem Netz geladen.
  Bei Preisänderungen muss `src/shared/tariff.js` aktualisiert werden.
- Der Feiertagskalender ist für 2026 geprüft. Für spätere Jahre bleibt die
  Wochentagsregel aktiv, wird aber als vorläufig markiert, bis
  `src/shared/holiday-calendar.js` ergänzt ist.
- Es werden nur bereits im Sitzungslog committete Nutzungssamples gezählt;
  ein gerade laufender Request erscheint erst nach seinem Abschluss.
- Guthaben ist nur mit angemeldetem DeepSeek-Konto verfügbar. Ein reiner
  API-Key-Betrieb sieht an dieser Stelle keine Kontostandsanzeige. Die
  Guthabenaktualisierung während vieler Aufrufe ist auf ein Intervall von
  15 Sekunden gebündelt und kann daher kurzzeitig hinter dem tatsächlichen
  Stand liegen; „Aktualisieren“ erzwingt eine neue Abfrage.
- Die vollständige Auswertung erscheint nur im Chat-View, wenn das
  Sitzungs-Panel sichtbar ist. In anderen Ansichten bleibt der Dock-Readout.

## Datenschutz und Sicherheit

Das Plugin besitzt keine direkten Browser-Netzwerkprimitive (`fetch`,
`XMLHttpRequest`, `WebSocket`), kein `eval`, keine HTML-Sinks und keinen
Browser-Speicher. Das Browser-Modul lädt ausschließlich `react` und
`react/jsx-runtime` aus der DSH-Modultabelle (kein `react-dom`-Portal mehr).
Alle sichtbaren Texte laufen über die DSH-Lokalisierung; die Oberfläche
verwendet ausschließlich die Alias-Farbtokens des Hosts.

Für das Guthaben ruft das Plugin den offiziellen DSH-Remote
`account/getBalance` über `ctx.remote.account.getBalance(...)` auf. Die
Anfrage läuft über den lokalen DSH-Host; dieser hängt die Kontoberechtigung an
und prüft die Zugriffsrechte. Das Plugin selbst liest keine Zugangsdaten und
sieht nur die normalisierten Wallet-Daten der Antwort. Die von DSH erwarteten
Client-Metadaten (`version`, `locale`, `timezoneOffsetSeconds`) werden über
den vorhandenen `accountUi`-Dienst gebildet. Die Abfrage erfolgt beim Laden der
Ansicht, beim Öffnen der Panel-Sektion, manuell sowie gebündelt nach neuen
Nutzungsereignissen; sie enthält keine Prompt-Inhalte.

Die eigene Sitzungsprojektion `deepseekPulse` enthält nur Modellkürzel,
Providerkennung der letzten Route, Tokenzahlen, Aufrufzähler und berechnete
Nano-USD-Beträge. Es werden keine Prompt-Inhalte gespeichert.

## Aufbau

```text
index.js                       Host-Einstieg, registriert die Projektion
cordis.patch.yml               Bundle-Eintrag
client.js                      gebautes Browser-Modul (nicht von Hand editieren)
locale/                        Plugin-Manager-Metadaten (8 Sprachen)
icon.svg                       eigenständige Pulse-Marke
src/shared/tariff.js           zeitindizierte USD-Preise, Modell-/Provider-Allowlist
src/shared/holiday-calendar.js Feiertage 2026 der VR China
src/shared/peak-time.js        Peak-Erkennung, nächste Umstellung, 24h-Band
src/host/usage.js              Event-Extraktion und Preisberechnung
src/host/totals.js             unveränderliche Aggregation und Überlaufprüfung
src/host/schemas.js            parse-Schemas für Projektion und Checkpoints
src/host/projection.js         Session-Projection `deepseekPulse`
src/client/index.jsx           Client-Einstieg, Guthaben-Remote, beide Slots
src/client/dictionary.js       acht Locale-Wörterbücher, DSH-Namespace
src/client/locales/*.js        75 UI-Texte je Sprache (zh, en, ja, es, fr, de, ru, pt)
src/client/PulseDock.jsx       zweizeiliger Dock-Readout
src/client/PulseSection.jsx    in die Seite eingebautes Sitzungs-Panel
src/client/BalanceSection.jsx  Guthabenblock mit Aktualisieren/Fehlerzuständen
src/client/balance.js          Validierung und exakte Guthabenformatierung
src/client/balanceStore.js     gemeinsamer, getakteter Balance-Store
src/client/useDeepSeekBalance.js  React-Bindung an den Balance-Store
src/client/format.js           lokalisierte Zahlen-, Zeit- und Währungsformate
src/client/styles*.css         modularisierte Darstellung (Host-Tokens)
scripts/build-client.mjs       esbuild-Bundle für den Client-Loader
scripts/check-manifest.mjs     Manifest-, Lokalisierungs- und Icon-Prüfung
test/                          Node-Tests für Tarif, Kalender, Fold, Balance, Security
dist/                          lokales Build-Ausgabeverzeichnis (nicht versioniert)
```

Die Quellcodedateien bleiben jeweils unter 500 Zeilen; der gebündelte
`client.js` ist ein generiertes Artefakt.

## Entwicklung und Aktualisierung

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
```

`--ignore-scripts` ist ausreichend, weil das plattformspezifische
esbuild-Binary als optionale Abhängigkeit geliefert wird und kein
Installationsskript benötigt. `pnpm run check` prüft JavaScript-Syntax,
Manifest, Lokalisierung und führt alle 59 Tests aus.

## Installation in DeepSeek Harness

Voraussetzung ist [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
`^0.3.0-rc.3` (getestet mit
`0.3.0-rc.3`) in einem Web- oder Desktop-Profil mit den Standard-UI-Paketen.
Das Plugin wird als npm-fähiges Bundle über die normale Plugin-Verwaltung
installiert; der vorgebaute `client.js` liegt bereits im Repository, daher ist
auf dem Zielsystem kein Build-Schritt nötig.

### Direkt von GitHub über Plugins

1. In DeepSeek Harness **Plugins → Add plugin** öffnen.
2. Die Repository-Adresse
   `https://github.com/visiongaiatechnology/deepseek-pulse` eingeben
   (alternativ `github:visiongaiatechnology/deepseek-pulse`).
3. Installieren und das Bundle aktivieren. Falls der Host dennoch einen
   Neustart verlangt, DeepSeek Harness einmal neu starten.

Wichtig für die GitHub-Variante:

- Das Repository muss **öffentlich** sein, sonst kann pnpm ohne Zugangsdaten
  nicht klonen.
- Das Paket muss im **Repository-Stamm** liegen (`package.json`,
  `cordis.patch.yml`, `index.js`, `client.js`).
- `client.js` muss nach jeder Quelländerung neu gebaut und mitcommittet werden.
- Ein GitHub-Release mit dem Tarball ist für reproduzierbare Versionen
  empfehlenswert: Der Workflow `.github/workflows/release.yml` erzeugt es bei
  einem Tag `vX.Y.Z` und hängt Tarball sowie SHA-256-Prüfsumme an das Release.

Alternativ kann ein Tarball aus einem GitHub-Release heruntergeladen werden.
Der Agent-/Plugin-Manager-Weg akzeptiert dafür `action: install_bundle` mit
`target` als absolutem Tarball-Pfad oder Repository-URL. Das Dialogfeld
**Add plugin** akzeptiert Paketname, GitHub-Repository-Adresse oder lokalen
Verzeichnispfad.

### Selbst bauen und Paket erstellen

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
pnpm pack --out dist/deepseek-pulse-0.1.0.tgz
```

Das Tarball enthält `index.js`, den vorgebauten `client.js`, `src/`, alle acht
Metadaten-Locales, Icon, Patch, README, Lizenz und `package.json`, aber keine Tests,
Entwicklungsnotizen, QA-Bilder oder Entwicklungswerkzeuge. Zur Laufzeit sind
keine npm-Abhängigkeiten nötig.

### Veröffentlichungshinweise

- Das Manifest heißt derzeit `@local/deepseek-pulse` (Version 0.1.0) und ist
  nicht für eine öffentliche npm-Veröffentlichung unter diesem Scope gedacht.
  Für eine Registry-/Marktplatz-Veröffentlichung muss der Paketname auf einen
  eigenen öffentlichen Scope umgestellt und `private` entfernt werden.
- Die Lizenz ist **Apache License 2.0**; der vollständige Text liegt in
  [`LICENSE`](LICENSE). Der Quellcode und das Icon sind eigenständige Arbeiten
  dieses Projekts; Details zu Drittinhalten stehen in
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- Dieses unabhängige Community-Plugin ist nicht mit DeepSeek verbunden und
  wird nicht von DeepSeek unterstützt. DeepSeek-Namen werden nur zur
  Beschreibung der unterstützten API verwendet.

## GitHub-Veröffentlichung

Quellcode und Releases: <https://github.com/visiongaiatechnology/deepseek-pulse>.
Die CI unter `.github/workflows/ci.yml` baut den Client und prüft Tests,
Manifest und Lokalisierung auf Linux und Windows. Der Release-Workflow
`.github/workflows/release.yml` wird durch einen Tag `vX.Y.Z` ausgelöst und
veröffentlicht Tarball und SHA-256-Prüfsumme als GitHub-Release.

Für ein Release:

1. `CHANGELOG.md`, `package.json` und Tag-Namen auf dieselbe Version prüfen.
2. `git push origin main` und `git tag -a v0.1.0 -m "DeepSeek Pulse 0.1.0"`
   ausführen, danach `git push origin v0.1.0`.
3. Die CI- und Release-Läufe auf GitHub kontrollieren.

## Lizenz

DeepSeek Pulse steht unter der **Apache License 2.0**. Siehe
[`LICENSE`](LICENSE) für den vollständigen Lizenztext.
