import { storage } from './storage'
import type { ImageAsset } from '@/types'

const isImage = (file: File) => file.type.startsWith('image/')

export interface ImportResult {
  added: { asset: ImageAsset; url: string }[]
  failed: string[]
}

/** Processes photos one at a time. A file that can't be read doesn't stop the rest. */
export async function importPhotos(
  files: File[],
  onProgress: (done: number, total: number) => void
): Promise<ImportResult> {
  const images = files.filter(isImage)
  const result: ImportResult = { added: [], failed: [] }

  for (const [i, file] of images.entries()) {
    onProgress(i, images.length)
    try {
      const asset = await storage.uploadImage(file)
      result.added.push({ asset, url: await storage.getImageUrl(asset.id, 'optimized') })
    } catch (error) {
      console.error(`Could not import ${file.name}:`, error)
      result.failed.push(file.name)
    }
  }
  return result
}

/**
 * Files from a drop, including everything inside dropped folders.
 * Must be called synchronously from the drop handler.
 */
export function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = Array.from(data.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => !!entry)
  if (entries.length === 0) return Promise.resolve(Array.from(data.files))
  return Promise.all(entries.map(readEntry)).then((lists) => lists.flat())
}

async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.name.startsWith('.')) return []
  if (entry.isFile) {
    return new Promise((resolve) =>
      (entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([])
      )
    )
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const children: FileSystemEntry[] = []
  // readEntries returns results in batches until it returns none
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) =>
      reader.readEntries(resolve, () => resolve([]))
    )
    if (batch.length === 0) break
    children.push(...batch)
  }
  return (await Promise.all(children.map(readEntry))).flat()
}
