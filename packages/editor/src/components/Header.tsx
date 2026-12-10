import { Download, Eye, Settings, Undo2, Redo2 } from 'lucide-react'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { cn } from '@/lib/utils'

export function Header() {
  const project = useProjectStore((s) => s.project)
  const setViewMode = useProjectStore((s) => s.setViewMode)

  const handleExport = async () => {
    if (!project) return

    try {
      const blob = await storage.exportProject(project, {
        imageQuality: 85,
        maxImageSize: 1800,
        includeViewer: true,
        viewerStyle: 'scroll',
      })

      // Download the ZIP
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${project.meta.title.toLowerCase().replace(/\s+/g, '-')}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Export failed:', error)
      alert('Export failed. Please try again.')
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
        <button
          className={cn(
            'p-2 rounded-lg',
            'text-muted-foreground hover:text-foreground hover:bg-muted',
            'transition-colors disabled:opacity-30'
          )}
          disabled
          title="Undo"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          className={cn(
            'p-2 rounded-lg',
            'text-muted-foreground hover:text-foreground hover:bg-muted',
            'transition-colors disabled:opacity-30'
          )}
          disabled
          title="Redo"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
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

        <button
          className={cn(
            'p-2 rounded-lg',
            'text-muted-foreground hover:text-foreground hover:bg-muted',
            'transition-colors'
          )}
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  )
}
