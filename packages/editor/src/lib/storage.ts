import { get, set, del, keys, createStore } from 'idb-keyval'
import type { ImageAsset, Project, ExportOptions, StorageAdapter } from '@/types'
import { generateId, hashFile } from './utils'

// Create a custom store for images (separate from default)
const imageStore = createStore('photobookr-images', 'images')

/**
 * Client-side image processing using Canvas API
 */
async function processImage(
  file: File,
  maxSize: number,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(url)

      let { width, height } = img

      // Calculate new dimensions
      if (width > maxSize || height > maxSize) {
        if (width > height) {
          height = Math.round((height * maxSize) / width)
          width = maxSize
        } else {
          width = Math.round((width * maxSize) / height)
          height = maxSize
        }
      }

      // Create canvas and draw resized image
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Could not get canvas context'))
        return
      }

      // Enable high-quality image scaling
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'

      ctx.drawImage(img, 0, 0, width, height)

      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob)
          } else {
            reject(new Error('Failed to create blob'))
          }
        },
        'image/jpeg',
        quality / 100
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load image'))
    }

    img.src = url
  })
}

/**
 * Get image dimensions from a file
 */
async function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load image'))
    }

    img.src = url
  })
}

/**
 * Local storage adapter using IndexedDB for images
 */
export class LocalStorageAdapter implements StorageAdapter {
  private optimizedMaxSize = 1800
  private thumbnailMaxSize = 300
  private quality = 85

  async uploadImage(file: File): Promise<ImageAsset> {
    const id = generateId()
    const hash = await hashFile(file)
    const dimensions = await getImageDimensions(file)

    // Process image variants
    const [optimized, thumbnail] = await Promise.all([
      processImage(file, this.optimizedMaxSize, this.quality),
      processImage(file, this.thumbnailMaxSize, 75),
    ])

    // Store in IndexedDB
    await Promise.all([
      set(`${id}-original`, file, imageStore),
      set(`${id}-optimized`, optimized, imageStore),
      set(`${id}-thumbnail`, thumbnail, imageStore),
    ])

    const asset: ImageAsset = {
      id,
      filename: file.name,
      width: dimensions.width,
      height: dimensions.height,
      size: file.size,
      type: file.type,
      hash,
    }

    return asset
  }

  async getImageUrl(imageId: string, variant: 'original' | 'optimized' | 'thumbnail' = 'optimized'): Promise<string> {
    const blob = await get<Blob>(`${imageId}-${variant}`, imageStore)
    if (!blob) {
      throw new Error(`Image not found: ${imageId}`)
    }
    return URL.createObjectURL(blob)
  }

  async deleteImage(imageId: string): Promise<void> {
    await Promise.all([
      del(`${imageId}-original`, imageStore),
      del(`${imageId}-optimized`, imageStore),
      del(`${imageId}-thumbnail`, imageStore),
    ])
  }

  async saveProject(project: Project): Promise<void> {
    localStorage.setItem(`project-${project.id}`, JSON.stringify(project))
  }

  async loadProject(id: string): Promise<Project | null> {
    const data = localStorage.getItem(`project-${id}`)
    return data ? JSON.parse(data) : null
  }

  async listProjects(): Promise<Project['meta'][]> {
    const projects: Project['meta'][] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith('project-')) {
        const data = localStorage.getItem(key)
        if (data) {
          const project = JSON.parse(data) as Project
          projects.push(project.meta)
        }
      }
    }
    return projects
  }

  async deleteProject(id: string): Promise<void> {
    localStorage.removeItem(`project-${id}`)
  }

  async exportProject(project: Project, _options: ExportOptions): Promise<Blob> {
    // Import JSZip dynamically
    const JSZip = (await import('jszip')).default
    const zip = new JSZip()

    // Add layout.json
    zip.file('layout.json', JSON.stringify(project, null, 2))

    // Add images
    const imagesFolder = zip.folder('images')
    const optimizedFolder = imagesFolder?.folder('optimized')

    if (optimizedFolder) {
      const imageKeys = await keys(imageStore)
      for (const key of imageKeys) {
        const keyStr = key.toString()
        if (keyStr.endsWith('-optimized')) {
          const imageId = keyStr.replace('-optimized', '')
          const asset = project.images[imageId]
          if (asset) {
            const blob = await get<Blob>(keyStr, imageStore)
            if (blob) {
              const ext = asset.type === 'image/png' ? 'png' : 'jpg'
              optimizedFolder.file(`${imageId}.${ext}`, blob)
            }
          }
        }
      }
    }

    // Add viewer HTML (placeholder - will be expanded)
    zip.file('index.html', generateViewerHtml(project))

    return zip.generateAsync({ type: 'blob' })
  }
}

