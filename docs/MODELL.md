# Modell-Dokumentation: Diffusion und Osmose an Biomembranen

Diese Simulation ist ein **didaktisches Rechenmodell**, kein Messinstrument.
Alle Zahlen hier sind nach Status klassifiziert:

| Status | Bedeutung |
|---|---|
| **Theorie/Konstante** | anerkannte Gleichung oder Naturkonstante |
| **Quelle** | Literaturwert mit angegebener Quelle |
| **Modellparameter** | begründete Annahme oder Kalibrierung (kein Messwert) |
| **Darstellung** | nur visuell, keine physikalische Messbedeutung |

## 1. System und Zustandsgrößen

Zwei wässrige Kompartimente L (innen/links) und R (außen/rechts), getrennt durch
eine semipermeable Biomembran mit Fläche `A`.

| Größe | Symbol | Einheit | Bemerkung |
|---|---|---|---|
| Volumen | `VL`, `VR` | m³ | intern SI, Anzeige fL/µL/mL |
| Stoffmenge des Soluts | `nL`, `nR` | mol | eine Solutart zur Zeit |
| Undurchlässige Osmole | `nFixL`, `nFixR` | mol | σ = 1, kein Fluss (z. B. Proteine, interne Ionen) |
| Modellzeit | `t` | s | beschleunigt darstellbar |
| Osmolarität | `O` | osmol m⁻³ ≡ mOsm/L | `ν·φ·n/V + nFix/V` |
| Osmotischer Druck | `π` | Pa | van ’t Hoff |
| Hydrostatischer Druck | `P` | Pa | aus Mechanik (Elastizität, Säule) |
| Wasserfluss | `J_w` | m³/s | positiv: L → R |
| Solutfluss | `J_s` | mol/s | positiv: L → R |

Randbedingungen: keine Stoffzufuhr von außen, keine Wärme-Effekte, ideal verdünnte Lösung.

## 2. Gleichungen

* **Fick 1 (Membran):** `J_s = A · P_s · (c_L − c_R)`  (Theorie)
* **Fick 2 (Kanal-Szene):** `∂c/∂t = D · ∂²c/∂x²`, diskret als Finite-Volume/FTCS (Numerik)
* **Membranwiderstand in Serie zum Diffusionswiderstand:**
  `g = 1 / (dx/D + 1/P_s)` in m/s; für `P_s → ∞` ergibt sich wieder `D/dx` (Theorie + Numerik)
* **van ’t Hoff:** `π = ν·φ·(n/V)·R·T` (Theorie; kolligative Eigenschaft)
* **Kedem–Katchalsky / Staverman:**
  `J_w = A · L_p · [ (P_L − P_R) − Σ_j σ_j (π_L,j − π_R,j) ]` (Theorie)
* **Mechanik (Modellparameter):**
  * elastische Membran / Dialysesack: `ΔP = K·(V/V₀ − 1)` für `V > V₀`, sonst 0
  * Zellwand: gleiche Form mit größerem `K` (Pflanzenzelle)
  * Osmometerrohr: `ΔP += ρ·g·h`, `h = (V − V₀)/A_Rohr`
  * starre Kammer: `J_w = 0`; der theoretisch nötige Gegendruck `Σσ_jΔπ_j` wird angezeigt
* **Wasserpotential:** `Ψ = P_turgor − π` in MPa (Theorie, Biologie-Standardform)
* **Stokes–Einstein:** `D = k_B·T/(6π·η·r)` und `D(T) = D₂₅·(T/298,15 K)·η₂₅/η(T)` (Theorie/Näherung)
* **Teilchenübergang (statistisch exakt zum einseitigen Fluss):**
  `p_i = P_s·A·Δt/V_Seite`; erwarteter Nettofluss = `P_s·A·(c_L − c_R)` (Numerik)

## 3. Konstanten und Stoffwerte

