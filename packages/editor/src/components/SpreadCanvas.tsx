import { useCallback, useRef, useState } from 'react'
import { ImageIcon, Move, Trash2 } from 'lucide-react'
import { useProjectStore } from '@/store'
import { droppedFiles, importPhotos } from '@/lib/importPhotos'
import { cn } from '@/lib/utils'
import { LIBRARY_DRAG, PLACEMENT_DRAG, SPREAD_DRAG } from '@/lib/dragTypes'
import { cropStyle, layoutPage, parsePosition, spreadRatio } from '@/lib/layout'
import { useImageUrls } from '@/lib/useImageUrls'
import { TitlePage } from './TitlePage'
import type { ImageAsset, ImagePlacement, Page, Spread } from '@/types'
import { showAlert } from '@/lib/dialogs'

const MAX_ZOOM = 3

export function SpreadCanvas() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const setSelectedPlacement = useProjectStore((s) => s.setSelectedPlacement)
  const addImages = useProjectStore((s) => s.addImages)
  const addImageToPage = useProjectStore((s) => s.addImageToPage)
  const movePlacement = useProjectStore((s) => s.movePlacement)

  const spread = project?.spreads[currentSpreadIndex]

  const [dragOverPage, setDragOverPage] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  const imageUrls = useImageUrls(
    spread?.pages.flatMap((page) => page.images.map((p) => p.imageId)) ?? []
  )

  const handleDrop = useCallback(
    async (e: React.DragEvent, pageId: string) => {
      e.preventDefault()
      setDragOverPage(null)
      if (!spread) return

      // A photo brought over from another page
      const placementId = e.dataTransfer.getData(PLACEMENT_DRAG)
      if (placementId) {
        movePlacement(placementId, spread.id, pageId)
        return
      }

      const imageId = e.dataTransfer.getData(LIBRARY_DRAG)
      if (imageId) {
        addImageToPage(spread.id, pageId, imageId)
        return
      }

      const files = await droppedFiles(e.dataTransfer)
      if (files.length === 0) return

      setIsUploading(true)
      try {
        const { added, failed } = await importPhotos(files, () => {})
        addImages(added, { spreadId: spread.id, pageId })
        if (failed.length) {
          showAlert({
            title: `Could not import ${failed.length === 1 ? '1 photo' : `${failed.length} photos`}`,
            message: failed.join('\n'),
          })
        }
      } finally {
        setIsUploading(false)
      }
    },
    [spread, addImageToPage, addImages, movePlacement]
  )

  if (!project || !spread) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground">
        No spread selected
      </div>
    )
  }

  const ratio = spreadRatio(spread)

  const dropHandlers = (pageId: string) => ({
    onDrop: (e: React.DragEvent) => handleDrop(e, pageId),
    onDragOver: (e: React.DragEvent) => {
      // A spread being reordered can only be dropped in the navigator
      if (e.dataTransfer.types.includes(SPREAD_DRAG)) return
      e.preventDefault()
      setDragOverPage(pageId)
    },
    onDragLeave: () => setDragOverPage(null),
  })

  const photoSlots = (page: Page) =>
    layoutPage(page, project.images).items.map(({ placement, ...box }) => (
      <PhotoSlot
        key={placement.id}
        spread={spread}
        pageId={page.id}
        placement={placement}
        asset={project.images[placement.imageId]}
        imageUrl={imageUrls[placement.imageId]}
        box={box}
      />
    ))

  const cover = spread.type === 'cover' ? spread.pages[0] : undefined

  return (
    <div
      className="relative flex-1 min-h-0 p-8 bg-muted/30 overflow-hidden"
      style={{ containerType: 'size' }}
      onClick={() => setSelectedPlacement(null)}
    >
      <div className="w-full h-full flex items-center justify-center">
        <div
          className="flex bg-[var(--book-bg)] shadow-lg rounded-sm dark:ring-1 dark:ring-border"
          style={{
            // As large as fits both the width and the height of the canvas
            width: `min(100cqw - 4rem, (100cqh - 4rem) * ${ratio})`,
            aspectRatio: ratio,
          }}
        >
          {cover ? (
            <div
              data-page={cover.id}
              className={cn('w-full h-full transition-colors', dragOverPage === cover.id && 'bg-accent')}
              {...dropHandlers(cover.id)}
            >
              <TitlePage
                meta={project.meta}
                photo={cover.images.length > 0 && photoSlots(cover)}
              />
            </div>
          ) : spread.pages.map((page, pageIndex) => (
            <div
              key={page.id}
              data-page={page.id}
              className={cn(
                'relative flex-1 h-full transition-colors',
                pageIndex > 0 && 'border-l border-border',
                dragOverPage === page.id && 'bg-accent'
              )}
              {...dropHandlers(page.id)}
            >
              {page.images.length === 0 ? (
                <div className="absolute inset-4 border-2 border-dashed border-border rounded-lg flex flex-col items-center justify-center text-muted-foreground">
                  <ImageIcon className="w-8 h-8 mb-2 opacity-50" />
                  <p className="text-sm">Drop photos here</p>
                </div>
              ) : (
                photoSlots(page)
              )}
            </div>
          ))}
        </div>
      </div>

      {isUploading && (
        <div className="absolute inset-0 bg-background/80 flex items-center justify-center z-50">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-sm">Uploading photos...</p>
          </div>
        </div>
      )}
    </div>
  )
}

