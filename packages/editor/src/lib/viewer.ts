import type { Project, Spread } from '@/types'
import bookCss from '../book.css?raw'
import { hasCustomColors } from './bookTheme'
import { PAGE_HEIGHT, PAGE_WIDTH, cropStyle, layoutPage, spreadRatio } from './layout'
import { mountMusicPlayer } from './musicPlayer'
import { mountWheelPager } from './wheelPager'

/** Where the export puts the book's music */
export const MUSIC_PATH = 'audio/music.mp3'

/** Where the export puts Swiper, so the book needs no CDN (see lib/viewerAssets.ts) */
export const SWIPER_JS_PATH = 'lib/swiper-bundle.min.js'
export const SWIPER_CSS_PATH = 'lib/swiper-bundle.min.css'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** Photo boxes for every spread that has photos, as percentages of the spread. */
function buildSlides(project: Project, spreads: Spread[]) {
  return spreads
    .filter((spread) => spread.pages.some((page) => page.images.length > 0))
    .map((spread) => ({
      ratio: spreadRatio(spread),
      photos: spread.pages.flatMap((page, pageIndex) =>
        layoutPage(page, project.images).items.map(({ placement, left, top, width, height }) => {
          const crop = cropStyle(placement.crop)
          return {
            src: `images/optimized/${placement.imageId}.jpg`,
            box: `left:${(pageIndex * 100 + left) / spread.pages.length}%;top:${top}%;`
              + `width:${width / spread.pages.length}%;height:${height}%`,
            crop: `object-position:${crop.objectPosition};transform-origin:${crop.transformOrigin}`
              + (crop.transform ? `;transform:${crop.transform}` : ''),
          }
        })
      ),
    }))
}

/**
 * Standalone viewer HTML. Photo geometry is computed here with the same code
 * the editor uses, so the page only has to draw it.
 */