| Größe | Wert | Status | Herkunft |
|---|---|---|---|
| Gaskonstante R | 8,314462618 J mol⁻¹ K⁻¹ | Konstante | CODATA |
| Boltzmann k_B | 1,380649·10⁻²³ J K⁻¹ | Konstante | CODATA (exakt) |
| Standardgravitation g | 9,80665 m s⁻² | Konstante | definiert |
| Dichte Wasser 25 °C | 997 kg m⁻³ | Stoffwert | Standardwert |
| Molares Volumen Wasser | 1,807·10⁻⁵ m³ mol⁻¹ | Stoffwert | Standardwert |
| Viskosität Wasser | η(T) = 2,41499·10⁻⁵ · 10^(247,8/(T−140)) Pa·s | Modell (empirischer Fit) | reproduziert 0,891 mPa·s bei 25 °C und 1,75 mPa·s bei 0 °C (im Test geprüft) |
| D Ethanol in Wasser 25 °C | 0,84·10⁻⁵ cm²/s = 8,4·10⁻¹⁰ m²/s | Quelle | Wikipedia *Mass diffusivity*, Tabelle „Example values“ (dort mit Verweis auf Cussler, *Diffusion: Mass Transfer in Fluid Systems*, 2. Aufl. 1997) |
| D O₂ in Wasser 25 °C | 2,10·10⁻⁵ cm²/s = 2,1·10⁻⁹ m²/s | Quelle | ebenda |
| D CO₂ in Wasser 25 °C | 1,92·10⁻⁵ cm²/s = 1,92·10⁻⁹ m²/s | Quelle | ebenda |
| D Saccharose | 5,6·10⁻¹⁰ m²/s (25 °C) | Modell | Stokes–Einstein mit hydrodynamischem Radius 0,44 nm; literaturübliche Größenordnung ~5·10⁻¹⁰ m²/s |
| D NaCl, KCl | ≈ 1,05·10⁻⁹ m²/s | Modell | Stokes–Einstein für Na⁺ (0,24 nm) bzw. K⁺ (0,25 nm) und Cl⁻ (0,22 nm), Nernst-artig kombiniert |
| D Harnstoff | ≈ 8,2·10⁻¹⁰ m²/s | Modell | Stokes–Einstein mit 0,30 nm |
| D Albumin | ≈ 7·10⁻¹¹ m²/s | Modell | Stokes–Einstein mit 3,5 nm |
| Osmotischer Koeffizient φ (NaCl, KCl) | 0,93 | Modell | Standardgröße für physiologische Konzentration |
| σ (Saccharose, NaCl, KCl, Protein) | 1,0 | Modell | „effektiv wirksamer Osmol“ (Konzept aus Physiologie-Lehrmaterial) |
| σ (Ethanol) | 0,15 · Harnstoff 0,6 · O₂/CO₂ 0,0 | Modell | Kalibrierung für Schulversuche; σ = 0 bedeutet osmotisch wirkungslos |
| P_s (Membran) | Saccharose 0 · NaCl/KCl 10⁻⁹ · Harnstoff 10⁻⁶ · Ethanol 5·10⁻⁶ · O₂/CO₂ 10⁻⁴ m/s | Modell | Größenordnungen, didaktisch kalibriert; Regler erlaubt 10⁻¹²…10⁻² m/s |
| L_p (Wasserpermeabilität) | Standard 10⁻¹² m s⁻¹ Pa⁻¹; Regler 10⁻¹⁴…10⁻⁹ | Modell | Größenordnung Zellmembran; „Aquaporine“ = zehnfacher Wert (kein Messwert) |
| K (Elastizität) | tierische Zelle 0,2 MPa; Pflanzenwand 5 MPa; Dialysesack 2 MPa | Modell | kalibriert, damit Schwellen/Plasmolyse im Schulversuch sichtbar werden |
| Lyse-Schwelle | V/V₀ = 1,5 | Modell | kalibrierte Modellregel, kein gemessenes kritisches Volumen |
| Zeitfaktor | 1…20.000 | Darstellung | streckt nur die Modellzeit |
| Teilchenzahlen/-geschwindigkeiten | 140 Solut-, 190 Wasserteilchen | Darstellung | skaliert; Maßstab wird im UI ausgewiesen |

## 4. Szenen und ihre Modellstufe

