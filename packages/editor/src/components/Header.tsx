import { useRef } from 'react'
import { Download, Eye, FilePlus, FolderOpen, Save, Undo2, Redo2 } from 'lucide-react'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { cn, downloadBlob, slugify } from '@/lib/utils'
import { PROJECT_EXTENSION } from '@/lib/projectFile'
import { confirmDiscard, openProjectFile, saveProjectToFile } from '@/lib/projectActions'
import { showAlert } from '@/lib/dialogs'

const iconButton = cn(
  'p-2 rounded-lg',
  'text-muted-foreground hover:text-foreground hover:bg-muted',
  'transition-colors disabled:opacity-30 disabled:hover:bg-transparent'
)

export function Header() {
  const project = useProjectStore((s) => s.project)
  const setViewMode = useProjectStore((s) => s.setViewMode)
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const undo = useProjectStore((s) => s.undo)
  const redo = useProjectStore((s) => s.redo)
  const closeProject = useProjectStore((s) => s.closeProject)
  const isUnsaved = useProjectStore((s) => s.project?.updatedAt !== s.savedAt)
  const fileInput = useRef<HTMLInputElement>(null)

  const handleExport = async () => {
    if (!project) return

    try {
      const blob = await storage.exportProject(project, {
        imageQuality: 85,
        maxImageSize: 1800,
        includeViewer: true,
        viewerStyle: 'scroll',
      })

      downloadBlob(blob, `${slugify(project.meta.title)}.zip`)
    } catch (error) {
      console.error('Export failed:', error)
      showAlert({
        title: 'Export failed',
        message: error instanceof Error ? error.message : 'Please try again.',
      })
    }
  }

  return (
    <header className="h-14 border-b border-border flex items-center justify-between px-4 flex-shrink-0">
      {/* Left: Logo + Project Name */}
      <div className="flex items-center gap-4">
        <div className="font-semibold tracking-tight">Photobookr</div>
        <div className="h-4 w-px bg-border" />
        <div className="text-sm text-muted-foreground">
          {project?.meta.title}
        </div>
      </div>

      {/* Center: Undo/Redo */}
      <div className="flex items-center gap-1">
        <button className={iconButton} onClick={undo} disabled={!canUndo} title="Undo (⌘Z)" aria-label="Undo">
          <Undo2 className="w-4 h-4" />
        </button>
        <button className={iconButton} onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z)" aria-label="Redo">
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        <button
          className={iconButton}
          onClick={async () => (await confirmDiscard()) && closeProject()}
          title="New photobook"
          aria-label="New photobook"
        >
          <FilePlus className="w-4 h-4" />
        </button>
        <button
          className={iconButton}
          onClick={async () => (await confirmDiscard()) && fileInput.current?.click()}
          title="Open project file"
          aria-label="Open project file"
        >
          <FolderOpen className="w-4 h-4" />
        </button>
        <input
          ref={fileInput}
          type="file"
          accept={PROJECT_EXTENSION}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) openProjectFile(file)
            e.target.value = ''
          }}
        />
        <button
          className={cn(iconButton, 'relative')}
          onClick={saveProjectToFile}
          title={isUnsaved ? 'Save project file (⌘S) — unsaved changes' : 'Save project file (⌘S)'}
          aria-label="Save project file"
        >
          <Save className="w-4 h-4" />
          {isUnsaved && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-blue-500" />}
        </button>

        <button
          onClick={() => setViewMode('preview')}
          className={cn(
            'flex items-center gap-2 px-3 py-1.5 rounded-lg',
            'text-sm text-muted-foreground',
            'hover:text-foreground hover:bg-muted',
            'transition-colors'
          )}
        >
          <Eye className="w-4 h-4" />
          Preview
        </button>

        <button
          onClick={handleExport}
          className={cn(
            'flex items-center gap-2 px-3 py-1.5 rounded-lg',
            'text-sm bg-foreground text-background',
            'hover:opacity-90 transition-opacity'
          )}
        >
          <Download className="w-4 h-4" />
          Export
        </button>
      </div>
    </header>
  )
}
