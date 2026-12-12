import { useEffect, useRef, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { ArchiveRestore, Check, ChevronLeft, Download, Eye, Monitor, Moon, MoreHorizontal, Music, Sun, Trash2, Undo2, Redo2, Upload } from 'lucide-react'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { cn, downloadBlob, slugify } from '@/lib/utils'
import { PROJECT_EXTENSION } from '@/lib/projectFile'
import { SAVE_SHORTCUT_EVENT, closeBook, downloadBackup } from '@/lib/projectActions'
import { showAlert } from '@/lib/dialogs'
import { type Appearance, setAppearance, useAppearance } from '@/lib/appearance'

const APPEARANCES: { value: Appearance; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const menuItem = cn(
  'flex items-center gap-2.5 px-2.5 py-2 rounded-md cursor-default outline-none',
  'data-[highlighted]:bg-muted'
)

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
  const savedFlash = useSaveShortcutFlash()
  const appearance = useAppearance((s) => s.appearance)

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
      {/* Left: back to the shelf + book title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={closeBook}
          className={cn(
            'flex items-center gap-1 pl-1.5 pr-2.5 py-1.5 rounded-lg',
            'text-sm text-muted-foreground hover:text-foreground hover:bg-muted',
            'transition-colors'
          )}
          title="All books"
        >
          <ChevronLeft className="w-4 h-4" />
          Books
        </button>
        <div className="h-4 w-px bg-border" />
        <div className="text-sm font-medium truncate">{project?.meta.title}</div>
        <div
          className={cn(
            'flex items-center gap-1 text-xs whitespace-nowrap transition-colors duration-300',
            savedFlash ? 'text-foreground' : 'text-muted-foreground/70'
          )}
          title="Changes are saved in this browser as you work"
        >
          <Check className="w-3 h-3" />
          Saved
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
        <MusicMenu />

        <DropdownMenu.Root>
          <DropdownMenu.Trigger className={iconButton} title="More" aria-label="More">
            <MoreHorizontal className="w-4 h-4" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={6}
              className="z-[2000] min-w-[220px] rounded-lg border border-border bg-background p-1 shadow-lg"
            >
              <DropdownMenu.Item onSelect={downloadBackup} className={cn(menuItem, 'items-start')}>
                <ArchiveRestore className="w-4 h-4 mt-0.5 text-muted-foreground" />
                <div>
                  <div className="text-sm">Download backup</div>
                  <div className="text-xs text-muted-foreground">
                    A {PROJECT_EXTENSION} file, to keep or open on another computer
                  </div>
                </div>
              </DropdownMenu.Item>

              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">
                Appearance
              </DropdownMenu.Label>
              <DropdownMenu.RadioGroup
                value={appearance}
                onValueChange={(value) => setAppearance(value as Appearance)}
              >
                {APPEARANCES.map(({ value, label, icon: Icon }) => (
                  <DropdownMenu.RadioItem
                    key={value}
                    value={value}
                    // Stay open, so the choice can be compared
                    onSelect={(e) => e.preventDefault()}
                    className={menuItem}
                  >
                    <Icon className="w-4 h-4 text-muted-foreground" />
                    <span className="flex-1 text-sm">{label}</span>
                    <DropdownMenu.ItemIndicator>
                      <Check className="w-4 h-4" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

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

/** Adds, replaces or removes the book's background music (an MP3). */
function MusicMenu() {
  const music = useProjectStore((s) => s.project?.music)
  const setMusic = useProjectStore((s) => s.setMusic)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    if (file.type !== 'audio/mpeg' && !/\.mp3$/i.test(file.name)) {
      showAlert({ title: 'Not an MP3', message: 'Choose an .mp3 file for the music.' })
      return
    }
    try {
      setMusic(await storage.uploadMusic(file))
    } catch (error) {
      console.error('Adding music failed:', error)
      showAlert({
        title: 'Could not add the music',
        message: error instanceof Error ? error.message : 'Please try again.',
      })
    }
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept=".mp3,audio/mpeg"
      className="hidden"
      onChange={(e) => {
        handleFile(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )

  if (!music) {
    return (
      <>
        {input}
        <button
          className={iconButton}
          onClick={() => inputRef.current?.click()}
          title="Add music (MP3)"
          aria-label="Add music"
        >
          <Music className="w-4 h-4" />
        </button>
      </>
    )
  }

  return (
    <>
      {input}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          className={cn(iconButton, 'text-foreground')}
          title={`Music: ${music.filename}`}
          aria-label="Music"
        >
          <Music className="w-4 h-4" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-[2000] w-[240px] rounded-lg border border-border bg-background p-1 shadow-lg"
          >
            <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1">
              <div className="text-xs text-muted-foreground">Music, loops in the book</div>
              <div className="text-sm truncate" title={music.filename}>{music.filename}</div>
            </DropdownMenu.Label>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            <DropdownMenu.Item onSelect={() => inputRef.current?.click()} className={menuItem}>
              <Upload className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm">Replace…</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => setMusic(undefined)} className={menuItem}>
              <Trash2 className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm">Remove music</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  )
}

/** True for a moment after ⌘S, to show that the book is already saved. */
function useSaveShortcutFlash() {
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const onSave = () => {
      setFlash(true)
      clearTimeout(timer)
      timer = setTimeout(() => setFlash(false), 1200)
    }
    window.addEventListener(SAVE_SHORTCUT_EVENT, onSave)
    return () => {
      window.removeEventListener(SAVE_SHORTCUT_EVENT, onSave)
      clearTimeout(timer)
    }
  }, [])
  return flash
}