| Szene | Was berechnet wird | Was nicht enthalten ist |
|---|---|---|
| Kanal (Diffusion) | 1D-Feld nach Fick 2, optional Membran als Widerstand, Random-Walk-Teilchen | Wasserfluss, Volumenänderung, Konvektion |
| Zelle im Außenmedium | ODE mit `J_w`, `J_s`, Elastizität oder Zellwand, Puffer oder endliches Bad | Ionenkanäle, Membranpotential, Stoffwechsel |
| Dialyse-Osmometer | wie Zelle, zusätzlich hydrostatische Säule | Reibung im Rohr, Sackleckage |
| Starre Kammern | nur Solutdiffusion; Wasserfluss Null, Gegendruck angezeigt | jede Volumenänderung |

## 5. Numerik

* ODE: Runge–Kutta 4. Ordnung, fester Schritt `dt = 0,01 s` Modellzeit,
  bei großen Zeitfaktoren bis `0,2 s` (die schnellste Zeitkonstante des Systems
  bleibt dabei weit unter `dt`).
* Feld: FTCS mit Stabilitätsschritt `dt ≤ 0,45·dx²/D`, 121 Knoten, no-flux-Ränder.
* `requestAnimationFrame` steuert nur das Zeichnen; Modellzeit läuft über einen Akkumulator.
* Nach einem Tab-Wechsel wird aufgelaufene Zeit auf 0,25 s Realzeit begrenzt.
* Untergrenze `V ≥ 10⁻²¹ m³` (Modellregel „Kompartiment fast leer“), alle Ausgaben
  gegen `NaN`/`Infinity` abgesichert.

## 6. Validierung (28 Tests, im Browser und in CI ausgeführt)

* Viskositäts-Fit bei 0 °C und 25 °C
* Stokes–Einstein-Abschätzung Saccharose, Temperaturabhängigkeit von D
* Osmolaritätsumrechnung mol m⁻³ ≡ mOsm/L
* van ’t Hoff: 154 mmol/L NaCl bei 37 °C ≈ 740–770 kPa
* Starre Kammern: `J_w = 0` und Gegendruck = `σΔπ`
* Solutrelaxation folgt exakt `τ = 1/(P_s·A·(1/V_L + 1/V_R))` (analytisch)
* Massenerhaltung (Solut) und Volumenerhaltung (endliches Bad)
* Osmometergleichgewicht: `ΔP = σΔπ` innerhalb 2 %
* Isotonie: kein Volumenfluss
* Hypotonie: monoton wachsendes Volumen bis Lyse
* Hypertonie: Volumen sinkt
* `σ = 0`: keine osmotische Triebkraft
* Schrittweitenunabhängigkeit (RK4, dt/2 gegen dt, 0,5 %)
* Extremparameter: keine `NaN`/`Infinity`
* Feld: Stoffmenge exakt erhalten, Homogenität monoton, Mischzeit ∝ L²,
  undurchlässige Membran blockiert, `P_s → ∞` nähert reine Diffusion
* Leitwert-Serie `1/(dx/D + 1/P_s)`
* Teilchen: Übergangsrate folgt `p = P_s·A·Δt/V`; Gesamtzahl erhalten; Seed deterministisch
* Undurchlässige Osmole steuern die Tonizität; penetrantem Solut folgt Schwellen bis Lyse

Ausführung: `tests/index.html` im Browser oder `node tests/run.mjs` (CI).
Der GitHub-Actions-Workflow führt `node tests/run.mjs` **blockierend** aus.

## 7. Grenzen — was man nicht schließen darf

* Die Teilchenanzahl ist kein Molekülzählen; Geschwindigkeiten sind skaliert.
* Kompartimente sind ideal durchmischt (außer in der Kanal-Szene).
* Zellen sind Kugeln; reale Erythrozyen sind diskusförmig und haben ein anderes
  Oberflächen-Volumen-Verhältnis.
* `L_p`, `P_s`, `σ`, `K` und die Lyse-Schwelle sind Kalibrierungen, keine Messwerte.
  Sie bestimmen die **Zeit**, das Gleichgewicht folgt aus `ΔP = Σσ_jΔπ_j`.
* Das Außenmedium wird wahlweise als unendlicher Puffer behandelt; dann bleibt seine
  Konzentration konstant und Wasser „verschwindet“ im Bad.
* Keine elektrischen Effekte, keine Kanäle mit Selektivität, keine aktiven Transporte,
  keine Pufferchemie; die Wasserteilchen-Bewegung ist dekorativ und nicht temperaturabhängig.
