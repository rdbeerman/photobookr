import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import type {
  Project,
  Spread,
  Page,
  ImagePlacement,
  ImageAsset,
  EditorState,
  Theme,
  CropSettings,
} from '@/types'
import { generateId } from '@/lib/utils'
import { photoRatio } from '@/lib/layout'
import { arrangeSpreads, pickCover, sortPhotos } from '@/lib/autoArrange'

const HISTORY_LIMIT = 100
/** Continuous edits (dragging, zooming) within this window undo as one step */
const COALESCE_MS = 600

interface ProjectStore {
  // Current project
  project: Project | null

  // Editor state
  editor: EditorState

  // Image blob URLs (not persisted)
  imageUrls: Record<string, string>

  // Undo history (not persisted)
  past: Project[]
  future: Project[]
  undo: () => void
  redo: () => void

  /** `updatedAt` of the project when it was last saved to or opened from a file */
  savedAt: string | null
  markSaved: (updatedAt: string) => void
  closeProject: () => void

  // Actions - Project
  createProject: (meta: { title: string; subtitle?: string; authors?: string }) => void
  loadProject: (project: Project) => void
  updateProjectMeta: (meta: Partial<Project['meta']>) => void
  updateTheme: (theme: Partial<Theme>) => void

  // Actions - Spreads
  addSpread: (type?: Spread['type']) => void
  removeSpread: (spreadId: string) => void
  reorderSpreads: (fromIndex: number, toIndex: number) => void

  // Actions - Pages
  updatePageLayout: (spreadId: string, pageId: string, layout: string) => void

  // Actions - Images
  /**
   * Adds imported photos in one undoable step. They go onto `target` if given;
   * otherwise a book with no photos placed yet is arranged automatically.
   */
  addImages: (
    added: { asset: ImageAsset; url: string }[],
    target?: { spreadId: string; pageId: string }
  ) => void
  arrangeUnused: () => void
  toggleWideSpread: (spreadId: string) => void
  removeImage: (imageId: string) => void
  setImageUrl: (imageId: string, url: string) => void

  // Actions - Image Placements
  addImageToPage: (spreadId: string, pageId: string, imageId: string) => void
  removeImageFromPage: (spreadId: string, pageId: string, placementId: string) => void
  updateImageCrop: (spreadId: string, pageId: string, placementId: string, crop: Partial<CropSettings>) => void
  replacePlacementImage: (spreadId: string, placementId: string, imageId: string) => void
  swapPlacements: (spreadId: string, fromId: string, toId: string) => void
  setPageRatios: (spreadId: string, pageId: string, ratios: string[]) => void

  // Actions - Editor
  setCurrentSpread: (index: number) => void
  setSelectedImage: (imageId: string | null) => void
  setSelectedPlacement: (placementId: string | null) => void
  setViewMode: (mode: 'edit' | 'preview') => void
  setZoom: (zoom: number) => void
  setDragging: (isDragging: boolean) => void

  // Utility
  getSpread: (index: number) => Spread | undefined
  getCurrentSpread: () => Spread | undefined
}

const defaultTheme: Theme = {
  background: '#ffffff',
  foreground: '#000000',
  fontFamily: 'system-ui',
  fontWeight: 300,
}

const createEmptyPage = (type: Page['type'] = 'normalpage'): Page => ({
  id: generateId(),
  type,
  layout: 'auto',
  images: [],
})

const createPlacement = (imageId: string): ImagePlacement => ({
  id: generateId(),
  imageId,
  crop: { aspectRatio: 'original', position: '50% 50%', zoom: 1 },
})

export function unusedImages(project: Project): ImageAsset[] {
  const used = new Set(
    project.spreads.flatMap((s) => s.pages.flatMap((p) => p.images.map((i) => i.imageId)))
  )
  return Object.values(project.images).filter((image) => !used.has(image.id))
}