export function generateViewerHtml(project: Project): string {
  // Escaping "<" keeps the data from ever closing the script tag
  const isCover = (spread: Spread) => spread.type === 'cover'
  const slidesJson = JSON.stringify(
    buildSlides(project, project.spreads.filter((s) => !isCover(s)))
  ).replace(/</g, '\\u003c')
  // The title page's optional photo
  const coverPhotos = buildSlides(project, project.spreads.filter(isCover))[0]?.photos ?? []
  const titlePhoto = coverPhotos.length
    ? `<div class="title-photo">${coverPhotos
        .map((p) => `<div class="crop-wrapper" style="${p.box}"><img src="${p.src}" alt="" style="${p.crop}"></div>`)
        .join('')}</div>`
    : ''
  const { title, subtitle, authors } = project.meta
  const { background, foreground } = project.theme
  const bodyAttrs = hasCustomColors(project.theme)
    ? ` class="book-custom" style="--book-bg: ${background}; --book-fg: ${foreground}"`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="${SWIPER_CSS_PATH}">
    <style>
${bookCss}
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        html {
            height: 100%;
        }

        body {
            min-height: 100%;
            background: var(--book-bg);
            color: var(--book-fg);
            font-family: ${project.theme.fontFamily};
        }

        .swiper {
            width: 100%;
            height: 100%;
        }

        .swiper-slide {
            display: flex;
            justify-content: center;
            align-items: center;
            padding: 5vh 4vw;
            overflow: hidden;
        }

        .slide-header {
            flex-direction: column;
            border-bottom: 1px solid var(--book-line);
            text-align: center;
            font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif;
        }

        .title-photo {
            position: relative;
            height: 55%;
            aspect-ratio: ${PAGE_WIDTH} / ${PAGE_HEIGHT};
            flex-shrink: 0;
            margin-bottom: 1.5rem;
        }

        .slide-footer {
            border-top: 1px solid var(--book-line);
            color: var(--book-faint);
            font-size: 0.75rem;
            letter-spacing: 0.2em;
        }

        h1 {
            font-size: 4rem;
            font-weight: 300;
            letter-spacing: 0.5em;
            margin-left: 0.5em;
        }

        .subtitle {
            font-size: 0.875rem;
            font-weight: 300;
            letter-spacing: 0.15em;
            color: var(--book-secondary);
            margin-top: 1.5rem;
        }

        .scroll-hint {
            position: absolute;
            bottom: 3rem;
            font-size: 0.75rem;
            letter-spacing: 0.2em;
            color: var(--book-faint);
            text-transform: uppercase;
        }

        .photo-slide {
            padding: 0;
        }

        /* As large as fits; page margins are part of the spread */
        .spread {
            position: relative;
            flex-shrink: 0;
            width: min(98vw, calc(var(--slide-h, 100vh) * 0.96 * var(--ratio)));
            aspect-ratio: var(--ratio);
        }

        .crop-wrapper {
            position: absolute;
            overflow: hidden;
        }

        .crop-wrapper img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
        }

        /* Rotate prompt for mobile portrait */
        .rotate-prompt {
            display: none;
            position: fixed;
            inset: 0;
            background: var(--book-bg);
            z-index: 1000;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            text-align: center;
            padding: 2rem;
        }

        .rotate-prompt svg {
            width: 64px;
            height: 64px;
            margin-bottom: 2rem;
            animation: rotate-hint 2s ease-in-out infinite;
        }

        @keyframes rotate-hint {
            0%, 100% { transform: rotate(0deg); }
            50% { transform: rotate(90deg); }
        }

        .rotate-prompt p {
            font-size: 1rem;
            color: var(--book-secondary);
            letter-spacing: 0.1em;
        }

        @media (max-width: 900px) and (orientation: portrait) {
            .rotate-prompt {
                display: flex;
            }

            .swiper, .progress, .page-number {
                display: none;
            }
        }

        /* Mobile landscape adjustments */
        @media (max-height: 500px) {
            h1 {
                font-size: 2rem;
                letter-spacing: 0.3em;
                margin-left: 0.3em;
            }

            .subtitle {
                font-size: 0.7rem;
                margin-top: 0.75rem;
            }

            .scroll-hint {
                font-size: 0.6rem;
                bottom: 1.5rem;
            }

            .swiper-slide {
                padding: 5vh 2vw;
            }

            .page-number {
                bottom: 0.5rem;
                right: 0.5rem;
                font-size: 0.6rem;
            }
        }

        .progress {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            height: 2px;
            background: var(--book-fg);
            width: 0%;
            z-index: 100;
            opacity: 0;
            transition: width 0.1s, opacity 0.4s ease;
        }

        .progress.visible {
            opacity: 1;
        }

        .page-number {
            position: fixed;
            bottom: 2rem;
            right: 2rem;
            font-size: 0.75rem;
            color: var(--book-faint);
            letter-spacing: 0.1em;
            z-index: 50;
            pointer-events: none;
            transition: opacity 0.2s ease;
        }

        html.lightbox-open .page-number,
        html.lightbox-open .progress {
            opacity: 0;
        }

        @media (hover: hover) and (pointer: fine) {
            html, body {
                height: 100dvh;
                overflow: hidden;
            }

            .scroll-hint .hint-touch,
            .lightbox-hint .hint-touch {
                display: none;
            }

            .lightbox-open body {
                overflow: hidden;
            }
        }

        @media not all and (hover: hover) and (pointer: fine) {
            .scroll-hint .hint-desktop,
            .lightbox-hint .hint-desktop {
                display: none;
            }
        }

        .lightbox {
            position: fixed;
            inset: 0;
            z-index: 2000;
            pointer-events: none;
        }

        .lightbox.open {
            pointer-events: auto;
            cursor: zoom-out;
            touch-action: none;
        }

        .lightbox.open.zoomed {
            cursor: grab;
        }

        .lightbox.open.zoomed.dragging {
            cursor: grabbing;
        }

        .lightbox-backdrop {
            position: absolute;
            inset: 0;
            background: var(--book-veil);
            -webkit-backdrop-filter: blur(18px) saturate(1.05);
            backdrop-filter: blur(18px) saturate(1.05);
            opacity: 0;
            transition: opacity 340ms ease;
        }

        .lightbox.open .lightbox-backdrop {
            opacity: 1;
        }

        .lightbox-frame {
            position: absolute;
            visibility: hidden;
            overflow: hidden;
            background: var(--book-bg);
            box-shadow: var(--book-shadow);
            transform-origin: 0 0;
            will-change: transform;
        }

        .lightbox.open .lightbox-frame {
            visibility: visible;
        }

        .lightbox-frame img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: contain;
            transform-origin: center;
            -webkit-user-drag: none;
        }

        .lightbox-ui {
            position: absolute;
            color: var(--book-faint);
            font-size: 0.6875rem;
            font-family: inherit;
            letter-spacing: 0.2em;
            text-transform: uppercase;
            user-select: none;
            -webkit-user-select: none;
            -webkit-tap-highlight-color: transparent;
            opacity: 0;
            pointer-events: none;
            transition: opacity 200ms ease;
        }

        .lightbox.open .lightbox-ui {
            opacity: 1;
            pointer-events: auto;
            transition-delay: 160ms;
        }

        .lightbox-close {
            top: calc(3vh + env(safe-area-inset-top, 0px));
            right: calc(3vw + env(safe-area-inset-right, 0px));
            padding: 0.5rem;
            background: none;
            border: 0;
            cursor: pointer;
        }

        .lightbox-close:hover {
            color: var(--book-fg);
        }

        .lightbox:focus {
            outline: none;
        }

        .lightbox-hint {
            bottom: calc(3vh + env(safe-area-inset-bottom, 0px));
            left: 50%;
            transform: translateX(-50%);
            white-space: nowrap;
        }

        @media (max-height: 500px) {
            .lightbox-ui {
                font-size: 0.5625rem;
            }

            .lightbox-close {
                top: 1.5vh;
                right: 2vw;
            }

            .lightbox-hint {
                bottom: 1.5vh;
            }
        }

        .swiper-slide img {
            cursor: zoom-in;
            -webkit-tap-highlight-color: transparent;
        }

        @media not all and (hover: hover) and (pointer: fine) {
            html {
                scroll-snap-type: y mandatory;
                overscroll-behavior-y: none;
            }

            .swiper {
                height: auto;
                overflow: visible;
            }

            .swiper-wrapper {
                display: block;
                transform: none !important;
            }

            .swiper-slide {
                position: relative;
                height: var(--slide-h, 100svh);
                scroll-snap-align: start;
                padding: 3svh 2vw;
            }

            .swiper-slide.photo-slide {
                padding: 0;
            }
        }
    </style>
