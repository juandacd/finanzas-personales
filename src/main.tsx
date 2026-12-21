import React from 'react'
import ReactDOM from 'react-dom/client'
import { AuthProvider } from './lib/AuthContext'
import App from './App'
import AvisosPWA from './components/AvisosPWA'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
      <AvisosPWA />
    </AuthProvider>
  </React.StrictMode>,
)
