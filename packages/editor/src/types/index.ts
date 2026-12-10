// Core project types for Photobookr

export interface Project {
  id: string
  version: '1.0'
  meta: ProjectMeta
  theme: Theme
  spreads: Spread[]
  images: Record<string, ImageAsset>
  createdAt: string
  updatedAt: string
}

export interface ProjectMeta {
  title: string
  subtitle?: string
  authors?: string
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
  type: 'fullcover' | 'emptypage' | 'normalpage'
  layout: LayoutType
  images: ImagePlacement[]
  caption?: string
}

export type LayoutType =
  | 'single'
  | 'dual-horizontal'
  | 'dual-vertical'
  | 'triple-left'
  | 'triple-right'
  | 'quad'
  | 'custom'

export interface ImagePlacement {
  id: string
  imageId: string
  position: Position
  crop: CropSettings
  frame: FrameSettings
}

export interface FrameSettings {
  borderWidth: number // px
  borderColor: string
  borderRadius: number // px
  padding: number // px
  backgroundColor: string
  shadow: 'none' | 'sm' | 'md' | 'lg'
}

export interface Position {
  left: number
  top: number
  width: number
  height: number
  zIndex: number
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
  // Blob URLs are transient, stored separately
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
  listProjects(): Promise<ProjectMeta[]>
  deleteProject(id: string): Promise<void>

  // Export
  exportProject(project: Project, options: ExportOptions): Promise<Blob>
}

export type ImageVariant = 'original' | 'optimized' | 'thumbnail'

export interface ExportOptions {
  imageQuality: number // 0-100
  maxImageSize: number // Max dimension in pixels
  includeViewer: boolean
  viewerStyle: 'scroll' | 'swipe'
}

// Layout template definitions
export interface LayoutTemplate {
  id: LayoutType
  name: string
  slots: LayoutSlot[]
  preview: string // SVG preview
}

export interface LayoutSlot {
  id: string
  // Relative dimensions (0-1)
  x: number
  y: number
  width: number
  height: number
}

// Editor state
export interface EditorState {
  currentProjectId: string | null
  currentSpreadIndex: number
  selectedImageId: string | null
  viewMode: 'edit' | 'preview'
  zoom: number
  isDragging: boolean
}
