import { get, set, del, delMany, keys, values, createStore } from 'idb-keyval'
import type { BookSummary, ImageAsset, ImageVariant, MusicAsset, Project, ExportOptions, StorageAdapter } from '@/types'
import { generateId, hashFile, slugify } from './utils'
import { PUBLISH_GUIDE_PATH, generatePublishGuide } from './publishGuide'
import { MUSIC_PATH, SWIPER_CSS_PATH, SWIPER_JS_PATH, generateViewerHtml } from './viewer'
import { readCaptureTime } from './exif'

// Create a custom store for images (separate from default)
const imageStore = createStore('photobookr-images', 'images')
// Every book kept in this browser, keyed by project id
const bookStore = createStore('photobookr-books', 'books')

/**
 * Photos stored during this session. They may not be in any book yet (an
 * import still running, or one whose book was closed meanwhile), so the
 * cleanup leaves them for the next session.
 */
const storedThisSession = new Set<string>()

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
    storedThisSession.add(id)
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
      takenAt: await readCaptureTime(file),
    }

    return asset
  }

  /** The stored files behind an image, for writing project files. */
  async getImageBlob(imageId: string, variant: ImageVariant): Promise<Blob | undefined> {
    return get<Blob>(`${imageId}-${variant}`, imageStore)
  }

  async putImageBlob(imageId: string, variant: ImageVariant, blob: Blob): Promise<void> {
    storedThisSession.add(imageId)
    await set(`${imageId}-${variant}`, blob, imageStore)
  }

  async getImageUrl(imageId: string, variant: 'original' | 'optimized' | 'thumbnail' = 'optimized'): Promise<string> {
    const blob = await get<Blob>(`${imageId}-${variant}`, imageStore)
    if (!blob) {
      throw new Error(`Image not found: ${imageId}`)
    }
    return URL.createObjectURL(blob)
  }

  /**
   * Stores a music file. It shares the photo store, keyed "<id>-audio", so the
   * cleanup of unused files covers it too.
   */
  async uploadMusic(file: File): Promise<MusicAsset> {
    const id = generateId()
    storedThisSession.add(id)
    await set(`${id}-audio`, file, imageStore)
    return { id, filename: file.name, size: file.size, type: file.type || 'audio/mpeg' }
  }

  async getMusicBlob(musicId: string): Promise<Blob | undefined> {
    return get<Blob>(`${musicId}-audio`, imageStore)
  }

  async putMusicBlob(musicId: string, blob: Blob): Promise<void> {
    storedThisSession.add(musicId)
    await set(`${musicId}-audio`, blob, imageStore)
  }

  async getMusicUrl(musicId: string): Promise<string> {
    const blob = await this.getMusicBlob(musicId)
    if (!blob) throw new Error(`Music not found: ${musicId}`)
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
    await set(project.id, project, bookStore)
  }

  async loadProject(id: string): Promise<Project | null> {
    return (await get<Project>(id, bookStore)) ?? null
  }

  async listProjects(): Promise<BookSummary[]> {
    const books = await values<Project>(bookStore)
    return books
      .map((book) => ({
        id: book.id,
        title: book.meta.title,
        updatedAt: book.updatedAt,
        photoCount: Object.keys(book.images).length,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async deleteProject(id: string): Promise<void> {
    await del(id, bookStore)
    await this.deleteUnusedImages()
  }

  /**
   * Deletes stored photos that no book uses. Photos are kept while their book
   * is open, even after removal from it, so undo can bring them back; this
   * runs when no undo history can refer to them.
   */
  async deleteUnusedImages(...openProjects: (Project | null)[]): Promise<void> {
    const books = await values<Project>(bookStore)
    for (const project of openProjects) if (project) books.push(project)
    const used = new Set(
      books.flatMap((book) => [...Object.keys(book.images), ...(book.music ? [book.music.id] : [])])
    )
    // Keys are "<image id>-<variant>"
    const unused = (await keys(imageStore)).filter((key) => {
      const id = String(key).split('-')[0]!
      return !used.has(id) && !storedThisSession.has(id)
    })
    await delMany(unused, imageStore)
  }

  async exportProject(project: Project, _options: ExportOptions): Promise<Blob> {
    const [{ default: JSZip }, { SWIPER_JS, SWIPER_CSS }] = await Promise.all([
      import('jszip'),
      import('./viewerAssets'),
    ])
    const zip = new JSZip()
    // Photos and music are already compressed; the text files are not
    const media = { compression: 'STORE' } as const

    // The export is meant to be published, so it holds only what the viewer
    // shows: no project data (filenames, capture times) and no photos that
    // sit in the library without being placed in the book. The layout is
    // already baked into index.html.
    const placedIds = new Set(
      project.spreads.flatMap((spread) =>
        spread.pages.flatMap((page) => page.images.map((placement) => placement.imageId))
      )
    )

    const optimizedFolder = zip.folder('images')?.folder('optimized')

    if (optimizedFolder) {
      for (const imageId of placedIds) {
        const blob = await get<Blob>(`${imageId}-optimized`, imageStore)
        if (!blob) {
          const name = project.images[imageId]?.filename ?? imageId
          throw new Error(`A photo is missing from storage: ${name}`)
        }
        // Optimized variants are always JPEG, whatever was uploaded
        optimizedFolder.file(`${imageId}.jpg`, blob, media)
      }
    }

    if (project.music) {
      const blob = await this.getMusicBlob(project.music.id)
      if (!blob) throw new Error(`The music is missing from storage: ${project.music.filename}`)
      zip.file(MUSIC_PATH, blob, media)
    }

    // The standalone viewer and the slider it runs on
    zip.file('index.html', generateViewerHtml(project))
    zip.file(SWIPER_JS_PATH, SWIPER_JS)
    zip.file(SWIPER_CSS_PATH, SWIPER_CSS)
    // How to put all of the above online
    zip.file(PUBLISH_GUIDE_PATH, generatePublishGuide(slugify(project.meta.title), !!project.music))

    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  }
}

// Singleton instance
export const storage = new LocalStorageAdapter()
