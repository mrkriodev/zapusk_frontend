import { defineConfig, mergeConfig, type UserConfig } from 'vite'
// Ставится без записи в package.json: npm i --no-save vite-plugin-istanbul (см. e2e/coverage/run.sh)
import istanbul from 'vite-plugin-istanbul'
import base from '../../vite.config'

/** Сборка сайта со счётчиками покрытия — только для измерения (e2e/coverage/run.sh). На сервер не попадает. */
export default defineConfig(async (env) => {
  const site = await (base as unknown as (e: typeof env) => UserConfig | Promise<UserConfig>)(env)
  return mergeConfig(site, {
    plugins: [istanbul({ include: 'src/**/*.{ts,tsx}', exclude: ['src/i18n/dict/**', 'src/types/**', 'src/**/testData.ts'], extension: ['.ts', '.tsx'], forceBuildInstrument: true, requireEnv: false })],
  })
})
