/**
 * Two art directions share one codebase:
 *  - "storybook": ink-drawn cottage on Christmas red (the teammate demo's palette), cream paper, holly green
 *  - "gilded":    Epic Luminaries' gold leaf on midnight, with one Christmas red
 * The theme comes from ?theme=, else the hostname ("storybook" in it), else gilded.
 * Each HTML page sets data-theme on <html> before first paint, so there is no flash.
 */
export type Theme = 'storybook' | 'gilded'

export function detectTheme(): Theme {
  if (typeof window === 'undefined') return 'gilded'
  const q = new URLSearchParams(window.location.search).get('theme')
  if (q === 'storybook' || q === 'gilded') return q
  return window.location.hostname.includes('storybook') ? 'storybook' : 'gilded'
}

export const THEME: Theme = detectTheme()

/** Colours for WebGL scenes (CSS tokens can't reach shaders). Hex strings. */
export type Palette = {
  /** page background behind the canvas */
  bg: string
  /** fog / far sky */
  fog: string
  /** line work (edges of the house, trees, crystals' rim) */
  line: string
  /** faint fill of solid faces so lines read as volumes */
  fill: string
  /** warm window / fire / interior light */
  glow: string
  /** snow particles */
  snow: string
  /** the one festive accent (wax seal red) */
  accent: string
  /** metallic highlight (gold) */
  gold: string
  /** ice crystals body tint */
  ice: string
  /** big curved text colour in the crystal ring */
  ringText: string
  /** Santa voice orb */
  orb: { core: string; hi: string; mid: string; deep: string; rim: string; accent: string; particle: string; bars: string }
}

export const PALETTES: Record<Theme, Palette> = {
  storybook: {
    bg: '#7e0c18',
    fog: '#940f1f',
    line: '#fff1df',
    fill: '#8c0f1d',
    glow: '#ffd98a',
    snow: '#fffaf2',
    accent: '#1d6b45',
    gold: '#f2c14e',
    ice: '#fff3e8',
    ringText: '#fff1df',
    orb: { core: '#fff6e6', hi: '#ffd98a', mid: '#e3283c', deep: '#3a0408', rim: '#ffd76a', accent: '#fff1df', particle: '#fff3dc', bars: '#ffd76a' },
  },
  gilded: {
    bg: '#05050a',
    fog: '#0b0a10',
    line: '#d4a84b',
    fill: '#0d0b10',
    glow: '#ffcf7a',
    snow: '#f5ecd6',
    accent: '#c62f36',
    gold: '#f0d48a',
    ice: '#f3e6c4',
    ringText: '#d4a84b',
    orb: { core: '#fff1dc', hi: '#ffd29a', mid: '#cf2f36', deep: '#240407', rim: '#e7b65a', accent: '#f0d48a', particle: '#f0d48a', bars: '#f0d48a' },
  },
}

export const GL: Palette = PALETTES[THEME]

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Rough device tier so scenes can scale particle counts, DPR and post-processing. */
export function deviceTier(): 'low' | 'mid' | 'high' {
  const w = window.innerWidth
  const cores = navigator.hardwareConcurrency || 4
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  if (w < 700 || cores <= 4 || mem <= 2) return w < 700 && cores > 6 ? 'mid' : 'low'
  return cores >= 8 ? 'high' : 'mid'
}

/** Versions 3 and 4 open with the forest-to-cabin film; set by the inline script in index.html. */
export const INTRO: 'film' | 'cottage' =
  typeof document !== 'undefined' && document.documentElement.dataset.intro === 'film' ? 'film' : 'cottage'
