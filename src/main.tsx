import { createRoot } from 'react-dom/client'
import './index.css'
import './theme/theme.ts'
import App from './App.tsx'
import { Provider } from 'react-redux'
import { store } from './store/store.ts'
import I18nProvider from './i18n/I18nProvider.tsx'
import { installPreloadRecovery } from './utils/preloadRecovery.ts'
import { getLang, loadDictionaries } from './i18n/i18n.ts'
import { startMetrika } from './analytics/metrika.ts'
import { captureHandoffFromLocation } from './exportPackage/handoffUrl.ts'
import { preloadRoute } from './navigation/routeChunks.ts'
import { installPrivateLinkMeta } from './seo/privateLinkMeta.ts'
import { installAppHeight } from './utils/appHeight.ts'

installPreloadRecovery()
// Высота каркаса — видимая область окна (планшеты: dvh бывает больше видимого)
installAppHeight()
// P5: /p/{token} — noindex и no-referrer до любых запросов
installPrivateLinkMeta()
// C6: #handoff=<токен> во фрагменте адреса Фабрики — сверить и убрать из адреса до старта Метрики (init, Вебвизор)
captureHandoffFromLocation()
// Яндекс Метрика — только при VITE_YM_ID, не для ботов и пререндера и только после согласия на cookie
startMetrika()

// Для en/zh сначала подгружаем словари (отдельный чанк), иначе первый кадр был бы на русском.
// Чанк страницы (справочник, Инструкция) — параллельно и тоже до первого рендера: до этого виден пререндер,
// а не пустая область с индикатором. Чанк не загрузился — рендерим как раньше (Suspense и preloadRecovery).
const ready = Promise.all([
  getLang() === 'ru' ? undefined : loadDictionaries(),
  preloadRoute(location.pathname).catch(() => undefined),
])

void ready.then(() => createRoot(document.getElementById('root')!).render(
    <Provider store={store}>
      <I18nProvider>
        <App />
      </I18nProvider>
    </Provider>,
))
