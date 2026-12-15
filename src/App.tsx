import { createBrowserRouter, RouterProvider } from 'react-router'
import { Pantalla } from './app/Pantalla'
import { routes } from './app/routes'
import { AuthProvider } from './features/auth'
import { ProveedorNotificaciones } from './features/notifications'
import { supabase } from './shared/lib/supabase'

// Todas las pantallas van dentro de `Pantalla`, que les da la transición de entrada.
const router = createBrowserRouter([{ element: <Pantalla />, children: routes }])

function App() {
  return (
    <AuthProvider client={supabase}>
      <ProveedorNotificaciones>
        <RouterProvider router={router} />
      </ProveedorNotificaciones>
    </AuthProvider>
  )
}

export default App