/**
 * Convert photobookr project to China Photobook layout format
 */
function convertToLayoutFormat(project: Project): {
  title: string
  subtitle?: string
  authors?: string
  spreads: Array<{
    type: string
    pages: Array<{
      type: string
      pageNumber: number
      images: Array<{
        filename: string
        position: { left: number; top: number; width: number; height: number; zposition: number }
        crop?: string
        cropPosition?: string
        cropZoom?: number
      }>
    }>
  }>
} {
  const spreads = project.spreads.map((spread, spreadIndex) => {
    const pages = spread.pages.map((page, pageIndex) => {
      const images = page.images.map((placement, imgIndex) => {
        const asset = project.images[placement.imageId]
        const ext = asset?.type === 'image/png' ? 'png' : 'jpg'

        // Convert aspect ratio to crop format if not original
        let crop: string | undefined
        if (placement.crop.aspectRatio !== 'original') {
          crop = placement.crop.aspectRatio
        }

        // Convert crop position from CSS to more readable format
        let cropPosition: string | undefined
        if (placement.crop.position !== '50% 50%') {
          cropPosition = placement.crop.position
        }

        // Convert zoom if not 1
        let cropZoom: number | undefined
        if (placement.crop.zoom !== 1) {
          cropZoom = placement.crop.zoom
        }

        return {
          filename: `${placement.imageId}.${ext}`,
          position: {
            left: placement.position.left,
            top: placement.position.top,
            width: asset?.width || placement.position.width,
            height: asset?.height || placement.position.height,
            zposition: 100 + imgIndex
          },
          ...(crop && { crop }),
          ...(cropPosition && { cropPosition }),
          ...(cropZoom && { cropZoom })
        }
      })

      return {
        type: page.type,
        pageNumber: spreadIndex * 2 + pageIndex,
        images
      }
    })

    return {
      type: spread.type,
      pages
    }
  })

  return {
    title: project.meta.title,
    ...(project.meta.subtitle && { subtitle: project.meta.subtitle }),
    ...(project.meta.authors && { authors: project.meta.authors }),
    spreads
  }
}

/**
 * Generate standalone viewer HTML - matches China Photobook exactly
 */
