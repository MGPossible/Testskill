# Membran-Labor — Diffusion und Osmose an Biomembranen

Interaktive Web-Simulation für Biologie (ab Klasse 7/8 bis Oberstufe):
Diffusion im Wasser, Diffusion durch eine Biomembran, Osmose, Tonizität,
Hämolyse, Plasmolyse und der Einfluss von Aquaporinen.

Die Seite ist **bau frei**: reines HTML, CSS und ES-Module, keine Frameworks,
keine CDNs, kein Installieren. Hochladen und GitHub Pages aktivieren genügt.

---

## 1. Veröffentlichen ohne Terminal (fünf Schritte)

1. **Repository erstellen:** Auf `github.com` „New repository“ wählen, Namen eingeben
   (z. B. `membran-labor`), „Public“ lassen, „Create repository“.
2. **Dateien hochladen:** „Add file → Upload files“ und diese Dateien per Drag-and-drop
   hochladen: `index.html`, `README.md`, Ordner `src/`, Ordner `docs/`, Ordner `tests/`.
   Wichtig: `.github/workflows/deploy.yml` extra anlegen, weil versteckte Ordner beim
   Upload oft fehlen. Dazu „Add file → Create new file“, als Namen exakt
   `.github/workflows/deploy.yml` eintippen, Inhalt aus dieser Datei einfügen,
   „Commit changes“ klicken.
3. **Pages aktivieren:** „Settings → Pages → Build and deployment → Source“ auf
   **GitHub Actions** stellen.
4. **Deployment prüfen:** „Actions“ öffnen und warten, bis der Lauf grün ist.
   Falls kein Lauf startet: „Actions → Deploy → Run workflow“.
5. **URL öffnen:** Steht unter „Settings → Pages“, meist
   `https://BENUTZERNAME.github.io/REPOSITORYNAME/`.

---

## 2. Bedienung

| Element | Wirkung |
|---|---|
| **Beispielversuch** | stellt alle Regler eines Schulversuchs synchron ein (9 Presets) |
| **Anordnung** | Kanal (Diffusionsfeld) · Zelle im Außenmedium · Dialyse-Osmometer · starre Kammern |
| **Start / Pause / Einzelschritt / Reset** | Zeitkontrolle; Reset ist deterministisch (fester Zufalls-Seed) |
| **Vorhersage prüfen** | vergleicht deine Vorhersage mit der Modellrichtung zu Versuchsbeginn |
| **Referenz speichern / löschen** | friert die aktuelle Kurve ein; danach Regler ändern und vergleichen |
| **Solut, Temperatur, Konzentrationen** | bestimmen D(T), Osmolarität und Triebkraft |
| **Undurchlässige Osmole innen/außen** | wirksame Osmole, die die Membran nicht passieren (Proteine, interne Ionen) |
| **L_p, P_s, σ** | Wasserpermeabilität, Solutpermeabilität, Reflexionskoeffizient |
| **Zellradius, K, Lyse-Schwelle, Rohrquerschnitt** | Geometrie und Mechanik |
| **Zeitfaktor** | streckt nur die Modellzeit (Anzeige: reale Modellzeit pro Realzeit) |
| **Darstellungsebenen** | Teilchen, Flusspfeile, Lipidköpfe/Proteinkanäle — ändern **nicht** die Physik |
| **Diagramm** | mit Maus, Touch oder ← → bedienen; Markerwert wird als Text ausgegeben |

Beispielverlauf einer Unterrichtseinheit: vorhersagen → starten → beobachten →
Referenz speichern → Regler ändern → erklären mit `ΔP = Σ σ_j·Δπ_j`.

DirekttLinks zu Versuchen: `index.html#preset=ery-hypotonisch`,
`…#preset=pflanze-plasmolyse`, `…#preset=osmometer` u. a.

## 3. Was das Modell rechnet

* **Diffusion:** Fick’sches 2. Gesetz als Finite-Volume/FTCS im Kanal;
  Membran optional als Widerstand in Serie `g = 1/(dx/D + 1/P_s)`.
* **Osmose:** `J_w = A·L_p·[(P_L − P_R) − Σ σ_j(π_L,j − π_R,j)]`,
  `π = ν·φ·(n/V)·R·T` (van ’t Hoff), Solutfluss `J_s = A·P_s·(c_L − c_R)`.
