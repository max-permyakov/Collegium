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

// Регистрируем service worker: без него браузер не предложит установку PWA.
//
// `onNeedReload` обязателен, даже пустой. Сборка идёт в режиме `autoUpdate`, и
// без этого колбэка workbox-window сам делает `window.location.reload()`, как
// только активируется воркер новой сборки — то есть страница мигает в тот
// момент, когда её читают (а воркер с `skipWaiting` активируется сразу после
// любого деплоя). Глушим автоматику: `startAppVersionWatcher` применит
// обновление сам и только на скрытой вкладке.
registerSW({ immediate: true, onNeedReload: () => {} })

// Даже давно открытая вкладка подхватывает новый деплой, но перезагружается
// лишь когда пользователь ушёл на другую вкладку — без мигания на глазах.
startAppVersionWatcher()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)