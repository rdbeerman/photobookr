import { useRef, useState } from 'react'
import { BookOpen, FolderOpen, Plus } from 'lucide-react'
import { useProjectStore } from '@/store'
import { cn } from '@/lib/utils'
import { PROJECT_EXTENSION } from '@/lib/projectFile'
import { openProjectFile } from '@/lib/projectActions'

export function Welcome() {
  const [title, setTitle] = useState('')
  const [showForm, setShowForm] = useState(false)
  const createProject = useProjectStore((s) => s.createProject)
  const fileInput = useRef<HTMLInputElement>(null)

  const handleCreate = () => {
    if (title.trim()) {
      createProject({ title: title.trim() })
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreate()
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-8">
      <div className="max-w-lg w-full space-y-8">
        {/* Logo */}
        <div className="text-center space-y-4">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-foreground text-background">
            <BookOpen className="w-8 h-8" />
          </div>
          <h1 className="text-3xl font-light tracking-tight">Photobookr</h1>
          <p className="text-muted-foreground">
            Create beautiful digital photobook webapps
          </p>
        </div>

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

        {/* Actions */}
        <div className="space-y-3">
          {!showForm ? (
            <>
              <button
                onClick={() => setShowForm(true)}
                className={cn(
                  'w-full flex items-center gap-4 p-4 rounded-xl',
                  'border border-border hover:border-foreground/20',
                  'transition-colors text-left'
                )}
              >
                <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-medium">New Photobook</div>
                  <div className="text-sm text-muted-foreground">
                    Start from scratch
                  </div>
                </div>
              </button>

              <button
                onClick={() => fileInput.current?.click()}
                className={cn(
                  'w-full flex items-center gap-4 p-4 rounded-xl',
                  'border border-border hover:border-foreground/20',
                  'transition-colors text-left'
                )}
              >
                <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-medium">Open Project</div>
                  <div className="text-sm text-muted-foreground">
                    Load a {PROJECT_EXTENSION} file
                  </div>
                </div>
              </button>
            </>
          ) : (
            <div className="space-y-4 p-4 rounded-xl border border-border">
              <div>
                <label
                  htmlFor="title"
                  className="block text-sm font-medium mb-2"
                >
                  Photobook Title
                </label>
                <input
                  id="title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="e.g., Summer 2024"
                  autoFocus
                  className={cn(
                    'w-full px-4 py-3 rounded-lg',
                    'bg-muted border border-transparent',
                    'focus:outline-none focus:ring-2 focus:ring-foreground/20',
                    'placeholder:text-muted-foreground'
                  )}
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowForm(false)}
                  className={cn(
                    'flex-1 px-4 py-2.5 rounded-lg',
                    'border border-border hover:bg-muted',
                    'transition-colors'
                  )}
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!title.trim()}
                  className={cn(
                    'flex-1 px-4 py-2.5 rounded-lg',
                    'bg-foreground text-background',
                    'hover:opacity-90 transition-opacity',
                    'disabled:opacity-50 disabled:cursor-not-allowed'
                  )}
                >
                  Create
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-muted-foreground">
          Open source &middot; Self-hosted &middot; Your photos stay private
        </p>
      </div>
    </div>
  )
}
