/**
 * Looping background music with a volume control: a speaker button in the top
 * right that reveals a vertical slider. Styles are in book.css.
 *
 * Shared by the preview and the exported viewer. The viewer inlines this
 * function's source (see lib/viewer.ts), so it must stay self-contained: no
 * imports and no references to anything outside it except browser globals.
 *
 * Returns a function that stops the music and removes the control.
 */
export function mountMusicPlayer(parent: HTMLElement, src: string): () => void {
  const VOLUME_KEY = 'photobookr-volume'
  const SPEAKER = '<path d="M11 5 6 9H2v6h4l5 4V5z"/>'
  const WAVES = '<path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'
  const MUTED = '<path d="m22 9-6 6"/><path d="m16 9 6 6"/>'

  const audio = new Audio()
  audio.loop = true
  audio.preload = 'auto'
  audio.src = src

  let volume = 0.6
  try {
    const saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '')
    if (saved >= 0 && saved <= 1) volume = saved
  } catch {
    // Storage can be blocked; the default volume is used
  }

  // iOS ignores audio.volume (it stays 1); a Web Audio gain node works there
  audio.volume = 0.5
  const needsGain = audio.volume !== 0.5
  let context: AudioContext | null = null
  let gain: GainNode | null = null

  const root = document.createElement('div')
  root.className = 'music'
  root.innerHTML =
    '<button type="button" class="music-toggle" aria-label="Volume" title="Volume" aria-expanded="false">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"' +
    ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg></button>' +
    '<div class="music-panel"><div class="music-slider" role="slider" tabindex="0" aria-label="Volume"' +
    ' aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100">' +
    '<div class="music-fill"></div><div class="music-thumb"></div></div></div>'
  parent.appendChild(root)
  const toggle = root.querySelector('.music-toggle') as HTMLButtonElement
  const icon = toggle.querySelector('svg') as SVGSVGElement
  const slider = root.querySelector('.music-slider') as HTMLElement

  function applyVolume() {
    if (gain) gain.gain.value = volume
    else audio.volume = volume
    const percent = Math.round(volume * 100)
    slider.style.setProperty('--level', `${volume * 100}%`)
    slider.setAttribute('aria-valuenow', String(percent))
    slider.setAttribute('aria-valuetext', `${percent}%`)
    icon.innerHTML = SPEAKER + (volume > 0 ? WAVES : MUTED)
  }

  function setVolume(value: number) {
    volume = Math.min(1, Math.max(0, value))
    applyVolume()
    try {
      localStorage.setItem(VOLUME_KEY, String(volume))
    } catch {
      // Not remembered, which is fine
    }
  }

  // Browsers only allow sound once the visitor has interacted with the page,
  // so a blocked start is retried on the first tap, click or key press
  const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend']
  function play() {
    if (needsGain && !context && typeof AudioContext !== 'undefined') {
      context = new AudioContext()
      gain = context.createGain()
      context.createMediaElementSource(audio).connect(gain).connect(context.destination)
      applyVolume()
    }
    if (context && context.state !== 'running') context.resume().catch(() => {})
    audio.play().then(stopWaiting, () => {})
  }
  function stopWaiting() {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, play, true)
  }
  for (const type of UNLOCK_EVENTS) document.addEventListener(type, play, true)

  // Pause while the tab is in the background
  let resumeOnShow = false
  function onVisibilityChange() {
    if (document.hidden) {
      resumeOnShow = !audio.paused
      audio.pause()
    } else if (resumeOnShow) {
      play()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  function setOpen(open: boolean) {
    root.classList.toggle('open', open)
    toggle.setAttribute('aria-expanded', String(open))
  }
  toggle.addEventListener('click', () => setOpen(!root.classList.contains('open')))
  function onPointerOutside(e: PointerEvent) {
    if (!root.contains(e.target as Node)) setOpen(false)
  }
  document.addEventListener('pointerdown', onPointerOutside)

  // Slider: drag, wheel and keys
  function volumeAt(clientY: number) {
    const rect = slider.getBoundingClientRect()
    return (rect.bottom - clientY) / rect.height
  }
  slider.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    slider.focus()
    slider.setPointerCapture(e.pointerId)
    setVolume(volumeAt(e.clientY))
  })
  slider.addEventListener('pointermove', (e) => {
    if (slider.hasPointerCapture(e.pointerId)) setVolume(volumeAt(e.clientY))
  })
  root.addEventListener(
    'wheel',
    (e) => {
      if (!root.classList.contains('open')) return
      e.preventDefault()
      e.stopPropagation()
      setVolume(volume - e.deltaY * 0.002)
    },
    { passive: false }
  )
  const STEPS: Record<string, number> = {
    ArrowUp: 0.05,
    ArrowRight: 0.05,
    ArrowDown: -0.05,
    ArrowLeft: -0.05,
    PageUp: 0.2,
    PageDown: -0.2,
  }
  // Keys used here must not also turn the page or close the book
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!root.classList.contains('open')) return
      setOpen(false)
      toggle.focus()
    } else if (e.target === slider && e.key in STEPS) {
      setVolume(volume + STEPS[e.key]!)
    } else if (e.target === slider && (e.key === 'Home' || e.key === 'End')) {
      setVolume(e.key === 'Home' ? 0 : 1)
    } else {
      // Space and Enter still press the button
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.stopPropagation()
      return
    }
    e.preventDefault()
    e.stopPropagation()
  })

  applyVolume()
  play()

  return () => {
    stopWaiting()
    document.removeEventListener('visibilitychange', onVisibilityChange)
    document.removeEventListener('pointerdown', onPointerOutside)
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    context?.close().catch(() => {})
    root.remove()
  }
}
