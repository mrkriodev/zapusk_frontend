import { FileSearch, FolderOpen, Info, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { getLocale, t } from '../../../../../i18n/i18n'
import { MAX_KOMPAS_CAD_BYTES, type KompasCadResult } from '../../../../../workers/kompasCadTypes'
import { MAX_LOCAL_PDF_BYTES, type LocalPdfResult } from '../../../../../workers/localPdfTypes'

const CAD_TIMEOUT_MS = 15_000
const PDF_TIMEOUT_MS = 3_000
const CAD_TYPES = ['cdw', 'spw', 'frw'] as const
const RESULT_GRID = 'grid min-w-0 grid-cols-2 gap-x-3 gap-y-1.5 [overflow-wrap:anywhere]'
type DocumentType = typeof CAD_TYPES[number] | 'pdf'
type ReaderError = 'unsupported' | 'corrupt' | 'limit' | 'runtime' | 'timeout' | 'extension'
type Result = LocalPdfResult | KompasCadResult
type Reply =
  | { kind: 'result'; result: Result }
  | { kind: 'error'; code: Exclude<ReaderError, 'timeout' | 'extension'> }
type FileInfo = { name: string; size: number }
type ReaderState =
  | { kind: 'empty' }
  | { kind: 'loading'; file: FileInfo }
  | { kind: 'error'; file: FileInfo; code: ReaderError }
  | { kind: 'result'; file: FileInfo; extension: DocumentType; result: Result }
type Job = { worker: Worker | null; deadline: ReturnType<typeof setTimeout> }

const ERROR_TEXT: Record<ReaderError, string> = {
  extension: 'Расширение файла не подходит для этого поля.',
  unsupported: 'Эта версия или структура файла не поддерживается.',
  corrupt: 'Структура файла повреждена или не распознана.',
  limit: 'Превышен допустимый размер файла или лимит распаковки.',
  runtime: 'Не удалось запустить локальное чтение в этом браузере.',
  timeout: 'Чтение остановлено: превышен лимит времени.',
}

const TITLE_FIELDS: Record<string, string> = {
  oboznachenie: 'Обозначение',
  naimenovanie: 'Наименование',
  material: 'Материал',
  massa: 'Масса',
  masshtab: 'Масштаб',
  list: 'Лист',
  listov: 'Всего листов',
  razrabotal: 'Разработал',
  proveril: 'Проверил',
  n_kontrol: 'Нормоконтроль',
  utverdil: 'Утвердил',
  organizaciya: 'Организация',
  litera: 'Литера',
  format: 'Формат',
}

// Keep untrusted text confined to a text node; remove display-changing bidi controls.
function plain(value: string) {
  return value.slice(0, 320).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
}

function formatBytes(bytes: number) {
  const amount = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 })
  return bytes >= 1024 * 1024
    ? `${amount.format(bytes / (1024 * 1024))} MiB`
    : bytes >= 1024
      ? `${amount.format(bytes / 1024)} KiB`
      : `${amount.format(bytes)} B`
}

