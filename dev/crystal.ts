// Dev-only harness: /dev/crystal.html?theme=storybook|gilded&p=0.5&tier=low|mid|high&rm=1&anton=1&ui=0
import { PALETTES, detectTheme, deviceTier, prefersReducedMotion } from '../src/theme'
import { createCrystalRing } from '../src/scenes/crystal'

const q = new URLSearchParams(location.search)
const theme = detectTheme()
const palette = PALETTES[theme]
document.documentElement.dataset.theme = theme
document.body.style.background = palette.bg

if (q.get('anton') === '1') {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = 'https://fonts.googleapis.com/css2?family=Anton&display=swap'
  document.head.appendChild(link)
}

const tierQ = q.get('tier')
const tier = tierQ === 'low' || tierQ === 'mid' || tierQ === 'high' ? tierQ : deviceTier()
const reducedMotion = q.get('rm') === '1' || prefersReducedMotion()

const canvas = document.getElementById('c') as HTMLCanvasElement
const crystal = createCrystalRing(canvas, {
  palette,
  tier,
  reducedMotion,
  words: ['TALK WITH GREAT MINDS', 'READ THE HOLY BOOKS', 'KEEP THE VOICES YOU MISS'],
})

const slider = document.getElementById('p') as HTMLInputElement
const pv = document.getElementById('pv') as HTMLSpanElement
const set = (v: number) => {
  crystal.setProgress(v)
  slider.value = String(v)
  pv.textContent = v.toFixed(2)
}
set(Number(q.get('p') ?? 0) || 0)
slider.addEventListener('input', () => set(Number(slider.value)))
if (q.get('ui') === '0') (document.getElementById('ui') as HTMLElement).style.display = 'none'

window.addEventListener('pointermove', (e) => {
  crystal.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
})

declare global {
  interface Window { __crystal?: typeof crystal }
}
window.__crystal = crystal
console.info('[crystal harness]', { theme, tier, reducedMotion })