* **Mechanik:** elastische Membran bzw. Zellwand `ΔP = K·(V/V₀ − 1)` (nur bei Dehnung),
  Osmometerzusätzlich `ρ·g·h`; starre Kammern zeigen den nötigen Gegendruck.
* **Temperatur:** `D(T)` über Stokes–Einstein (`D·η/T = const`), Viskosität aus
  empirischem Fit für Wasser.
* **Integration:** Runge–Kutta 4. Ordnung mit festem Schritt; Rendering entkoppelt
  über Zeitakkumulator (`requestAnimationFrame` zeichnet nur).

Details, Parameterstatus und Quellen: [`docs/MODELL.md`](docs/MODELL.md).

## 4. Validierung

* Modelltests: 28 Prüfungen (analytische Relaxationszeit, van ’t Hoff-Druck,
  ΔP = σΔπ im Gleichgewicht, Massen- und Volumenerhaltung, Mischzeit ∝ L²,
  Stabilität bei Extremwerten, Schrittweitenunabhängigkeit, statistische
  Teilchenrate, Seed-Determinismus).
* Im Browser: `tests/index.html` (die Testseite liegt auch auf der veröffentlichten Site).
* Mit Node: `node tests/run.mjs` — dieser Schritt läuft in GitHub Actions **blockierend**;
  ein roter Test stoppt das Deployment.

## 5. Grenzen

* Kompartimente sind ideal durchmischt; Gradienten nur im Kanal.
* Zellen sind Kugeln; reale Form und Oberflächen-Volumen-Verhältnis abweichen.
* `L_p`, `P_s`, `σ`, `K`, Lyse-Schwelle: didaktisch kalibrierte Modellparameter —
  sie bestimmen die Geschwindigkeit, nicht die Gleichgewichtslage.
* Teilchen sind skaliert (Maßstab wird im Interface ausgewiesen), Wasserteilchen dekorativ.
* Keine Ionenkanäle mit Selektivität, kein Membranpotential, kein aktiver Transport,
  kein Stoffwechsel.

## 6. Technik und Struktur

```
index.html                 Seite, Regler, Messwerte, Didaktik
src/main.js                Einstieg
src/app.js                 UI-Bindung, Zeitakkumulator, Messwertausgabe
src/styles.css             Design (dunkle Marinebasis, Türkis/Gold)
src/sim/constants.js       Konstanten, Viskosität, Einheiten, de-DE-Formatierung
src/sim/species.js         Stoffbibliothek (D, ν, φ, σ, P_s) mit Status
src/sim/model.js           Kompartimentmodell (Flüsse, Druck, Status)
src/sim/field.js           1D-Diffusionsfeld (Fick 2, Membranwiderstand)
src/sim/solver.js          RK4, FTCS-Stabilitätsgrenze
src/sim/particles.js       seedeter Random Walk, Membranübergänge
src/sim/scenarios.js       9 Presets, Umrechnung UI → SI
src/render/scene.js        Canvas 2D (devicePixelRatio, Resize)
src/render/chart.js        SVG-Diagramm mit Marker (Maus/Touch/Tastatur)
src/render/palette.js      Farbrollen
tests/tests.js             28 Modelltests
tests/run.mjs              Node-Läufer (CI)
tests/index.html           Testseite im Browser
docs/MODELL.md             Modell- und Quellendokumentation
.github/workflows/deploy.yml  GitHub-Pages-Deployment
```

Local testen (optional, nur mit Node ≥ 18): `python -m http.server 8000` oder
`npx serve .` und dann `http://localhost:8000` öffnen — es gibt keinen Build-Schritt.

## 7. Fehlerhilfe

| Symptom | Ursache | Lösung |
|---|---|---|
| 404 | Pages-Quelle nicht auf „GitHub Actions“ | `Settings → Pages` umstellen |
| Workflow startet nicht | Datei nicht exakt unter `.github/workflows/deploy.yml` oder anderer Branch | Pfad/Branch prüfen, Workflow manuell starten |
| Testschritt rot | Modelltest fehlgeschlagen | Log öffnen und Meldung weitergeben (die Site braucht keine Tests zum Laufen, aber der Deploy wird blockiert) |
| Weiße Seite | JavaScript-Fehler oder Cache | Konsole prüfen, Strg+F5 |
| „Resource not accessible“ | Pages-Berechtigungen | `Settings → Pages` und Repository-Rollen prüfen |
| Seite ändert sich nicht | Deployment läuft noch | „Actions“-Lauf abwarten |
