import { get, set, del, createStore } from 'idb-keyval'
import type { ImageAsset, ImageVariant, Project, ExportOptions, StorageAdapter } from '@/types'
import { generateId, hashFile } from './utils'
import { generateViewerHtml } from './viewer'
import { readCaptureTime } from './exif'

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
      takenAt: await readCaptureTime(file),
    }

    return asset
  }

  /** The stored files behind an image, for writing project files. */
  async getImageBlob(imageId: string, variant: ImageVariant): Promise<Blob | undefined> {
    return get<Blob>(`${imageId}-${variant}`, imageStore)
  }

  async putImageBlob(imageId: string, variant: ImageVariant, blob: Blob): Promise<void> {
    await set(`${imageId}-${variant}`, blob, imageStore)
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
        optimizedFolder.file(`${imageId}.jpg`, blob)
      }
    }

    // Add the standalone viewer
    zip.file('index.html', generateViewerHtml(project))

    return zip.generateAsync({ type: 'blob' })
  }
}

// Singleton instance
export const storage = new LocalStorageAdapter()
