import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './book.css'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