function generateViewerHtml(project: Project): string {
  const layout = convertToLayoutFormat(project)
  const layoutJson = JSON.stringify(layout)

  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${project.meta.title}</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.css">
    <style>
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
            background: ${project.theme.background};
            color: ${project.theme.foreground};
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
            border-bottom: 1px solid #eee;
        }

        .slide-footer {
            border-top: 1px solid #eee;
            color: #999;
            font-size: 0.75rem;
            letter-spacing: 0.2em;
        }

        h1 {
            font-size: 4rem;
            font-weight: ${project.theme.fontWeight};
            letter-spacing: 0.5em;
            margin-left: 0.5em;
        }

        .subtitle {
            font-size: 0.875rem;
            font-weight: 300;
            letter-spacing: 0.15em;
            color: #666;
            margin-top: 1.5rem;
        }

        .scroll-hint {
            position: absolute;
            bottom: 3rem;
            font-size: 0.75rem;
            letter-spacing: 0.2em;
            color: #999;
            text-transform: uppercase;
        }

        .page-content {
            display: flex;
            justify-content: center;
            align-items: stretch;
            gap: clamp(1.125rem, 3vw, 2.25rem);
            height: 75vh;
            transform-origin: center center;
        }

        .img-col {
            display: flex;
            flex-direction: column;
            gap: clamp(1.125rem, 3vw, 2.25rem);
            flex: 0 0 auto;
            height: 100%;
        }

        .img-col img {
            height: 100%;
            width: auto;
            object-fit: contain;
        }

        .img-col.multi {
            height: 100%;
        }

        .img-col.multi img {
            width: 100%;
            height: auto;
        }

        .crop-wrapper {
            overflow: hidden;
            height: 100%;
            flex-shrink: 0;
        }

        .crop-wrapper img {
            object-fit: cover;
            width: 100%;
            height: 100%;
        }

        .img-col.multi .crop-wrapper {
            flex: 1 1 0;
            height: auto;
            min-height: 0;
        }

        .crop-1-1 { aspect-ratio: 1 / 1; }
        .crop-2-3 { aspect-ratio: 2 / 3; }
        .crop-3-2 { aspect-ratio: 3 / 2; }
        .crop-4-3 { aspect-ratio: 4 / 3; }
        .crop-3-4 { aspect-ratio: 3 / 4; }
        .crop-16-9 { aspect-ratio: 16 / 9; }
        .crop-9-16 { aspect-ratio: 9 / 16; }

        /* Rotate prompt for mobile portrait */
        .rotate-prompt {
            display: none;
            position: fixed;
            inset: 0;
            background: ${project.theme.background};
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
            color: #666;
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

            .page-content {
                gap: 0.5rem;
            }

            .img-col {
                gap: 0.5rem;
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
            background: ${project.theme.foreground};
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
            color: #999;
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
            background: rgba(252, 252, 252, 0.93);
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
            background: #fff;
            box-shadow: 0 26px 70px rgba(0, 0, 0, 0.13), 0 2px 8px rgba(0, 0, 0, 0.06);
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
            color: #999;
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
            color: #000;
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

            .page-content {
                height: 100%;
            }
        }
    </style>
</head>
<body>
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
            <span class="hint-desktop">Tap anywhere or press Esc</span>
        </div>
    </div>

    <script src="https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.js"></script>
    <script>
        const layout = ${layoutJson};
        let swiper = null;

        function init() {
            renderSlides();
            initSwiper();
        }

        function getImagePath(filename) {
            return \`images/optimized/\${filename}\`;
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
                    <h1>${project.meta.title.toUpperCase()}</h1>
                    ${project.meta.subtitle ? `<p class="subtitle">${project.meta.subtitle}</p>` : ''}
                    ${project.meta.authors ? `<p class="subtitle" style="margin-top: 0.75rem">${project.meta.authors}</p>` : ''}
                    <div class="scroll-hint"><span class="hint-touch">Swipe to explore</span><span class="hint-desktop">Scroll to explore</span></div>
                </div>
            \`;

            // Photo spreads
            layout.spreads.forEach((spread, index) => {
                if (spread.type === 'cover') return; // Skip cover, we have header

                const allImages = [];
                spread.pages.forEach(page => {
                    page.images.forEach(img => {
                        allImages.push({
                            filename: img.filename,
                            left: img.position.left,
                            top: img.position.top,
                            width: img.position.width,
                            height: img.position.height,
                            crop: img.crop || null,
                            cropPosition: img.cropPosition || null,
                            cropZoom: img.cropZoom || null
                        });
                    });
                });

                if (allImages.length === 0) return;

                allImages.sort((a, b) => a.left - b.left);

                const columns = [];
                allImages.forEach(img => {
                    const existingCol = columns.find(col =>
                        Math.abs(col[0].left - img.left) < 300
                    );
                    if (existingCol) {
                        existingCol.push(img);
                    } else {
                        columns.push([img]);
                    }
                });

                columns.forEach(col => col.sort((a, b) => a.top - b.top));

                function renderImg(img) {
                    const styles = [];
                    if (img.cropPosition) styles.push(\`object-position: \${img.cropPosition}\`);
                    if (img.cropZoom) styles.push(\`transform: scale(\${img.cropZoom})\`);
                    if (!img.crop) {
                        styles.push(\`aspect-ratio: \${img.width} / \${img.height}\`);
                    }
                    const styleAttr = styles.length ? \`style="\${styles.join('; ')}"\` : '';

                    if (img.crop) {
                        const cropClass = 'crop-' + img.crop.replace(':', '-');
                        return \`<div class="crop-wrapper \${cropClass}">
                            <img src="\${getImagePath(img.filename)}" alt="" loading="lazy" \${styleAttr}>
                        </div>\`;
                    }
                    return \`<img src="\${getImagePath(img.filename)}" alt="" loading="lazy" \${styleAttr}>\`;
                }

                html += \`
                    <div class="swiper-slide" data-page="\${index + 1}">
                        <div class="page-content">
                            \${columns.map(col => \`
                                <div class="img-col \${col.length > 1 ? 'multi' : ''}">
                                    \${col.map(img => renderImg(img)).join('')}
                                </div>
                            \`).join('')}
                        </div>
                    </div>
                \`;
            });

            // Footer slide
            html += \`
                <div class="swiper-slide slide-footer">
                    <span>End</span>
                </div>
            \`;

            container.innerHTML = html;
        }

        function initSwiper() {
            const totalSlides = layout.spreads.filter(s => s.type !== 'cover').length;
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

                if (index === 0 || index === slideCount - 1) {
                    pageNumber.textContent = '';
                } else {
                    pageNumber.textContent = \`\${index} / \${totalSlides}\`;
                }
            }

            document.addEventListener('load', (e) => {
                if (e.target.tagName === 'IMG') {
                    applyScaling();
                }
            }, true);

            window.addEventListener('load', applyScaling);

            const isDesktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
            if (!isDesktop) {
                const slides = Array.from(document.querySelectorAll('.swiper-slide'));
                const observer = new IntersectionObserver((entries) => {
                    entries.forEach(entry => {
                        if (entry.isIntersecting) {
                            updateUI(slides.indexOf(entry.target), slides.length);
                            retryBrokenImages(entry.target);
                        }
                    });
                }, { threshold: 0.55 });
                slides.forEach(slide => observer.observe(slide));
                updateUI(0, slides.length);
                setTimeout(applyScaling, 100);
                window.addEventListener('resize', applyScaling);

                let touching = false;
                document.addEventListener('touchstart', () => { touching = true; }, { passive: true });
                document.addEventListener('touchend', () => {
                    touching = false;
                    scheduleSettle();
                }, { passive: true });

                const rootStyle = document.documentElement.style;
                const currentSlideH = () => slides[1] ? slides[1].offsetTop - slides[0].offsetTop : window.innerHeight;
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
                            applyScaling();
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
                mousewheel: true,
                keyboard: true,
                speed: 600,
                on: {
                    slideChange: function() {
                        updateUI(this.activeIndex, this.slides.length);
                        retryBrokenImages(this.slides[this.activeIndex]);
                    },
                    init: function() {
                        setTimeout(applyScaling, 100);
                    },
                    resize: function() {
                        applyScaling();
                    }
                }
            });
        }

        function itemAspect(el) {
            if (el.classList.contains('crop-wrapper')) {
                const m = el.className.match(/crop-(\\d+)-(\\d+)/);
                if (m) return +m[1] / +m[2];
            }
            const im = el.tagName === 'IMG' ? el : el.querySelector('img');
            if (im && im.naturalWidth) return im.naturalWidth / im.naturalHeight;
            return 1;
        }

        function applyScaling() {
            const maxWidth = window.innerWidth * 0.92;

            document.querySelectorAll('.page-content').forEach(pc => {
                pc.style.transform = '';
                const H = pc.clientHeight;
                if (!H) return;

                Array.from(pc.children).forEach(col => {
                    const items = Array.from(col.children);
                    if (!items.length) return;
                    const aspects = items.map(itemAspect);

                    if (items.length === 1) {
                        if (items[0].classList.contains('crop-wrapper')) {
                            items[0].style.width = (H * aspects[0]) + 'px';
                            items[0].style.height = H + 'px';
                        }
                        return;
                    }

                    const gap = parseFloat(getComputedStyle(col).rowGap) || 0;
                    const inv = aspects.reduce((a, r) => a + 1 / r, 0);
                    const W = (H - gap * (items.length - 1)) / inv;
                    col.style.width = W + 'px';
                    items.forEach((it, i) => {
                        it.style.width = W + 'px';
                        it.style.height = (W / aspects[i]) + 'px';
                    });
                });

                const contentWidth = pc.scrollWidth;
                if (contentWidth > maxWidth) {
                    const scale = maxWidth / contentWidth;
                    pc.style.transform = \`scale(\${scale})\`;
                }
            });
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

        function openLightbox(img) {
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
            lbBackdrop.style.opacity = '';
            lbFrame.style.left = lbFinal.left + 'px';
            lbFrame.style.top = lbFinal.top + 'px';
            lbFrame.style.width = lbFinal.width + 'px';
            lbFrame.style.height = lbFinal.height + 'px';

            if (isCropped) {
                lbImg.style.objectFit = 'cover';
                lbImg.style.objectPosition = getComputedStyle(img).objectPosition || 'center';
                lbImg.style.transform = getComputedStyle(img).transform;
            } else {
                lbImg.style.objectFit = 'contain';
                lbImg.style.objectPosition = '';
                lbImg.style.transform = '';
            }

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
                zoomScale = 1;
                zoomPanX = 0;
                zoomPanY = 0;
                lbPhase = 'closed';
                if (lbReturnFocus && lbReturnFocus.focus) lbReturnFocus.focus({ preventScroll: true });
                lbReturnFocus = null;
                applyScaling();
            });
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
            } else if (['ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Home', 'End'].includes(e.key)) {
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
    </script>
</body>
</html>`
}

// Singleton instance
export const storage = new LocalStorageAdapter()
