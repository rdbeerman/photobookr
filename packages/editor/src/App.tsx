import { useProjectStore } from '@/store'
import { Editor } from '@/components/Editor'
import { Welcome } from '@/components/Welcome'
import { Dialogs } from '@/components/Dialogs'

export function App() {
  const project = useProjectStore((s) => s.project)

  return (
    <>
      {project ? <Editor /> : <Welcome />}
      <Dialogs />
    </>
  )
}
