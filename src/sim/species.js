/**
 * Stoffbibliothek für Diffusion und Osmose.
 *
 * Jede Größe trägt einen Status (siehe docs/MODELL.md):
 *  - "theorie"  : anerkannte Gleichung / Naturkonstante
 *  - "quelle"   : Literaturwert (Quelle angegeben)
 *  - "modell"   : begründete Abschätzung oder Kalibrierung
 *  - "darstellung": rein visuell
 *
 * Diffusionskoeffizienten in Wasser bei 25 °C, unendliche Verdünnung:
 * Ethanol, O₂ und CO₂ stammen aus der Tabellenübersicht „Example values“ in
 * en.wikipedia.org/wiki/Mass_diffusivity (dort mit Verweis auf Cussler,
 * „Diffusion: Mass Transfer in Fluid Systems“, 2. Aufl. 1997, ISBN 0-521-45078-0).
 * Für Saccharose, NaCl, KCl, Harnstoff und Albumin wird D bei 25 °C mit
 * Stokes–Einstein aus hydrodynamischen Radien abgeschätzt (status: "modell").
 */

import { stokesEinstein, T_REF } from './constants.js';

/** Hydrodynamische Radien in Meter (Modellannahmen, Standardgrößenordnung). */
export const RADII = {
  saccharose: 0.44e-9,
  natrium: 0.24e-9,
  chlorid: 0.22e-9,
  kalium: 0.25e-9,
  harnstoff: 0.30e-9,
  albumin: 3.5e-9
};

const D_ethanol_25 = 0.84e-5 * 1e-4; // cm²/s → m²/s  (Quelle)
const D_O2_25 = 2.10e-5 * 1e-4;      // cm²/s → m²/s  (Quelle)
const D_CO2_25 = 1.92e-5 * 1e-4;     // cm²/s → m²/s  (Quelle)

/** Nernst-artige effektive Diffusion eines 1:1-Elektrolyten aus Ionenwerten. */
function electrolyteD(rKat, rAni) {
  const d1 = stokesEinstein(rKat, T_REF);
  const d2 = stokesEinstein(rAni, T_REF);
  return (2 * d1 * d2) / (d1 + d2);
}

/**
 * Membranparameter (status: "modell"):
 *  sigma – Staverman-Reflexionskoeffizient (1 = vollständig wirksamer Osmol,
 *          0 = osmotisch wirkungslos, weil frei permeabel)
 *  Ps    – Permeabilität des Soluts durch die Biomembran in m/s
 * Größenordnungen sind didaktisch kalibriert und als Annahme ausgewiesen.
 */