</head>
<body${bodyAttrs}>
    <div class="rotate-prompt">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="4" y="2" width="16" height="20" rx="2" />
            <line x1="12" y1="18" x2="12" y2="18.01" stroke-width="2" stroke-linecap="round" />
        </svg>
        <p>Rotate your device to landscape</p>
    </div>

    <div class="progress" id="progress"></div>

    <div class="swiper" id="photobook">
        <div class="swiper-wrapper" id="slides"></div>
    </div>

    <div class="page-number" id="pageNumber"></div>

    <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Photo" aria-hidden="true" tabindex="-1">
        <div class="lightbox-backdrop"></div>
        <figure class="lightbox-frame" id="lightboxFrame">
            <img id="lightboxImg" alt="" draggable="false">
        </figure>
        <button class="lightbox-ui lightbox-close" id="lightboxClose" type="button">&#10005; Close</button>
        <div class="lightbox-ui lightbox-hint">
            <span class="hint-touch">Tap or swipe to close</span>
            <span class="hint-desktop">&larr; &rarr; to browse &middot; Esc to close</span>
        </div>
    </div>

    <script src="${SWIPER_JS_PATH}"></script>
    <script>
        const slides = ${slidesJson};
        let swiper = null;

        function init() {
            renderSlides();
            initSwiper();
        }

        function retryBrokenImages(slide) {
            slide.querySelectorAll('img').forEach(img => {
                if (img.complete && img.naturalWidth === 0) {
                    const src = img.getAttribute('src');
                    img.removeAttribute('src');
                    img.setAttribute('src', src);
                }
            });
        }

        document.addEventListener('error', (e) => {
            const img = e.target;
            if (img.tagName !== 'IMG') return;
            const tries = +(img.dataset.tries || 0);
            if (tries >= 3) return;
            img.dataset.tries = tries + 1;
            setTimeout(() => {
                const src = img.getAttribute('src');
                img.removeAttribute('src');
                img.setAttribute('src', src);
            }, 300 * (tries + 1));
        }, true);

        function renderSlides() {
            const container = document.getElementById('slides');
            let html = '';

            // Header slide
            html += \`
                <div class="swiper-slide slide-header">
                    ${titlePhoto}
                    ${title ? `<h1>${escapeHtml(title.toUpperCase())}</h1>` : ''}
                    ${subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : ''}
                    ${authors ? `<p class="subtitle" style="margin-top: 0.75rem">${escapeHtml(authors)}</p>` : ''}
                    ${project.meta.scrollHint !== false ? '<div class="scroll-hint"><span class="hint-touch">Swipe to explore</span><span class="hint-desktop">Scroll to explore</span></div>' : ''}
                </div>
            \`;

            slides.forEach((slide) => {
                html += \`
                    <div class="swiper-slide photo-slide">
                        <div class="spread" style="--ratio: \${slide.ratio}">
                            \${slide.photos.map(p => \`
                                <div class="crop-wrapper" style="\${p.box}">
                                    <img src="\${p.src}" alt="" loading="lazy" style="\${p.crop}">
                                </div>
                            \`).join('')}
                        </div>
                    </div>
                \`;
            });

            ${project.meta.endPage !== false ? `// Footer slide
            html += '<div class="swiper-slide slide-footer"><span>End</span></div>';` : ''}

            container.innerHTML = html;
        }

        function initSwiper() {
            const totalSlides = slides.length;
            const progressBar = document.getElementById('progress');
            const pageNumber = document.getElementById('pageNumber');

            let progressHideTimer = null;

            function updateUI(index, slideCount) {
                const progress = (index / (slideCount - 1)) * 100;
                progressBar.style.width = \`\${progress}%\`;

                progressBar.classList.add('visible');
                clearTimeout(progressHideTimer);
                progressHideTimer = setTimeout(() => {
                    progressBar.classList.remove('visible');
                }, 1500);

                if (index === 0 || index > totalSlides) {
                    pageNumber.textContent = '';
                } else {
                    pageNumber.textContent = \`\${index} / \${totalSlides}\`;
                }
            }

            const isDesktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
            if (!isDesktop) {
                const slideEls = Array.from(document.querySelectorAll('.swiper-slide'));
                const observer = new IntersectionObserver((entries) => {
                    entries.forEach(entry => {
                        if (entry.isIntersecting) {
                            updateUI(slideEls.indexOf(entry.target), slideEls.length);
                            retryBrokenImages(entry.target);
                        }
                    });
                }, { threshold: 0.55 });
                slideEls.forEach(slide => observer.observe(slide));
                updateUI(0, slideEls.length);

                let touching = false;
                document.addEventListener('touchstart', () => { touching = true; }, { passive: true });
                document.addEventListener('touchend', () => {
                    touching = false;
                    scheduleSettle();
                }, { passive: true });

                const rootStyle = document.documentElement.style;
                const currentSlideH = () => slideEls[1] ? slideEls[1].offsetTop - slideEls[0].offsetTop : window.innerHeight;
                const setLockedHeight = h => rootStyle.setProperty('--slide-h', h + 'px');
                setLockedHeight(window.innerHeight);

                function settle() {
                    if (touching) return;
                    if (lbPhase !== 'closed') return;
                    const h = currentSlideH();
                    if (!h) return;
                    const idx = Math.round(window.scrollY / h);
                    const vh = window.innerHeight;
                    if (Math.abs(vh - h) > 1) {
                        setLockedHeight(vh);
                        requestAnimationFrame(() => {
                            window.scrollTo(0, idx * vh);
                        });
                        return;
                    }
                    const target = idx * h;
                    if (Math.abs(window.scrollY - target) > 4) {
                        window.scrollTo({ top: target, behavior: 'smooth' });
                    }
                }
                function scheduleSettle() {
                    settleTimers.forEach(clearTimeout);
                    settleTimers = [150, 450, 800].map(d => setTimeout(settle, d));
                }
                let settleTimers = [];

                window.addEventListener('scroll', scheduleSettle, { passive: true });
                window.addEventListener('resize', scheduleSettle);
                if (window.visualViewport) {
                    window.visualViewport.addEventListener('resize', scheduleSettle);
                    window.visualViewport.addEventListener('scroll', scheduleSettle);
                }
                return;
            }

            swiper = new Swiper('#photobook', {
                direction: 'vertical',
                keyboard: true,
                speed: 600,
                on: {
                    slideChange: function() {
                        updateUI(this.activeIndex, this.slides.length);
                        retryBrokenImages(this.slides[this.activeIndex]);
                    }
                }
            });

            (${mountWheelPager.toString()})(swiper.el, (direction) => {
                if (lbPhase !== 'closed') return false;
                const from = swiper.activeIndex;
                if (direction > 0) swiper.slideNext(); else swiper.slidePrev();
                return swiper.activeIndex !== from;
            }, 600);
        }

        /* -------------------- Lightbox -------------------- */

        const lightbox = document.getElementById('lightbox');
        const lbFrame = document.getElementById('lightboxFrame');
        const lbImg = document.getElementById('lightboxImg');
        const lbBackdrop = lightbox.querySelector('.lightbox-backdrop');

        const LB_EASE = 'cubic-bezier(.22, .8, .28, 1)';
        const LB_OPEN_MS = 420;
        const LB_CLOSE_MS = 340;
        const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        let lbPhase = 'closed';
        let lbSource = null;
        let lbFinal = null;
        let lbReturnFocus = null;

        const TAP_TOLERANCE = 12;
        let pressX = null, pressY = null, lbIgnoreClick = false;

        function notePress(x, y) {
            pressX = x;
            pressY = y;
            lbIgnoreClick = false;
        }

        function draggedSincePress(e) {
            const moved = pressX !== null &&
                Math.hypot(e.clientX - pressX, e.clientY - pressY) > TAP_TOLERANCE;
            pressX = pressY = null;
            return moved;
        }

        document.addEventListener('pointerdown', (e) => notePress(e.clientX, e.clientY), { passive: true });
        document.addEventListener('touchstart', (e) => {
            const t = e.touches[0];
            if (t) notePress(t.clientX, t.clientY);
        }, { passive: true });

        document.getElementById('slides').addEventListener('click', (e) => {
            const img = e.target.closest('img');
            if (!img || lbPhase !== 'closed') return;
            if (draggedSincePress(e)) return;
            openLightbox(img);
        });

        function sourceRect(img) {
            const r = img.getBoundingClientRect();
            let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
            const clip = img.closest('.crop-wrapper');
            if (clip) {
                const c = clip.getBoundingClientRect();
                left = Math.max(left, c.left);
                top = Math.max(top, c.top);
                right = Math.min(right, c.right);
                bottom = Math.min(bottom, c.bottom);
            }
            return { left, top, width: right - left, height: bottom - top };
        }

        const safeProbe = document.createElement('div');
        safeProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;'
            + 'padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);'
            + 'padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);';
        document.head.appendChild(safeProbe);

        function safeInsets() {
            const cs = getComputedStyle(safeProbe);
            return {
                top: parseFloat(cs.paddingTop) || 0,
                right: parseFloat(cs.paddingRight) || 0,
                bottom: parseFloat(cs.paddingBottom) || 0,
                left: parseFloat(cs.paddingLeft) || 0
            };
        }

        function targetRect(ratio) {
            const safe = safeInsets();
            const pad = Math.round(Math.min(innerWidth, innerHeight) * 0.05);
            const availW = innerWidth - pad * 2 - safe.left - safe.right;
            const availH = innerHeight - pad * 2 - safe.top - safe.bottom;
            let width = Math.min(availW, availH * ratio);
            let height = width / ratio;
            if (height > availH) {
                height = availH;
                width = height * ratio;
            }
            return {
                left: safe.left + pad + (availW - width) / 2,
                top: safe.top + pad + (availH - height) / 2,
                width,
                height
            };
        }

        function flipTransform(rect) {
            const sx = rect.width / lbFinal.width;
            const sy = rect.height / lbFinal.height;
            const dx = rect.left - lbFinal.left;
            const dy = rect.top - lbFinal.top;
            return \`translate(\${dx}px, \${dy}px) scale(\${sx}, \${sy})\`;
        }

        const REST_TRANSFORM = 'translate(0px, 0px) scale(1, 1)';

        function setTransform(tf, ms) {
            lbFrame.style.transition = ms ? \`transform \${ms}ms \${LB_EASE}\` : 'none';
            lbFrame.style.transform = tf;
        }

        function afterFrame(ms, done) {
            let finished = false;
            const finish = (e) => {
                if (e && (e.target !== lbFrame || e.propertyName !== 'transform')) return;
                if (finished) return;
                finished = true;
                lbFrame.removeEventListener('transitionend', finish);
                clearTimeout(timer);
                done();
            };
            lbFrame.addEventListener('transitionend', finish);
            const timer = setTimeout(finish, ms + 150);
        }

        function lockBookBehind(on) {
            document.documentElement.classList.toggle('lightbox-open', on);
            lightbox.setAttribute('aria-hidden', on ? 'false' : 'true');
            if (swiper && swiper.keyboard) {
                if (on) swiper.keyboard.disable(); else swiper.keyboard.enable();
            }
        }

        // Sizes the lightbox frame and image for a photo of the book
        function fitLightboxTo(img) {
            const cropWrapper = img.closest('.crop-wrapper');
            let ratio, isCropped = false;

            if (cropWrapper) {
                const wrapperRect = cropWrapper.getBoundingClientRect();
                ratio = wrapperRect.width / Math.max(1, wrapperRect.height);
                isCropped = true;
            } else {
                ratio = img.naturalWidth && img.naturalHeight
                    ? img.naturalWidth / img.naturalHeight
                    : (img.clientWidth / Math.max(1, img.clientHeight)) || 1;
            }

            lbSource = img;
            lbFinal = targetRect(ratio);

            lbImg.src = img.currentSrc || img.src;
            lbFrame.style.left = lbFinal.left + 'px';
            lbFrame.style.top = lbFinal.top + 'px';
            lbFrame.style.width = lbFinal.width + 'px';
            lbFrame.style.height = lbFinal.height + 'px';

            if (isCropped) {
                lbImg.style.objectFit = 'cover';
                lbImg.style.objectPosition = getComputedStyle(img).objectPosition || 'center';
                lbImg.style.transform = getComputedStyle(img).transform;
                lbImg.style.transformOrigin = img.style.transformOrigin;
            } else {
                lbImg.style.objectFit = 'contain';
                lbImg.style.objectPosition = '';
                lbImg.style.transform = '';
            }
        }

        function openLightbox(img) {
            fitLightboxTo(img);
            lbBackdrop.style.opacity = '';
            lightbox.classList.add('open');
            lockBookBehind(true);

            const from = sourceRect(img);
            lbPhase = 'opening';
            if (REDUCED_MOTION || from.width < 4 || from.height < 4) {
                setTransform(REST_TRANSFORM, 0);
            } else {
                setTransform(flipTransform(from), 0);
                void lbFrame.offsetWidth;
                requestAnimationFrame(() => setTransform(REST_TRANSFORM, LB_OPEN_MS));
            }
            lbImg.decode().catch(() => {});
            afterFrame(LB_OPEN_MS, () => { if (lbPhase === 'opening') lbPhase = 'open'; });
            lbReturnFocus = document.activeElement;
            lightbox.focus({ preventScroll: true });
        }

        function closeLightbox() {
            if (lbPhase === 'closed' || lbPhase === 'closing') return;
            lbPhase = 'closing';

            let to = lbSource && lbSource.isConnected ? sourceRect(lbSource) : null;
            if (!to || to.width < 4 || to.height < 4 ||
                to.right < 0 || to.bottom < 0 ||
                to.left > innerWidth || to.top > innerHeight) {
                const w = lbFinal.width * 0.4, h = lbFinal.height * 0.4;
                to = {
                    left: lbFinal.left + (lbFinal.width - w) / 2,
                    top: lbFinal.top + (lbFinal.height - h) / 2,
                    width: w,
                    height: h
                };
            }

            const ms = REDUCED_MOTION ? 0 : LB_CLOSE_MS;
            lbBackdrop.style.opacity = '0';
            setTransform(flipTransform(to), ms);

            afterFrame(ms, () => {
                lightbox.classList.remove('open');
                lockBookBehind(false);
                lbFrame.style.transition = 'none';
                lbFrame.style.transform = '';
                lbImg.removeAttribute('src');
                lbImg.style.objectFit = '';
                lbImg.style.objectPosition = '';
                lbImg.style.transform = '';
                lbImg.style.transition = '';
                lbImg.style.transformOrigin = '';
                zoomScale = 1;
                zoomPanX = 0;
                zoomPanY = 0;
                lbPhase = 'closed';
                if (lbReturnFocus && lbReturnFocus.focus) lbReturnFocus.focus({ preventScroll: true });
                lbReturnFocus = null;
            });
        }

        // Shows the previous (-1) or next (+1) photo of the book in the open lightbox
        function stepLightbox(direction) {
            if (lbPhase !== 'open' && lbPhase !== 'opening') return;
            const photos = Array.from(document.querySelectorAll('#slides .crop-wrapper img'));
            const index = photos.indexOf(lbSource);
            const next = index < 0 ? null : photos[index + direction];
            if (!next) return;

            // Turn the book behind to the photo's page, so closing returns to it
            const slide = next.closest('.swiper-slide');
            if (swiper) {
                const slideIndex = swiper.slides.indexOf(slide);
                if (slideIndex >= 0 && slideIndex !== swiper.activeIndex) swiper.slideTo(slideIndex, 0);
            } else if (slide) {
                window.scrollTo(0, slide.offsetTop);
            }

            resetZoom();
            lbImg.style.transformOrigin = '';
            fitLightboxTo(next);
            lbBackdrop.style.opacity = '';
            setTransform(REST_TRANSFORM, 0);
            lbPhase = 'open';
            lbImg.decode().catch(() => {});
        }

        window.addEventListener('resize', () => {
            if (lbPhase === 'closed') return;
            const ratio = lbFinal.width / lbFinal.height;
            lbFinal = targetRect(ratio);
            lbFrame.style.left = lbFinal.left + 'px';
            lbFrame.style.top = lbFinal.top + 'px';
            lbFrame.style.width = lbFinal.width + 'px';
            lbFrame.style.height = lbFinal.height + 'px';
        });

        lightbox.addEventListener('click', (e) => {
            if (lbIgnoreClick) {
                lbIgnoreClick = false;
                return;
            }
            if (draggedSincePress(e)) return;
            closeLightbox();
        });

        document.addEventListener('keydown', (e) => {
            if (lbPhase === 'closed') return;
            if (e.key === 'Escape' || e.key === 'ArrowUp') {
                e.preventDefault();
                closeLightbox();
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                stepLightbox(e.key === 'ArrowLeft' ? -1 : 1);
            } else if (['ArrowDown', ' ', 'Home', 'End'].includes(e.key)) {
                e.preventDefault();
            }
        });

        let dragging = false, dragX = 0, dragY = 0, lastX = 0, lastY = 0, lastT = 0, speed = 0;
        let zoomScale = 1, zoomPanX = 0, zoomPanY = 0;
        let pinching = false, pinchStartDist = 0, pinchStartScale = 1;
        let pinchCenterX = 0, pinchCenterY = 0;
        let lastTapTime = 0;

        function pinchDist(touches) {
            const dx = touches[0].clientX - touches[1].clientX;
            const dy = touches[0].clientY - touches[1].clientY;
            return Math.hypot(dx, dy);
        }

        function pinchCenter(touches) {
            return {
                x: (touches[0].clientX + touches[1].clientX) / 2,
                y: (touches[0].clientY + touches[1].clientY) / 2
            };
        }

        function applyZoom() {
            lbImg.style.transformOrigin = 'center';
            lbImg.style.transform = \`translate(\${zoomPanX}px, \${zoomPanY}px) scale(\${zoomScale})\`;
            lightbox.classList.toggle('zoomed', zoomScale > 1);
        }

        function resetZoom(animate = false) {
            zoomScale = 1;
            zoomPanX = 0;
            zoomPanY = 0;
            lightbox.classList.remove('zoomed');
            if (animate) {
                lbImg.style.transition = \`transform 200ms \${LB_EASE}\`;
                lbImg.style.transform = '';
                setTimeout(() => { lbImg.style.transition = ''; }, 200);
            } else {
                lbImg.style.transition = '';
                lbImg.style.transform = '';
            }
        }

        function constrainPan() {
            if (zoomScale <= 1) {
                zoomPanX = 0;
                zoomPanY = 0;
                return;
            }
            const frameW = lbFinal.width;
            const frameH = lbFinal.height;
            const maxPanX = (frameW * (zoomScale - 1)) / 2;
            const maxPanY = (frameH * (zoomScale - 1)) / 2;
            zoomPanX = Math.max(-maxPanX, Math.min(maxPanX, zoomPanX));
            zoomPanY = Math.max(-maxPanY, Math.min(maxPanY, zoomPanY));
        }

        lightbox.addEventListener('touchstart', (e) => {
            if (lbPhase === 'closed') return;

            if (e.touches.length === 2) {
                pinching = true;
                dragging = false;
                pinchStartDist = pinchDist(e.touches);
                pinchStartScale = zoomScale;
                const center = pinchCenter(e.touches);
                pinchCenterX = center.x;
                pinchCenterY = center.y;
                lbImg.style.transition = '';
            } else if (e.touches.length === 1 && !pinching) {
                dragging = true;
                dragX = dragY = 0;
                speed = 0;
                const t = e.touches[0];
                lastX = t.clientX;
                lastY = t.clientY;
                lastT = e.timeStamp;
            }
        }, { passive: true });

        lightbox.addEventListener('touchmove', (e) => {
            if (lbPhase === 'closed') return;

            if (pinching && e.touches.length === 2) {
                e.preventDefault();
                const dist = pinchDist(e.touches);
                const newScale = Math.max(1, Math.min(4, pinchStartScale * (dist / pinchStartDist)));

                const center = pinchCenter(e.touches);
                const dx = center.x - pinchCenterX;
                const dy = center.y - pinchCenterY;
                pinchCenterX = center.x;
                pinchCenterY = center.y;

                if (zoomScale > 1) {
                    zoomPanX += dx;
                    zoomPanY += dy;
                }
                zoomScale = newScale;
                constrainPan();
                applyZoom();
                lbIgnoreClick = true;
            } else if (dragging && e.touches.length === 1) {
                const t = e.touches[0];
                const dx = t.clientX - lastX;
                const dy = t.clientY - lastY;
                const dt = Math.max(1, e.timeStamp - lastT);
                speed = Math.hypot(dx, dy) / dt;
                lastX = t.clientX;
                lastY = t.clientY;
                lastT = e.timeStamp;

                if (zoomScale > 1) {
                    e.preventDefault();
                    zoomPanX += dx;
                    zoomPanY += dy;
                    constrainPan();
                    applyZoom();
                    lbIgnoreClick = true;
                } else {
                    dragX += dx;
                    dragY += dy;
                    const far = Math.hypot(dragX, dragY);
                    if (far > TAP_TOLERANCE) {
                        e.preventDefault();
                        lbIgnoreClick = true;
                        if (lbPhase === 'open' || lbPhase === 'opening') {
                            lbFrame.style.transition = 'none';
                            lbFrame.style.transform = \`translate(\${dragX}px, \${dragY}px) scale(1, 1)\`;
                            lbBackdrop.style.opacity = String(Math.max(0.35, 1 - far / 900));
                        }
                    }
                }
            }
        }, { passive: false });

        function endDrag() {
            if (pinching) {
                pinching = false;
                if (zoomScale < 1.1) {
                    resetZoom(true);
                }
                return;
            }
            if (!dragging) return;
            dragging = false;
            if (lbPhase === 'closed') return;

            if (zoomScale > 1) {
                return;
            }

            if (Math.hypot(dragX, dragY) > 70 || speed > 0.6) {
                resetZoom();
                closeLightbox();
            } else if (dragX || dragY) {
                lbFrame.style.transition = \`transform 300ms \${LB_EASE}\`;
                lbFrame.style.transform = REST_TRANSFORM;
                lbBackdrop.style.opacity = '';
            }
        }
        lightbox.addEventListener('touchend', (e) => {
            if (e.touches.length === 0 && !pinching && !lbIgnoreClick) {
                const now = Date.now();
                if (now - lastTapTime < 300) {
                    if (zoomScale > 1) {
                        resetZoom(true);
                    } else {
                        zoomScale = 2;
                        applyZoom();
                    }
                    lbIgnoreClick = true;
                }
                lastTapTime = now;
            }
            endDrag();
        }, { passive: true });
        lightbox.addEventListener('touchcancel', endDrag, { passive: true });

        lightbox.addEventListener('wheel', (e) => {
            if (lbPhase !== 'open') return;
            e.preventDefault();

            const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
            const newScale = Math.max(1, Math.min(4, zoomScale * zoomFactor));

            if (newScale !== zoomScale) {
                const frameRect = lbFrame.getBoundingClientRect();
                const cursorX = e.clientX - frameRect.left - frameRect.width / 2;
                const cursorY = e.clientY - frameRect.top - frameRect.height / 2;

                const scaleDiff = newScale / zoomScale;
                zoomPanX = cursorX - (cursorX - zoomPanX) * scaleDiff;
                zoomPanY = cursorY - (cursorY - zoomPanY) * scaleDiff;

                zoomScale = newScale;
                constrainPan();
                applyZoom();
            }
        }, { passive: false });

        let mouseDragging = false, mouseLastX = 0, mouseLastY = 0;

        lightbox.addEventListener('mousedown', (e) => {
            if (lbPhase !== 'open' || zoomScale <= 1) return;
            mouseDragging = true;
            mouseLastX = e.clientX;
            mouseLastY = e.clientY;
            lightbox.classList.add('dragging');
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!mouseDragging) return;
            const dx = e.clientX - mouseLastX;
            const dy = e.clientY - mouseLastY;
            mouseLastX = e.clientX;
            mouseLastY = e.clientY;

            zoomPanX += dx;
            zoomPanY += dy;
            constrainPan();
            applyZoom();
            lbIgnoreClick = true;
        });

        document.addEventListener('mouseup', () => {
            mouseDragging = false;
            lightbox.classList.remove('dragging');
        });

        init();
${project.music ? `
        // Background music
        (${mountMusicPlayer.toString()})(document.body, ${JSON.stringify(MUSIC_PATH)});
` : ''}    </script>
</body>
</html>`
}