interface PhotoSlotProps {
  spread: Spread
  pageId: string
  placement: ImagePlacement
  asset?: ImageAsset
  imageUrl?: string
  box: { left: number; top: number; width: number; height: number }
}

/**
 * One photo on a page. Drag it onto another photo to swap them, or onto a page
 * thumbnail to move it to that page, whether or not it is selected. Once
 * selected, the handle in its corner moves the photo inside its frame,
 * scrolling zooms it, and dropping a library photo on it replaces it.
 */
function PhotoSlot({ spread, pageId, placement, asset, imageUrl, box }: PhotoSlotProps) {
  const isSelected = useProjectStore((s) => s.editor.selectedPlacementId === placement.id)
  const setSelectedPlacement = useProjectStore((s) => s.setSelectedPlacement)
  const setSelectedImage = useProjectStore((s) => s.setSelectedImage)
  const updateImageCrop = useProjectStore((s) => s.updateImageCrop)
  const replacePlacementImage = useProjectStore((s) => s.replacePlacementImage)
  const swapPlacements = useProjectStore((s) => s.swapPlacements)
  const removeImageFromPage = useProjectStore((s) => s.removeImageFromPage)

  const [isDropTarget, setIsDropTarget] = useState(false)
  const pan = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null)

  const setCrop = (crop: Partial<ImagePlacement['crop']>) =>
    updateImageCrop(spread.id, pageId, placement.id, crop)

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    // Keep the press from reaching the photo, which would start dragging it
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = parsePosition(placement.crop.position)
    pan.current = { x: e.clientX, y: e.clientY, startX: x, startY: y }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pan.current || !asset) return
    const frame = e.currentTarget.closest('[data-placement]')!.getBoundingClientRect()
    // How far the photo extends beyond its frame, in screen pixels
    const scale = Math.max(frame.width / asset.width, frame.height / asset.height)
    const overflowX = asset.width * scale * placement.crop.zoom - frame.width
    const overflowY = asset.height * scale * placement.crop.zoom - frame.height
    const move = (start: number, delta: number, overflow: number) =>
      overflow < 1 ? start : Math.round(Math.max(0, Math.min(100, start - (delta / overflow) * 100)) * 10) / 10

    const x = move(pan.current.startX, e.clientX - pan.current.x, overflowX)
    const y = move(pan.current.startY, e.clientY - pan.current.y, overflowY)
    setCrop({ position: `${x}% ${y}%` })
  }

  const endPan = () => {
    pan.current = null
  }

  return (
    <div
      data-placement={placement.id}
      className={cn(
        'group absolute bg-muted',
        'cursor-grab active:cursor-grabbing',
        isSelected && 'z-10 ring-2 ring-blue-500',
        isDropTarget && 'ring-4 ring-blue-400 z-10'
      )}
      style={{
        left: `${box.left}%`,
        top: `${box.top}%`,
        width: `${box.width}%`,
        height: `${box.height}%`,
      }}
      draggable
      onDragStart={(e) => {
        // Panning with the handle is not a drag
        if (pan.current) {
          e.preventDefault()
          return
        }
        e.dataTransfer.setData(PLACEMENT_DRAG, placement.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        // A library photo only replaces the selected photo. Anywhere else it
        // bubbles up to the page, which adds it.
        const types = e.dataTransfer.types
        if (!types.includes(PLACEMENT_DRAG) && !(isSelected && types.includes(LIBRARY_DRAG))) return
        e.preventDefault()
        e.stopPropagation()
        setIsDropTarget(true)
      }}
      onDragLeave={() => setIsDropTarget(false)}
      onDrop={(e) => {
        setIsDropTarget(false)
        const from = e.dataTransfer.getData(PLACEMENT_DRAG)
        const imageId = isSelected ? e.dataTransfer.getData(LIBRARY_DRAG) : ''
        if (!from && !imageId) return // let the page add it
        e.preventDefault()
        e.stopPropagation()
        if (from) swapPlacements(from, placement.id)
        else replacePlacementImage(spread.id, placement.id, imageId)
      }}
      onClick={(e) => {
        e.stopPropagation()
        setSelectedPlacement(placement.id)
        setSelectedImage(placement.imageId)
      }}
      onWheel={(e) => {
        if (!isSelected) return
        const zoom = placement.crop.zoom * Math.exp(-e.deltaY * 0.0015)
        setCrop({ zoom: Math.round(Math.max(1, Math.min(MAX_ZOOM, zoom)) * 100) / 100 })
      }}
    >
      <div className="w-full h-full overflow-hidden">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            draggable={false}
            className="w-full h-full object-cover select-none"
            style={cropStyle(placement.crop)}
          />
        ) : (
          <div className="w-full h-full image-loading" />
        )}
      </div>

      {isSelected && (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-1 left-1 p-1.5 rounded-full bg-black/50 hover:bg-black/70 text-white cursor-move touch-none"
          title="Drag to reposition the photo in its frame"
        >
          <Move className="w-3.5 h-3.5" />
        </div>
      )}

      <button
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          removeImageFromPage(spread.id, pageId, placement.id)
        }}
        className="absolute top-1 right-1 p-1.5 rounded-full bg-black/50 hover:bg-black/70 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
        title="Remove from page"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
