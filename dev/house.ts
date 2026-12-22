// Dev-only harness for src/scenes/house.ts (not part of the build).
// Query: ?theme=storybook|gilded  ?state=inside|sky  ?tier=low|mid|high  ?rm=1 (reduced motion)  ?stats=1
import { PALETTES, detectTheme, deviceTier, prefersReducedMotion } from '../src/theme'
import gsap from 'gsap'
import { createHouseScene } from '../src/scenes/house'

const q = new URLSearchParams(location.search)
const theme = detectTheme()
const tierQ = q.get('tier')
const tier = tierQ === 'low' || tierQ === 'mid' || tierQ === 'high' ? tierQ : deviceTier()
const canvas = document.getElementById('c') as HTMLCanvasElement

const house = createHouseScene(canvas, {
  palette: PALETTES[theme],
  tier,
  reducedMotion: q.get('rm') === '1' || prefersReducedMotion(),
  onProgress: p => console.log('[house] progress', p.toFixed(2)),
})

// ?state=inside|sky fast-forwards the transitions (screenshot tools wait only ~2.5 s, and headless GL is slow)
const state = q.get('state')
const fast = (p: Promise<void>) => { gsap.globalTimeline.timeScale(30); return p.then(() => { gsap.globalTimeline.timeScale(1) }) }
if (state === 'inside') void fast(house.enter())
if (state === 'sky') void fast(house.enter().then(() => house.leave()))
// ?freeze=enter:1.3 or ?freeze=leave:1.6 -> run that transition and freeze the world at that time (inspection)
const fr = q.get('freeze')?.split(':')
if (fr) {
  const at = Number(fr[1]) || 1
  const go = () => { void (fr[0] === 'leave' ? house.enter().then(() => house.leave()) : house.enter()); gsap.delayedCall(at, () => gsap.globalTimeline.pause()) }
  if (fr[0] === 'leave') { gsap.globalTimeline.timeScale(30); void house.enter().then(() => { gsap.globalTimeline.timeScale(1); void house.leave(); gsap.delayedCall(at, () => gsap.globalTimeline.pause()) }) }
  else go()
}

document.getElementById('enter')?.addEventListener('click', () => void house.enter().then(() => console.log('[house] inside')))
document.getElementById('leave')?.addEventListener('click', () => void house.leave().then(() => console.log('[house] left')))
window.addEventListener('pointermove', e => house.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1))

if (q.get('stats') === '1') {
  const el = document.getElementById('stats') as HTMLElement
  el.style.display = 'block'
  let frames = 0, t0 = performance.now()
  const tick = () => {
    frames++
    const now = performance.now()
    if (now - t0 > 1000) {
      const s = (window as unknown as { __houseStats?: () => object }).__houseStats?.()
      el.textContent = `${Math.round((frames * 1000) / (now - t0))} fps  ${tier}\n${JSON.stringify(s)}`
      frames = 0; t0 = now
    }
    requestAnimationFrame(tick)
  }
  tick()
}
;(window as unknown as { __house: unknown }).__house = house
