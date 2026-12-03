/**
 * Semantische Farbzuordnung. Jede Farbe hat eine feste Rolle und wird
 * zusätzlich durch Form, Muster oder Text unterscheidbar gemacht.
 */

export const PALETTE = {
  bg: '#0c151c',
  bgDeep: '#081016',
  panel: '#111f28',
  raised: '#172832',
  contour: '#2b4553',
  text: '#eaf3f6',
  muted: '#a4bac5',

  water: '#67d4cb',        // Wasser / Messakzent
  waterSoft: 'rgba(103, 212, 203, 0.55)',
  waterFaint: 'rgba(103, 212, 203, 0.16)',
  solute: '#efc16f',       // Solutteilchen (Gold)
  soluteSoft: 'rgba(239, 193, 111, 0.7)',
  gold: '#efc16f',         // Schwellen, Marker, Referenz
  violet: '#9b8cff',       // Sonderzustand: Lyse / irreversibel
  lipidHead: '#8fb6c6',
  lipidTail: '#3d5c6a',
  protein: '#cfe6ee',
  danger: '#f2857a'
};

export const FONTS = {
  ui: '500 13px "Segoe UI", system-ui, -apple-system, sans-serif',
  uiSmall: '500 11px "Segoe UI", system-ui, -apple-system, sans-serif',
  mono: '600 12px "Cascadia Mono", Consolas, Menlo, monospace',
  monoSmall: '500 11px "Cascadia Mono", Consolas, Menlo, monospace'
};
