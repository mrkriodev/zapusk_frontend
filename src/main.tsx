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

installPreloadRecovery()
// Яндекс Метрика — только при VITE_YM_ID, не для ботов и пререндера и только после согласия на cookie
startMetrika()

// Для en/zh сначала подгружаем словари (отдельный чанк), иначе первый кадр был бы на русском
const ready = getLang() === 'ru' ? Promise.resolve() : loadDictionaries()

void ready.then(() => createRoot(document.getElementById('root')!).render(
    <Provider store={store}>
      <I18nProvider>
        <App />
      </I18nProvider>
    </Provider>,
))