/** Builds spreads for every photo that isn't in the book yet and appends them. */
function arrangeIntoBook(project: Project) {
  let photos = sortPhotos(
    unusedImages(project).map((a) => ({
      id: a.id,
      filename: a.filename,
      takenAt: a.takenAt,
      ratio: photoRatio({ aspectRatio: 'original', position: '', zoom: 1 }, a),
    }))
  )

  const coverPage = project.spreads[0]?.type === 'cover' ? project.spreads[0].pages[0] : undefined
  if (coverPage && coverPage.images.length === 0 && photos.length >= 3) {
    const cover = pickCover(photos)!
    coverPage.images.push(createPlacement(cover.id))
    photos = photos.filter((p) => p.id !== cover.id)
  }

  const arranged = arrangeSpreads(photos)
  if (arranged.length === 0) return

  // Drop blank spreads so the new ones don't start after an empty one
  project.spreads = project.spreads.filter(
    (s) => s.type === 'cover' || s.pages.some((p) => p.images.length > 0)
  )
  for (const { wide, pages } of arranged) {
    project.spreads.push({
      id: generateId(),
      type: 'spread',
      pages: pages.map((ids) => ({
        ...createEmptyPage(wide ? 'widepage' : 'normalpage'),
        images: ids.map(createPlacement),
      })),
    })
  }
}

const createEmptySpread = (type: Spread['type'] = 'spread'): Spread => ({
  id: generateId(),
  type,
  pages: type === 'cover'
    ? [createEmptyPage('fullcover')]
    : [createEmptyPage(), createEmptyPage()],
})

