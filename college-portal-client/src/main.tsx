import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { printRecruitingCat } from './components/ambient/consoleCat'
import { startAppVersionWatcher } from './services/appVersion'

document.documentElement.classList.add('dark')

// Пасхалка для тех, кто открыл F12: рекрутинг-кот.
printRecruitingCat()

// Проверка версии сама перезагрузит страницу после активации нужного воркера.
// Пустой onNeedReload отключает независимую перезагрузку Workbox.
registerSW({ immediate: true, onNeedReload: () => {} })
startAppVersionWatcher()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
