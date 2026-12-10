import { useEffect } from 'react'
import { useProjectStore } from '@/store'
import { storage } from './storage'

/** Loads object URLs for any of the given images that don't have one yet. */
export function useImageUrls(imageIds: string[]) {
  const imageUrls = useProjectStore((s) => s.imageUrls)
  const setImageUrl = useProjectStore((s) => s.setImageUrl)
  const missing = imageIds.filter((id) => !imageUrls[id]).join(',')

  useEffect(() => {
    if (!missing) return
    for (const id of missing.split(',')) {
      storage.getImageUrl(id, 'optimized').then(
        (url) => setImageUrl(id, url),
        () => {}, // The image may no longer be in storage
      )
    }
  }, [missing, setImageUrl])

  return imageUrls
}