function CadResult({ data, extension }: { data: KompasCadResult; extension: Exclude<DocumentType, 'pdf'> }) {
  const fields = Object.entries(TITLE_FIELDS).flatMap(([key, label]) => {
    const field = data.title_block[key]
    return field ? [{ label, value: field.value }] : []
  })
  const dimensions = data.dimensions.slice(0, 60)
  return (
    <div className="space-y-3">
      <dl className={RESULT_GRID}>
        <dt className="text-muted">{t('Контейнер')}</dt>
        <dd className="font-medium">{data.container.kind.toUpperCase()}{data.container.kf_version == null ? '' : ` · ${data.container.kf_version}`}</dd>
        <dt className="text-muted">{t('Прочитано блоков')}</dt>
        <dd className="font-medium">{data.container.blobs}</dd>
      </dl>
      {extension === 'frw' ? <p className="text-ink-2">{t('Для FRW проверяется только контейнер. Содержимое фрагмента не читается.')}</p> : (
        <>
          {fields.length > 0 && (
            <section className="border-t border-line pt-3">
              <h3 className="mb-2 font-semibold">{t('Основная надпись')}</h3>
              <dl className={RESULT_GRID}>
                {fields.map(({ label, value }) => (
                  <div key={label} className="contents">
                    <dt className="text-muted">{t(label)}</dt>
                    <dd className="min-w-0 break-words font-medium"><bdi>{plain(value)}</bdi></dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {dimensions.length > 0 && (
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer rounded-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent">
                {t('Размерные записи ({count})', { count: data.dimensions.length })}
              </summary>
              <ul className="mt-2 flex flex-wrap gap-2">
                {dimensions.map((dimension, index) => (
                  <li key={index} className="max-w-full break-words rounded-lg bg-panel-2 px-2.5 py-1 font-mono">
                    <bdi>{plain(dimension.nominal_text ?? dimension.prefix_text ?? '')}{dimension.tolerance?.source.kind === 'separate_text' ? ` · ${plain(dimension.tolerance.text)}` : ''}</bdi>
                  </li>
                ))}
              </ul>
              {data.dimensions.length > dimensions.length && <p className="mt-2 text-muted">{t('Показаны только первые 60 записей.')}</p>}
            </details>
          )}
          {fields.length === 0 && dimensions.length === 0
            ? <p className="text-ink-2">{t('Контейнер прочитан, но знакомых записей не найдено. Это не означает, что файл пуст.')}</p>
            : <p className="border-t border-line pt-3 text-ink-2">{t('Поля распознаны частично. Сверяйте значения с исходным чертежом.')}</p>}
        </>
      )}
    </div>
  )
}

function DocumentSlot({ pdf }: { pdf: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const pickButton = useRef<HTMLButtonElement>(null)
  const active = useRef<Job | null>(null)
  const [state, setState] = useState<ReaderState>({ kind: 'empty' })
  const allowed = pdf ? ['pdf'] as const : CAD_TYPES
  const title = pdf ? 'PDF-эталон' : 'Документ КОМПАС'

  function stop(job: Job | null) {
    if (!job) return
    clearTimeout(job.deadline)
    if (job.worker) {
      job.worker.onmessage = null
      job.worker.onerror = null
      job.worker.onmessageerror = null
      job.worker.terminate()
    }
    if (active.current === job) active.current = null
  }

  useEffect(() => () => stop(active.current), [])

  function reset() {
    stop(active.current)
    if (input.current) input.current.value = ''
    setState({ kind: 'empty' })
    pickButton.current?.focus()
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!selected) return
    stop(active.current)
    const file = { name: plain(selected.name), size: selected.size }
    const suffix = selected.name.split('.').at(-1)?.toLowerCase()
    const extension = selected.name.includes('.') && allowed.find(type => type === suffix)
    if (!extension) {
      setState({ kind: 'error', file, code: 'extension' })
      return
    }
    if (file.size === 0 || file.size > (extension === 'pdf' ? MAX_LOCAL_PDF_BYTES : MAX_KOMPAS_CAD_BYTES)) {
      setState({ kind: 'error', file, code: file.size === 0 ? 'corrupt' : 'limit' })
      return
    }

    setState({ kind: 'loading', file })
    const finish = (reply: Reply | { kind: 'error'; code: 'timeout' }) => {
      if (active.current !== job) return
      stop(job)
      setState(reply.kind === 'error'
        ? { kind: 'error', file, code: reply.code }
        : { kind: 'result', file, extension, result: reply.result })
    }
    const job: Job = {
      worker: null,
      deadline: setTimeout(() => finish({ kind: 'error', code: 'timeout' }), extension === 'pdf' ? PDF_TIMEOUT_MS : CAD_TIMEOUT_MS),
    }
    active.current = job
    try {
      const buffer = await selected.arrayBuffer()
      if (active.current !== job) return
      const worker = extension === 'pdf'
        ? new Worker(new URL('../../../../../workers/localPdf.worker.ts', import.meta.url), { type: 'module' })
        : new Worker(new URL('../../../../../workers/kompasCad.worker.ts', import.meta.url), { type: 'module' })
      job.worker = worker
      worker.onmessage = ({ data }: MessageEvent<Reply>) => finish(data)
      worker.onmessageerror = () => finish({ kind: 'error', code: 'runtime' })
      worker.onerror = (error) => {
        error.preventDefault()
        finish({ kind: 'error', code: 'runtime' })
      }
      worker.postMessage({ kind: 'parse', buffer, extension }, [buffer])
    } catch {
      finish({ kind: 'error', code: 'runtime' })
    }
  }

  return (
    <section aria-label={t(title)} className="min-w-0 rounded-2xl border border-line bg-panel p-3.5 text-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t(title)}</h3>
        <div className="flex flex-wrap gap-1">
          {allowed.map(type => <span key={type} className="rounded-md border border-line bg-card px-1.5 py-0.5 font-mono text-xs font-medium text-ink-2">.{type}</span>)}
        </div>
      </div>
      <p className="mt-2 text-ink-2">{t(pdf
        ? 'Версия и признаки структуры. Страницы не открываются, файлы не сравниваются.'
        : 'CDW и SPW: основная надпись и известные размерные записи. FRW: только контейнер.')}</p>
      <p className="mt-1 text-xs text-muted">{t('До {size} MiB.', { size: pdf ? 16 : 8 })}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={input} type="file" className="hidden" aria-label={t('Выбрать файл')} onChange={event => void onFile(event)}
          accept={allowed.map(type => `.${type}`).join(',')} />
        <button ref={pickButton} type="button" onClick={() => input.current?.click()} className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${pdf ? 'border border-line-strong bg-card text-ink hover:bg-panel-2' : 'bg-ink text-surface hover:bg-ink-2'}`}>
          <FolderOpen aria-hidden="true" size={17} />
          {t(state.kind === 'empty' ? 'Выбрать файл' : 'Другой файл')}
        </button>
        {state.kind !== 'empty' && (
          <button type="button" onClick={reset} className="min-h-11 rounded-full border border-line-strong px-4 font-medium text-ink hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent">
            {t(state.kind === 'loading' ? 'Остановить чтение' : 'Сбросить файл')}
          </button>
        )}
      </div>

      {state.kind !== 'empty' && (
        <div className="mt-3 rounded-xl border border-line bg-card p-3 text-sm">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <p className="min-w-0 break-all font-medium" data-testid="local-doc-filename"><bdi>{state.file.name}</bdi></p>
            <p className="shrink-0 text-xs tabular-nums text-muted">{formatBytes(state.file.size)}</p>
          </div>
          <div role={state.kind === 'error' ? 'alert' : 'status'} className={`mb-2 font-semibold ${state.kind === 'error' ? 'text-danger' : 'text-ink'}`}>
            {state.kind === 'loading' ? t('Читаем файл в браузере…')
              : state.kind === 'error' ? t(ERROR_TEXT[state.code])
                : t(state.extension === 'pdf' ? 'Базовые признаки PDF найдены' : 'Контейнер КОМПАС прочитан')}
          </div>
          {state.kind === 'result' && ('xref' in state.result ? (
            <div>
              <dl className={RESULT_GRID}>
                <dt className="text-muted">{t('Версия PDF')}</dt>
                <dd className="font-medium">{state.result.version}</dd>
                <dt className="text-muted">{t('Перекрёстные ссылки')}</dt>
                <dd className="font-medium">{t(state.result.xref === 'table' ? 'Таблица xref' : 'Поток xref')}</dd>
              </dl>
              <p className="mt-3 border-t border-line pt-3 text-ink-2">{t('Страницы не открывались. Наличие этих признаков не подтверждает целостность PDF.')}</p>
            </div>
          ) : state.extension !== 'pdf' && <CadResult data={state.result} extension={state.extension} />)}
        </div>
      )}
    </section>
  )
}

export default function LocalDocumentReader() {
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  function close() {
    dialog.current?.close()
    setOpen(false)
    opener.current?.focus()
  }

  return (
    <>
      <button ref={opener} type="button" onClick={() => { dialog.current?.showModal(); setOpen(true) }} aria-haspopup="dialog"
        aria-label={t('Локальный файл')} title={t('Локальный файл')}
        className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-medium text-ink-2 hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent sm:px-3">
        <FolderOpen aria-hidden="true" size={18} strokeWidth={1.7} />
        <span className="hidden sm:inline">{t('Локальный файл')}</span>
      </button>
      <dialog ref={dialog} onCancel={event => { event.preventDefault(); close() }} aria-labelledby="local-doc-title"
        className="thin-scroll fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-3xl border border-line bg-card p-5 text-ink shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-ink">
            <FileSearch aria-hidden="true" size={22} strokeWidth={1.65} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="local-doc-title" className="text-lg font-semibold leading-tight tracking-tight sm:text-xl">{t('Локальное чтение файлов')}</h2>
            <p className="mt-1 text-sm text-muted">{t('Файлы не добавляются в чат и не отправляются на сервер.')}</p>
          </div>
          <button type="button" aria-label={t('Закрыть')} onClick={close}
            className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent">
            <X aria-hidden="true" size={20} />
          </button>
        </div>

        {/* T177: предупреждение про HTTP — только там, где сайт открыт по HTTP (test.zapusk.io); на zapusk.io (HTTPS) не нужно */}
        {window.location.protocol === 'http:' && <aside className="mb-4 flex gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-sm text-ink">
          <Info aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-warning" />
          <div>
            <p className="font-semibold">{t('Только открытые или учебные файлы: тестовый сайт работает по HTTP.')}</p>
            <p className="mt-0.5 text-ink-2">{t('Не выбирайте конфиденциальные документы.')}</p>
          </div>
        </aside>}
        {open && <div className="grid items-start gap-3 sm:grid-cols-2"><DocumentSlot pdf={false} /><DocumentSlot pdf /></div>}
      </dialog>
    </>
  )
}
