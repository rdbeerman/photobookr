import { useProjectStore } from '@/store'
import { Header } from './Header'
import { PhotoLibrary } from './PhotoLibrary'
import { SpreadCanvas } from './SpreadCanvas'
import { SpreadNavigator } from './SpreadNavigator'
import { PropertiesPanel } from './PropertiesPanel'
import { Preview } from './Preview'

export function Editor() {
  const viewMode = useProjectStore((s) => s.editor.viewMode)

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