export const useProjectStore = create<ProjectStore>()(
  persist(
    immer((set, get) => ({
      project: null,
      editor: {
        currentProjectId: null,
        currentSpreadIndex: 0,
        selectedImageId: null,
        selectedPlacementId: null,
        viewMode: 'edit',
        zoom: 1,
        isDragging: false,
      },
      imageUrls: {},
      past: [],
      future: [],
      savedAt: null,

      undo: () => travel('past'),
      redo: () => travel('future'),

      markSaved: (updatedAt) => {
        set((state) => {
          state.savedAt = updatedAt
        })
      },

      closeProject: () => {
        set((state) => {
          state.project = null
          state.savedAt = null
          state.editor.currentProjectId = null
          state.editor.currentSpreadIndex = 0
          state.editor.selectedImageId = null
          state.editor.selectedPlacementId = null
        })
      },

      // Project actions
      createProject: (meta) => {
        const project: Project = {
          id: generateId(),
          version: '1.0',
          meta: {
            title: meta.title,
            subtitle: meta.subtitle,
            authors: meta.authors,
          },
          theme: defaultTheme,
          spreads: [
            createEmptySpread('cover'),
            createEmptySpread('spread'),
          ],
          images: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
        set((state) => {
          state.project = project
          state.editor.currentProjectId = project.id
          state.editor.currentSpreadIndex = 0
        })
      },

      loadProject: (project) => {
        set((state) => {
          state.project = project
          state.savedAt = project.updatedAt
          state.editor.currentProjectId = project.id
          state.editor.currentSpreadIndex = 0
          state.editor.selectedImageId = null
          state.editor.selectedPlacementId = null
        })
      },

      updateProjectMeta: (meta) => {
        set((state) => {
          if (state.project) {
            Object.assign(state.project.meta, meta)
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      updateTheme: (theme) => {
        set((state) => {
          if (state.project) {
            Object.assign(state.project.theme, theme)
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      // Spread actions
      addSpread: (type = 'spread') => {
        set((state) => {
          if (state.project) {
            state.project.spreads.push(createEmptySpread(type))
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      removeSpread: (spreadId) => {
        set((state) => {
          if (state.project) {
            const index = state.project.spreads.findIndex(s => s.id === spreadId)
            if (index > 0) { // Don't remove first spread (cover)
              state.project.spreads.splice(index, 1)
              // Stay on the same spread when an earlier one is removed
              const current = state.editor.currentSpreadIndex
              if (index < current || current >= state.project.spreads.length) {
                state.editor.currentSpreadIndex = current - 1
              }
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      reorderSpreads: (fromIndex, toIndex) => {
        set((state) => {
          if (state.project && fromIndex > 0 && toIndex > 0) { // Don't reorder cover
            const [spread] = state.project.spreads.splice(fromIndex, 1)
            if (spread) {
              state.project.spreads.splice(toIndex, 0, spread)
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      // Page actions
      updatePageLayout: (spreadId, pageId, layout) => {
        set((state) => {
          if (state.project) {
            const spread = state.project.spreads.find(s => s.id === spreadId)
            const page = spread?.pages.find(p => p.id === pageId)
            if (page && page.layout !== layout) {
              page.layout = layout
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      // Image actions
      addImages: (added, target) => {
        if (added.length === 0) return
        set((state) => {
          const project = state.project
          if (!project) return
          const isEmptyBook = project.spreads.every((s) => s.pages.every((p) => p.images.length === 0))
          for (const { asset, url } of added) {
            project.images[asset.id] = asset
            state.imageUrls[asset.id] = url
          }
          if (target) {
            const spread = project.spreads.find((s) => s.id === target.spreadId)
            const page = spread?.pages.find((p) => p.id === target.pageId)
            page?.images.push(...added.map(({ asset }) => createPlacement(asset.id)))
          } else if (isEmptyBook && added.length > 1) {
            arrangeIntoBook(project)
            state.editor.currentSpreadIndex = 0
          }
          project.updatedAt = new Date().toISOString()
        })
      },

      arrangeUnused: () => {
        set((state) => {
          if (state.project && unusedImages(state.project).length > 0) {
            arrangeIntoBook(state.project)
            state.editor.selectedPlacementId = null
            state.editor.currentSpreadIndex = Math.min(
              state.editor.currentSpreadIndex,
              state.project.spreads.length - 1
            )
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      toggleWideSpread: (spreadId) => {
        set((state) => {
          const spread = state.project?.spreads.find((s) => s.id === spreadId)
          if (!state.project || !spread || spread.type === 'cover') return
          const images = spread.pages.flatMap((p) => p.images)
          if (spread.pages[0]?.type === 'widepage') {
            const half = Math.ceil(images.length / 2)
            spread.pages = [
              { ...createEmptyPage(), images: images.slice(0, half) },
              { ...createEmptyPage(), images: images.slice(half) },
            ]
          } else {
            spread.pages = [{ ...createEmptyPage('widepage'), images }]
          }
          state.project.updatedAt = new Date().toISOString()
        })
      },

      removeImage: (imageId) => {
        set((state) => {
          if (state.project) {
            delete state.project.images[imageId]
            const url = state.imageUrls[imageId]
            if (url) {
              URL.revokeObjectURL(url)
              delete state.imageUrls[imageId]
            }
            // Remove from all placements
            for (const spread of state.project.spreads) {
              for (const page of spread.pages) {
                page.images = page.images.filter(img => img.imageId !== imageId)
              }
            }
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      setImageUrl: (imageId, url) => {
        set((state) => {
          state.imageUrls[imageId] = url
        })
      },

      // Image placement actions
      addImageToPage: (spreadId, pageId, imageId) => {
        set((state) => {
          if (state.project) {
            const spread = state.project.spreads.find(s => s.id === spreadId)
            const page = spread?.pages.find(p => p.id === pageId)
            if (page) {
              page.images.push(createPlacement(imageId))
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      removeImageFromPage: (spreadId, pageId, placementId) => {
        set((state) => {
          if (state.project) {
            const spread = state.project.spreads.find(s => s.id === spreadId)
            const page = spread?.pages.find(p => p.id === pageId)
            if (page) {
              page.images = page.images.filter(img => img.id !== placementId)
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      updateImageCrop: (spreadId, pageId, placementId, crop) => {
        // Choosing a ratio is a discrete step; dragging and zooming are continuous
        if (!crop.aspectRatio) coalesceKey = `${placementId}:${Object.keys(crop).join()}`
        set((state) => {
          if (state.project) {
            const spread = state.project.spreads.find(s => s.id === spreadId)
            const page = spread?.pages.find(p => p.id === pageId)
            const placement = page?.images.find(img => img.id === placementId)
            if (placement) {
              Object.assign(placement.crop, crop)
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      replacePlacementImage: (spreadId, placementId, imageId) => {
        set((state) => {
          const spread = state.project?.spreads.find(s => s.id === spreadId)
          const placement = spread?.pages.flatMap(p => p.images).find(img => img.id === placementId)
          if (state.project && placement) {
            placement.imageId = imageId
            // The old crop was framed for a different photo; keep only the shape.
            placement.crop.position = '50% 50%'
            placement.crop.zoom = 1
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      swapPlacements: (spreadId, fromId, toId) => {
        set((state) => {
          const spread = state.project?.spreads.find(s => s.id === spreadId)
          if (!state.project || !spread || fromId === toId) return
          const find = (id: string) => {
            for (const page of spread.pages) {
              const index = page.images.findIndex(img => img.id === id)
              if (index >= 0) return { page, index }
            }
            return null
          }
          const from = find(fromId)
          const to = find(toId)
          if (!from || !to) return
          const a = from.page.images[from.index]!
          const b = to.page.images[to.index]!
          from.page.images[from.index] = b
          to.page.images[to.index] = a
          state.project.updatedAt = new Date().toISOString()
        })
      },

      setPageRatios: (spreadId, pageId, ratios) => {
        set((state) => {
          const spread = state.project?.spreads.find(s => s.id === spreadId)
          const page = spread?.pages.find(p => p.id === pageId)
          if (state.project && page) {
            page.images.forEach((placement, i) => {
              placement.crop.aspectRatio = ratios[i] ?? 'original'
            })
            state.project.updatedAt = new Date().toISOString()
          }
        })
      },

      // Editor actions
      setCurrentSpread: (index) => {
        set((state) => {
          state.editor.currentSpreadIndex = index
          state.editor.selectedPlacementId = null
        })
      },

      setSelectedImage: (imageId) => {
        set((state) => {
          state.editor.selectedImageId = imageId
        })
      },

      setSelectedPlacement: (placementId) => {
        set((state) => {
          state.editor.selectedPlacementId = placementId
        })
      },

      setViewMode: (mode) => {
        set((state) => {
          state.editor.viewMode = mode
        })
      },

      setZoom: (zoom) => {
        set((state) => {
          state.editor.zoom = Math.max(0.25, Math.min(2, zoom))
        })
      },

      setDragging: (isDragging) => {
        set((state) => {
          state.editor.isDragging = isDragging
        })
      },

      // Utility
      getSpread: (index) => {
        return get().project?.spreads[index]
      },

      getCurrentSpread: () => {
        const state = get()
        return state.project?.spreads[state.editor.currentSpreadIndex]
      },
    })),
    {
      name: 'photobookr-project',
      // Only part of `editor` is saved, so merge it into the defaults rather
      // than replacing them (which would drop viewMode and friends on reload)
      merge: (persisted, current) => {
        const saved = persisted as Partial<ProjectStore> | undefined
        return { ...current, ...saved, editor: { ...current.editor, ...saved?.editor } }
      },
      partialize: (state) => ({
        project: state.project,
        savedAt: state.savedAt,
        editor: {
          currentProjectId: state.editor.currentProjectId,
          currentSpreadIndex: state.editor.currentSpreadIndex,
        },
      }),
    }
  )
)

// ---- Undo history ----
// Every change to the project is recorded here, so individual actions don't
// need to know about undo. Snapshots are cheap: immer shares unchanged parts.

let coalesceKey: string | null = null
let lastKey: string | null = null
let lastTime = 0
let isTravelling = false

useProjectStore.subscribe((state, previous) => {
  if (isTravelling || state.project === previous.project) return
  const key = coalesceKey
  coalesceKey = null

  // A different book starts with a clean history
  if (!state.project || !previous.project || state.project.id !== previous.project.id) {
    useProjectStore.setState({ past: [], future: [] })
    lastKey = null
    return
  }

  const now = Date.now()
  const merge = key !== null && key === lastKey && now - lastTime < COALESCE_MS
  lastKey = key
  lastTime = now
  useProjectStore.setState({
    past: merge ? state.past : [...state.past, previous.project].slice(-HISTORY_LIMIT),
    future: [],
  })
})

function travel(direction: 'past' | 'future') {
  const state = useProjectStore.getState()
  const stack = state[direction]
  const target = stack[stack.length - 1]
  const current = state.project
  if (!target || !current) return

  // Show the spread that is about to change
  const changed = target.spreads.findIndex((s, i) => s !== current.spreads[i])
  const index = changed >= 0 ? changed : state.editor.currentSpreadIndex
  const other = direction === 'past' ? 'future' : 'past'

  isTravelling = true
  useProjectStore.setState({
    project: target,
    [direction]: stack.slice(0, -1),
    [other]: [...state[other], current],
    editor: {
      ...state.editor,
      currentSpreadIndex: Math.min(index, target.spreads.length - 1),
      selectedPlacementId: null,
      selectedImageId: null,
    },
  })
  isTravelling = false
  lastKey = null
}
