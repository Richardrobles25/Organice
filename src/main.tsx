import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './shared/styles/tokens.css'
import './shared/styles/base.css'
import './index.css'
import App from './App.tsx'
import { mantenerActualizada } from './shared/lib/actualizaciones'

mantenerActualizada()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
