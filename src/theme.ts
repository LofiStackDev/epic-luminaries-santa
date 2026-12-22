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

let gpuName: string | null = null
/** The GPU's renderer string (cached). Empty when the browser hides it. */
export function gpu(): string {
  if (gpuName !== null) return gpuName
  gpuName = ''
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    if (gl && ext) gpuName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    /* no WebGL */
  }
  return gpuName
}

let tierCache: 'low' | 'mid' | 'high' | null = null
/**
 * Device tier for 3D quality. CPU cores say little about graphics, so this looks at the GPU:
 * software renderers and phones are low, integrated laptop GPUs (Intel, AMD "Radeon 7xxM",
 * Apple, mobile chips) are mid at most, and only discrete GPUs get high.
 */
export function deviceTier(): 'low' | 'mid' | 'high' {
  if (tierCache) return tierCache
  const name = gpu().toLowerCase()
  const q = new URLSearchParams(location.search).get('tier')
  if (q === 'low' || q === 'mid' || q === 'high') return (tierCache = q)
  const software = /swiftshader|llvmpipe|softpipe|basic render|microsoft basic/.test(name)
  const phone = window.innerWidth < 760 || matchMedia('(pointer: coarse)').matches
  const integrated = /intel|iris|uhd|radeon\(tm\) graphics|radeon \d{3,4}m|vega \d+|apple|mali|adreno|powervr|graphics$/.test(name) || name === ''
  const cores = navigator.hardwareConcurrency || 4
  if (software) tierCache = 'low'
  else if (phone) tierCache = cores >= 8 && !/mali|powervr/.test(name) ? 'mid' : 'low'
  else if (integrated) tierCache = 'mid'
  else tierCache = cores >= 6 ? 'high' : 'mid'
  return tierCache
}

/**
 * Pixel ratio for a full-screen WebGL canvas: the device ratio, capped, and lowered further on big
 * screens so each frame stays inside a pixel budget (a 2560px window on an integrated GPU renders
 * at ~70% and the browser scales it up, which is far cheaper than drawing 3.2M pixels).
 */
export function renderScale(tier: 'low' | 'mid' | 'high', cap: number, area = window.innerWidth * window.innerHeight): number {
  const budget = tier === 'high' ? 3.2e6 : tier === 'mid' ? 1.6e6 : 0.85e6
  return Math.max(0.5, Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / Math.max(1, area))))
}

/** Versions 3 and 4 open with the forest-to-cabin film; set by the inline script in index.html. */
export const INTRO: 'film' | 'cottage' =
  typeof document !== 'undefined' && document.documentElement.dataset.intro === 'film' ? 'film' : 'cottage'

/** Version 3 only (set by the inline script in each page): the teammate's Santa, film polish, teammate background. */
export const V3: boolean = typeof document !== 'undefined' && document.documentElement.dataset.v === '3'
