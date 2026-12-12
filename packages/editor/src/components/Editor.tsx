import { useEffect } from 'react'
import { useProjectStore } from '@/store'
import { useShortcuts } from '@/lib/useShortcuts'
import { Header } from './Header'
import { PhotoLibrary } from './PhotoLibrary'
import { SpreadCanvas } from './SpreadCanvas'
import { SpreadNavigator } from './SpreadNavigator'
import { PropertiesPanel } from './PropertiesPanel'
import { Preview } from './Preview'

export function Editor() {
  const viewMode = useProjectStore((s) => s.editor.viewMode)

  useShortcuts(viewMode === 'edit')

  // Lock the document while editing, so it can't scroll past the UI (see index.css)
  useEffect(() => {
    if (viewMode !== 'edit') return
    document.documentElement.classList.add('editor-open')
    return () => document.documentElement.classList.remove('editor-open')
  }, [viewMode])

  if (viewMode === 'preview') {
    return <Preview />
  }

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      <Header />

      <div className="flex-1 flex min-h-0">
        {/* Photo Library Sidebar */}
        <PhotoLibrary />

        {/* Main Canvas Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <SpreadCanvas />
          <SpreadNavigator />
        </div>

        {/* Properties Panel */}
        <PropertiesPanel />
      </div>
    </div>
  )
}