export const SPECIES = [
  {
    key: 'saccharose',
    label: 'Saccharose',
    formula: 'C₁₂H₂₂O₁₁',
    kind: 'Non-Elektrolyt',
    nu: 1,
    phi: 1,
    D25: stokesEinstein(RADII.saccharose, T_REF),
    dStatus: 'modell',
    dNote: 'Stokes–Einstein mit r_h = 0,44 nm; literatureitliche Größenordnung ~5·10⁻¹⁰ m²/s',
    sigma: 1.0,
    Ps: 0,
    permeable: false,
    note: 'Für Lipid-Doppelschichten und Dialysemembranen praktisch undurchlässig → starker osmotischer Wirkstoff.'
  },
  {
    key: 'nacl',
    label: 'Natriumchlorid',
    formula: 'NaCl → Na⁺ + Cl⁻',
    kind: 'Elektrolyt',
    nu: 2,
    phi: 0.93,
    D25: electrolyteD(RADII.natrium, RADII.chlorid),
    dStatus: 'modell',
    dNote: 'Ionenradien 0,24/0,22 nm, Nernst-Kombination; messbare Größenordnung ~1,3·10⁻⁹ m²/s',
    sigma: 1.0,
    Ps: 1e-9,
    permeable: false,
    note: 'Ohne Ionenkanäle kaum permeabel; wirksamer Osmol in Physiologie (0,9 % NaCl ≈ isotonic).'
  },
  {
    key: 'kcl',
    label: 'Kaliumchlorid',
    formula: 'KCl → K⁺ + Cl⁻',
    kind: 'Elektrolyt',
    nu: 2,
    phi: 0.93,
    D25: electrolyteD(RADII.kalium, RADII.chlorid),
    dStatus: 'modell',
    dNote: 'Ionenradien 0,25/0,22 nm, Nernst-Kombination',
    sigma: 1.0,
    Ps: 1e-9,
    permeable: false,
    note: 'Zellinterner Hauptosmol-Typ; ohne Kanäle undurchlässig.'
  },
  {
    key: 'ethanol',
    label: 'Ethanol',
    formula: 'C₂H₅OH',
    kind: 'kleines, lipidlösliches Molekül',
    nu: 1,
    phi: 1,
    D25: D_ethanol_25,
    dStatus: 'quelle',
    dNote: '0,84·10⁻⁵ cm²/s bei 25 °C (Wikipedia „Mass diffusivity“, Tab. Cussler)',
    sigma: 0.15,
    Ps: 5e-6,
    permeable: true,
    note: 'Permeabel, osmotisch kaum wirksam → typischer „ineffektiver Osmol“-Fall.'
  },
  {
    key: 'harnstoff',
    label: 'Harnstoff',
    formula: 'CO(NH₂)₂',
    kind: 'kleines polares Molekül',
    nu: 1,
    phi: 1,
    D25: stokesEinstein(RADII.harnstoff, T_REF),
    dStatus: 'modell',
    dNote: 'Stokes–Einstein mit r_h = 0,30 nm',
    sigma: 0.6,
    Ps: 1e-6,
    permeable: true,
    note: 'Teilweise permeabel: osmotischer Effekt klingt über Zeit ab.'
  },
  {
    key: 'o2',
    label: 'Sauerstoff',
    formula: 'O₂',
    kind: 'Gas, unpolar',
    nu: 1,
    phi: 1,
    D25: D_O2_25,
    dStatus: 'quelle',
    dNote: '2,10·10⁻⁵ cm²/s bei 25 °C (Wikipedia „Mass diffusivity“, Tab. Cussler)',
    sigma: 0.0,
    Ps: 1e-4,
    permeable: true,
    note: 'Sehr schnell permeabel, kein osmotischer Druck (σ = 0).'
  },
  {
    key: 'co2',
    label: 'Kohlendioxid',
    formula: 'CO₂',
    kind: 'Gas, unpolar',
    nu: 1,
    phi: 1,
    D25: D_CO2_25,
    dStatus: 'quelle',
    dNote: '1,92·10⁻⁵ cm²/s bei 25 °C (Wikipedia „Mass diffusivity“, Tab. Cussler)',
    sigma: 0.0,
    Ps: 1e-4,
    permeable: true,
    note: 'Wie O₂: Austausch ohne Wasserverschiebung.'
  },
  {
    key: 'albumin',
    label: 'Albumin (Protein)',
    formula: 'CₓHᵧO_zNₛ (Großmolekül)',
    kind: 'Makromolekül',
    nu: 1,
    phi: 1,
    D25: stokesEinstein(RADII.albumin, T_REF),
    dStatus: 'modell',
    dNote: 'Stokes–Einstein mit r_h = 3,5 nm; Größenordnung kolloider Plasmaproteine',
    sigma: 1.0,
    Ps: 0,
    permeable: false,
    note: 'Undurchlässig → kolloidosmotischer (onkotischer) Druck in Blutgefäßen.'
  }
];

export function speciesByKey(key) {
  const found = SPECIES.find((s) => s.key === key);
  return found || SPECIES[0];
}

/** Effektive Osmolzahl pro Formeleinheit: ν · φ. */
export function osmoticFactor(species) {
  return species.nu * species.phi;
}
