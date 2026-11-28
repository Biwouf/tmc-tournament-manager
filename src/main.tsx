import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { ToastProvider } from './components/ui/Toast'

// Routeur « de données » : `useBlocker` (garde des modifications non publiées) l'exige. Une seule
// route « splat » : les `<Routes>` d'`App` continuent de tout router comme sous `BrowserRouter`.
const router = createBrowserRouter([
  { path: '*', element: <ToastProvider><App /></ToastProvider> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
