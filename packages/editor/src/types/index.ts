// Core project types for Photobookr

export interface Project {
  id: string
  version: '1.0'
  meta: ProjectMeta
  theme: Theme
  spreads: Spread[]
  images: Record<string, ImageAsset>
  /** Background music, looped in the preview and the exported book */
  music?: MusicAsset
  createdAt: string
  updatedAt: string
}

export interface ProjectMeta {
  title: string
  subtitle?: string
  authors?: string
  /** "Scroll to explore" on the title page; shown unless false */
  scrollHint?: boolean
  /** The closing "End" page; shown unless false */
  endPage?: boolean
}

export interface Theme {
  background: string
  foreground: string
  fontFamily: string
  fontWeight: number
}

export interface Spread {
  id: string
  type: 'cover' | 'spread' | 'back'
  pages: Page[]
}

export interface Page {
  id: string
  /** A 'widepage' is a single page covering the whole spread */
  type: 'fullcover' | 'emptypage' | 'normalpage' | 'widepage'
  /** Arrangement id from lib/layout, or 'auto' */
  layout: string
  images: ImagePlacement[]
  /** Space between photos in page units; the default when unset */
  gap?: number
  caption?: string
}

export interface ImagePlacement {
  id: string
  imageId: string
  crop: CropSettings
}

export interface CropSettings {
  aspectRatio: AspectRatio
  position: string // CSS object-position, e.g., "50% 50%"
  zoom: number // 1.0 = no zoom
}

export type AspectRatio =
  | 'original'
  | '1:1'
  | '2:3'
  | '3:2'
  | '4:3'
  | '3:4'
  | '16:9'
  | '9:16'
  | string // Custom ratio like "248:183"

export interface ImageAsset {
  id: string
  filename: string
  width: number
  height: number
  size: number
  type: string
  hash?: string
  /** EXIF capture time, "YYYY:MM:DD HH:MM:SS" */
  takenAt?: string
  // Blob URLs are transient, stored separately
}

export interface MusicAsset {
  id: string
  filename: string
  size: number
  type: string
  // The audio itself is stored separately, like photos
}

// Storage adapter interface for pluggable backends
export interface StorageAdapter {
  // Image operations
  uploadImage(file: File): Promise<ImageAsset>
  getImageUrl(imageId: string, variant?: ImageVariant): Promise<string>
  deleteImage(imageId: string): Promise<void>

  // Project operations
  saveProject(project: Project): Promise<void>
  loadProject(id: string): Promise<Project | null>
  listProjects(): Promise<BookSummary[]>
  deleteProject(id: string): Promise<void>

  // Export
  exportProject(project: Project, options: ExportOptions): Promise<Blob>
}

/** A book on the welcome screen's shelf */
export interface BookSummary {
  id: string
  title: string
  updatedAt: string
  photoCount: number
}

export type ImageVariant = 'original' | 'optimized' | 'thumbnail'

export interface ExportOptions {
  imageQuality: number // 0-100
  maxImageSize: number // Max dimension in pixels
  includeViewer: boolean
  viewerStyle: 'scroll' | 'swipe'
}

// Editor state
export interface EditorState {
  currentProjectId: string | null
  currentSpreadIndex: number
  selectedImageId: string | null // photo highlighted in the library
  selectedPlacementId: string | null // photo selected on a page
  viewMode: 'edit' | 'preview'
  zoom: number
  isDragging: boolean
}
