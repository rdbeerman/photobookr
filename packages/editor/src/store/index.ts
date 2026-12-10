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

interface ProjectStore {
  // Current project
  project: Project | null

  // Editor state
  editor: EditorState

  // Image blob URLs (not persisted)
  imageUrls: Record<string, string>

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
  addImage: (asset: ImageAsset, url: string) => void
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
          state.editor.currentProjectId = project.id
          state.editor.currentSpreadIndex = 0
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
              if (state.editor.currentSpreadIndex >= state.project.spreads.length) {
                state.editor.currentSpreadIndex = state.project.spreads.length - 1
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
            if (page) {
              page.layout = layout
              state.project.updatedAt = new Date().toISOString()
            }
          }
        })
      },

      // Image actions
      addImage: (asset, url) => {
        set((state) => {
          if (state.project) {
            state.project.images[asset.id] = asset
            state.imageUrls[asset.id] = url
            state.project.updatedAt = new Date().toISOString()
          }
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
              const placement: ImagePlacement = {
                id: generateId(),
                imageId,
                crop: {
                  aspectRatio: 'original',
                  position: '50% 50%',
                  zoom: 1,
                },
              }
              page.images.push(placement)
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
      partialize: (state) => ({
        project: state.project,
        editor: {
          currentProjectId: state.editor.currentProjectId,
          currentSpreadIndex: state.editor.currentSpreadIndex,
        },
      }),
    }
  )
)
