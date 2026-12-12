import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { storage } from '@/lib/storage'
import { PROJECT_EXTENSION } from '@/lib/projectFile'
import { createBook, deleteBook, openBook, openProjectFile } from '@/lib/projectActions'
import { showAlert, showConfirm } from '@/lib/dialogs'
import type { BookSummary } from '@/types'

const editedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function Welcome() {
  const [title, setTitle] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [books, setBooks] = useState<BookSummary[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(() => {
    storage.listProjects().then(setBooks, (error) => console.error('Could not list books:', error))
  }, [])
  useEffect(refresh, [refresh])

  const handleCreate = () => {
    if (title.trim()) {
      createBook(title.trim())
    }
  }

  const handleDelete = async (book: BookSummary) => {
    const ok = await showConfirm({
      title: `Delete "${book.title}"?`,
      message: 'The book and its photos are removed from this browser. Backup files you downloaded are not affected.',
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteBook(book.id)
    } catch (error) {
      console.error('Delete failed:', error)
      showAlert({ title: 'Could not delete the book' })
    }
    refresh()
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

        {/* Books in this browser */}
        {books.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Your books</h2>
            <ul className="rounded-xl border border-border divide-y divide-border overflow-hidden">
              {books.map((book) => (
                <li key={book.id} className="group flex items-center hover:bg-muted/50 transition-colors">
                  <button onClick={() => openBook(book.id)} className="flex-1 min-w-0 px-4 py-3 text-left">
                    <div className="font-medium truncate">{book.title}</div>
                    <div className="text-xs text-muted-foreground">
                      Edited {editedFormat.format(new Date(book.updatedAt))} · {book.photoCount}{' '}
                      {book.photoCount === 1 ? 'photo' : 'photos'}
                    </div>
                  </button>
                  <button
                    onClick={() => handleDelete(book)}
                    className={cn(
                      'mr-2 p-2 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-muted',
                      'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity'
                    )}
                    title="Delete book"
                    aria-label={`Delete ${book.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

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
                  <div className="font-medium">Open Backup</div>
                  <div className="text-sm text-muted-foreground">
                    Add a book from a {PROJECT_EXTENSION} file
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
          Books are saved in this browser &middot; Your photos stay private
          <br />
          Download a backup to keep a book safe or move it to another computer
        </p>
      </div>
    </div>
  )
}
