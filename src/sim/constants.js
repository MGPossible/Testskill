/**
 * Konstanten, Einheiten und Formatierung.
 *
 * Status der Zahlenwerte (siehe docs/MODELL.md):
 *  - R, KB: CODATA-Naturkonstanten (theoretisch/standardisiert)
 *  - G: Standardgravitation (definiert)
 *  - RHO_WATER, V_W, ETA_REF: Stoffwerte Wasser bei 25 °C (Standardwerte)
 *  - viscosityWater(): empirischer Fit für die dynamische Viskosität von Wasser
 */

export const R = 8.314462618;        // J mol⁻¹ K⁻¹  (Gaskonstante)
export const KB = 1.380649e-23;      // J K⁻¹        (Boltzmann-Konstante, exakt)
export const G = 9.80665;            // m s⁻²        (Standardgravitation)
export const RHO_WATER = 997.0;      // kg m⁻³       (Wasser, 25 °C)
export const V_W = 1.807e-5;         // m³ mol⁻¹     (molares Volumen Wasser, 25 °C)
export const PATM = 101325;          // Pa           (Normaldruck)
export const T_REF = 298.15;         // K            (25 °C Referenztemperatur)

/**
 * Dynamische Viskosität von Wasser in Pa s.
 * Empirischer Vogel-artiger Fit:  η = 2,41499·10⁻⁵ · 10^(247,8/(T−140)).
 * Prüfpunkte: T = 298.15 K → 0,891 mPa·s, T = 273.15 K → 1,75 mPa·s,
 * T = 310.15 K (37 °C) → 0,694 mPa·s. Gültig etwa 0–100 °C.
 */
export function viscosityWater(T) {
  if (!Number.isFinite(T) || T <= 140) return 0.891e-3;
  const mu = 2.41499e-5 * Math.pow(10, 247.8 / (T - 140));
  return Number.isFinite(mu) && mu > 0 ? mu : 0.891e-3;
}

export const ETA_REF = viscosityWater(T_REF); // Pa s bei 25 °C (aus dem Fit)

/** Celsius → Kelvin */
export function c2K(tempC) {
  return tempC + 273.15;
}

/**
 * Stokes–Einstein: D = k_B T / (6 π η r).
 * r = hydrodynamischer Radius in m, T in K → D in m²/s.
 */
export function stokesEinstein(rHydro, T) {
  if (!(rHydro > 0)) return 0;
  return (KB * T) / (6 * Math.PI * viscosityWater(T) * rHydro);
}

/**
 * Temperaturabhängigkeit eines bei T_REF gemessenen Diffusionskoeffizienten.
 * Stokes–Einstein-Näherung: D·η/T = konstant.
 */
export function diffusionFromRef(D25, T) {
  return D25 * (T / T_REF) * (ETA_REF / viscosityWater(T));
}

/* ---------- Einheiten-Umrechnung (nur hier, nie in UI-Komponenten) ---------- */

export const m3_TO_fL = 1e18;    // Femtoliter (1 fL = 1 µm³ = 10⁻¹⁸ m³)
export const m3_TO_uL = 1e9;     // Mikroliter
export const m3_TO_mL = 1e6;     // Milliliter
export const m3_TO_L = 1e3;      // Liter
export const mol_TO_nmol = 1e9;  // Nanomol
export const Pa_TO_kPa = 1e-3;
export const Pa_TO_MPa = 1e-6;
export const m_TO_um = 1e6;

/**
 * Osmolarität: osmol m⁻³ und mOsm L⁻¹ sind zahlenmäßig identisch
 * (1 m³ = 1000 L, 1 osmol = 1000 mOsm).
 */
export const osmolPerM3To_mOsmPerL = (x) => x;

/* ---------- Ausgabeformatierung (de-DE) ---------- */

const cache = new Map();
function numberFormat(digits) {
  let f = cache.get(digits);
  if (!f) {
    f = new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
    cache.set(digits, f);
  }
  return f;
}

/** Feste Nachkommastellen, ungültige Werte als „—“. */
export function fmt(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return numberFormat(digits).format(value);
}

/** Automatische Genauigkeit für große/kleine Beträge. */
export function fmtAuto(value, maxDigits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const a = Math.abs(value);
  let digits = maxDigits;
  if (a >= 1000) digits = 0;
  else if (a >= 100) digits = 1;
  else if (a < 0.01 && a > 0) return sci(value);
  return numberFormat(digits).format(value);
}

const SUPER = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

/** Kleine Zahlen als Potenzschreibweise mit Unicode-Exponent. */
export function sci(value, digits = 2) {
  const s = value.toExponential(digits);
  const [mantissa, exp] = s.split('e');
  const expDigits = String(Math.abs(Number(exp))).split('').map((c) => SUPER[c] || c).join('');
  const sign = Number(exp) < 0 ? SUPER['-'] : '';
  return `${numberFormat(digits).format(Number(mantissa))}·10${sign}${expDigits}`;
}

/** Modellzeit in lesbarer Form (s / min / h). */
export function fmtDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const s = Math.max(0, seconds);
  if (s < 90) return `${fmt(s, s < 10 ? 2 : 1)} s`;
  if (s < 5400) return `${fmt(s / 60, 1)} min`;
  return `${fmt(s / 3600, 2)} h`;
}
