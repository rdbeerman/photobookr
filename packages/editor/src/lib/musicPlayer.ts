/**
 * Looping background music with a volume control: a speaker button in the top
 * right with a vertical slider. Styles are in book.css.
 *
 * With a mouse (a fine pointer that can hover) the button mutes and unmutes
 * and the slider shows on hover. On touch screens the button opens the slider.
 *
 * Shared by the preview and the exported viewer. The viewer inlines this
 * function's source (see lib/viewer.ts), so it must stay self-contained: no
 * imports and no references to anything outside it except browser globals.
 *
 * Returns a function that stops the music and removes the control.
 */
export function mountMusicPlayer(parent: HTMLElement, src: string): () => void {
  const VOLUME_KEY = 'photobookr-volume'
  const MUTED_KEY = 'photobookr-muted'
  const DEFAULT_VOLUME = 0.6
  const desktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const SPEAKER = '<path d="M11 5 6 9H2v6h4l5 4V5z"/>'
  const WAVES = '<path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'
  const MUTED = '<path d="m22 9-6 6"/><path d="m16 9 6 6"/>'

  const audio = new Audio()
  audio.loop = true
  audio.preload = 'auto'
  audio.src = src

  let volume = DEFAULT_VOLUME
  let muted = false
  try {
    const saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '')
    if (saved >= 0 && saved <= 1) volume = saved
    muted = localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    // Storage can be blocked; the default volume is used
  }

  // iOS ignores audio.volume (it stays 1); a Web Audio gain node works there
  audio.volume = 0.5
  const needsGain = audio.volume !== 0.5
  let context: AudioContext | null = null
  let gain: GainNode | null = null

  const root = document.createElement('div')
  root.className = desktop ? 'music music-hover' : 'music'
  root.innerHTML =
    '<button type="button" class="music-toggle">' +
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
    // Muting keeps the volume, so unmuting goes back to it
    const level = muted ? 0 : volume
    if (gain) gain.gain.value = level
    else audio.volume = level
    const percent = Math.round(level * 100)
    slider.style.setProperty('--level', `${level * 100}%`)
    slider.setAttribute('aria-valuenow', String(percent))
    slider.setAttribute('aria-valuetext', `${percent}%`)
    icon.innerHTML = SPEAKER + (level > 0 ? WAVES : MUTED)
    const label = desktop ? (level > 0 ? 'Mute' : 'Unmute') : 'Volume'
    toggle.setAttribute('aria-label', label)
    toggle.title = label
  }

  function remember() {
    try {
      localStorage.setItem(VOLUME_KEY, String(volume))
      localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
    } catch {
      // Not remembered, which is fine
    }
  }

  function setVolume(value: number) {
    volume = Math.min(1, Math.max(0, value))
    muted = false
    applyVolume()
    remember()
  }

  function toggleMute() {
    if (muted || volume === 0) {
      muted = false
      if (volume === 0) volume = DEFAULT_VOLUME
    } else {
      muted = true
    }
    applyVolume()
    remember()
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
    if (!desktop) toggle.setAttribute('aria-expanded', String(open))
  }
  if (!desktop) toggle.setAttribute('aria-expanded', 'false')
  toggle.addEventListener('click', () => {
    if (desktop) toggleMute()
    else setOpen(!root.classList.contains('open'))
  })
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
    // With a mouse, focus would keep the slider showing after the pointer
    // leaves; keyboard users reach it with Tab
    if (!desktop) slider.focus()
    slider.setPointerCapture(e.pointerId)
    setVolume(volumeAt(e.clientY))
  })
  slider.addEventListener('pointermove', (e) => {
    if (slider.hasPointerCapture(e.pointerId)) setVolume(volumeAt(e.clientY))
  })
  root.addEventListener(
    'wheel',
    (e) => {
      // With a mouse the slider is showing whenever the pointer is over this
      if (!desktop && !root.classList.contains('open')) return
      e.preventDefault()
      e.stopPropagation()
      setVolume((muted ? 0 : volume) - e.deltaY * 0.002)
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
      setVolume((muted ? 0 : volume) + STEPS[e.key]!)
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
