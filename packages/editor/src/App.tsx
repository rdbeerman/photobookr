import { useProjectStore } from '@/store'
import { Editor } from '@/components/Editor'
import { Welcome } from '@/components/Welcome'

export function App() {
  const project = useProjectStore((s) => s.project)

  if (!project) {
    return <Welcome />
  }

  return <Editor />
}
