import { loadSqlTexts, openDb } from '../core/db.js'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale, EXPENSE_KINDS, InputError, seed } from '../core/operations.js'
import { getCatalog, getReconciliation, getReport } from '../core/reports.js'
import { message } from './components.js'
import { day, escapeHtml, isoDate, parseRubles } from './format.js'
import { loadBytes, saveBytes } from './storage.js'
import { renderCheck, renderDashboard, renderDetails, renderForm, renderNotice, renderPreview, renderResetNotice } from './views.js'

const main = document.querySelector('#main')
const notice = document.querySelector('#notice')
const period = document.querySelector('#period')
const periodError = document.querySelector('#period-error')
const detailsDialog = document.querySelector('#details')
const formDialog = document.querySelector('#form')

const view = { from: null, to: null, grouping: 'product', tab: 'sales' }
const today = isoDate(new Date())
let SQL
let sqlTexts
let db
let report
let reconciliation
let bytesBeforeChange // для «Отменить»

start().catch(showFatalError)

async function start() {
  // Раньше всего остального: если сохранённая база не открылась, кнопка сброса должна работать.
  document.addEventListener('click', onClick)
  let savedBytes
  ;[SQL, sqlTexts, savedBytes] = await Promise.all([
    initSqlJs({ locateFile: (file) => `vendor/sql.js/${file}` }),
    loadSqlTexts(readText),
    loadBytes(),
  ])
  db = savedBytes ? openDb(SQL, sqlTexts, savedBytes) : await createDemoDb()

  period.addEventListener('change', onPeriodChange)
  formDialog.addEventListener('submit', onFormSubmit)
  formDialog.addEventListener('input', onFormInput)
  refresh()
}

async function createDemoDb() {
  const [catalog, ...feeds] = await Promise.all(['data/seed.json', 'data/ozon.json', 'data/wb.json'].map(async (path) => JSON.parse(await readText(path))))
  const demo = openDb(SQL, sqlTexts)
  seed(demo, { catalog, feeds }, today)
  return demo
}

// Данные изменились: пересчитать сверку и перерисовать.
function refresh() {
  reconciliation = getReconciliation(db)
  document.querySelector('#check').innerHTML = renderCheck(reconciliation)
  render()
}

function render() {
  report = getReport(db, view)
  main.removeAttribute('aria-busy')
  main.innerHTML = renderDashboard(report, { ...view, ...labels(), reconciliation })
  periodError.textContent = ''
  document.querySelector('#presets').innerHTML = presets().map(({ name, from, to }) => `
    <button type="button" data-action="set-period" data-from="${from ?? ''}" data-to="${to ?? ''}" aria-pressed="${from === view.from && to === view.to}">${name}</button>`).join('')
}

function presets() {
  const daysAgo = (count) => {
    const date = new Date()
    date.setDate(date.getDate() - count)
    return isoDate(date)
  }
  return [
    { name: 'Вчера', from: daysAgo(1), to: daysAgo(1) },
    { name: '7 дней', from: daysAgo(6), to: today },
    { name: 'Месяц', from: `${today.slice(0, 7)}-01`, to: today },
    { name: 'Всё время', from: null, to: null },
  ]
}

function labels() {
  const { from, to } = view
  let periodText = 'за всё время'
  if (from && to) periodText = from === to ? `за ${day(from)}` : `с ${day(from)} по ${day(to)}`
  else if (from) periodText = `с ${day(from)}`
  else if (to) periodText = `по ${day(to)}`
  return { periodText, stockDate: to && to < today ? to : today }
}

function onClick(event) {
  if (event.target === detailsDialog) return detailsDialog.close() // щелчок мимо окна; форму так не закрываем, чтобы не терять ввод
  const button = event.target.closest('[data-action]')
  if (!button) return
  const { action, name, value, from, to, tip, ...filter } = button.dataset

  if (action === 'reset') return reset().catch(showFatalError)
  if (!db) return
  if (action === 'details') {
    detailsDialog.innerHTML = renderDetails(report, filter, labels())
    detailsDialog.showModal()
  }
  if (action === 'add-sale') openForm('sale')
  if (action === 'add-receipt') openForm('receipt')
  if (action === 'close') button.closest('dialog').close()
  if (action === 'hide-notice') notice.innerHTML = ''
  if (action === 'undo') undo().catch(showFatalError)
  if (action === 'set-view') setView({ [name]: value }, `[data-name="${name}"][data-value="${value}"]`)
  if (action === 'set-period') setPeriod(from || null, to || null)
  if (action === 'all-time') setPeriod(null, null)
}

// После перерисовки возвращаем фокус на ту же кнопку, чтобы работала клавиатура.
function setView(changes, focusSelector) {
  Object.assign(view, changes)
  render()
  if (focusSelector) document.querySelector(focusSelector)?.focus()
}

function setPeriod(from, to) {
  period.elements.from.value = from ?? ''
  period.elements.to.value = to ?? ''
  setView({ from, to }, `#presets [data-from="${from ?? ''}"][data-to="${to ?? ''}"]`)
}

// Браузер шлёт change и посреди набора: пустая дата, пока стёрт день, или год 0002, пока вводят 2026.
// Такие значения пропускаем, введённое не трогаем.
function onPeriodChange() {
  if ([period.elements.from, period.elements.to].some((input) => input.validity.badInput)) return
  const from = period.elements.from.value || null
  const to = period.elements.to.value || null
  if ([from, to].some((date) => date && date < '2000')) return
  if (from && to && from > to) {
    periodError.textContent = 'Начало периода позже конца. Отчёт пока за прежний период.'
    return
  }
  setView({ from, to })
}

function openForm(type) {
  formDialog.innerHTML = renderForm(type, getCatalog(db), today)
  formDialog.querySelector('#preview').innerHTML = renderPreview({})
  formDialog.showModal()
  formDialog.querySelector(type === 'sale' ? '[name=unitPrice]' : '[name=unitCost]').focus()
}

// Пока человек печатает, показываем, что получится. Пустая цена не ошибка, её просто ещё не ввели.
function onFormInput() {
  const form = formDialog.querySelector('form')
  markInvalid(form, null)
  const { type, fields, save } = readForm(form)
  const preview = form.querySelector('#preview')
  if (!(fields.unitPrice ?? fields.unitCost).trim()) return void (preview.innerHTML = renderPreview({}))

  try {
    const result = db.dryRun(() => {
      const effect = measure(save)
      const newest = db.get('SELECT MAX(id) AS id FROM sales').id
      return { ...effect, type, sale: type === 'sale' && getReport(db, {}).sales.find((sale) => sale.sale_id === newest) }
    })
    preview.innerHTML = renderPreview(result)
  } catch (error) {
    preview.innerHTML = renderPreview({ error: describeError(error) })
  }
}

async function onFormSubmit(event) {
  event.preventDefault()
  const form = event.target
  const { type, fields, save } = readForm(form)
  const bytes = db.export()

  let effect
  try {
    effect = measure(save)
  } catch (error) {
    form.querySelector('#preview').innerHTML = renderPreview({ error: describeError(error) })
    markInvalid(form, error.field ?? 'qty')
    return
  }

  bytesBeforeChange = bytes
  formDialog.close()
  refresh()
  // Старое поступление видно всегда: из него считаются остатки и себестоимость периода.
  const isHidden = (type === 'sale' && view.from && fields.date < view.from) || (view.to && fields.date > view.to)
  showNotice(renderNotice({ ...effect, type, isHidden }))
  await saveBytes(db.export()).catch(showFatalError)
}

function readForm(form) {
  const { type } = form.dataset
  const fields = Object.fromEntries(new FormData(form))
  const operation = { productId: Number(fields.productId), date: fields.date, qty: parseQty(fields.qty) }
  const save = () => (type === 'sale'
    ? addSale(db, {
        ...operation,
        marketplace: fields.marketplace,
        unitPrice: parseRubles(fields.unitPrice),
        expenses: Object.fromEntries(EXPENSE_KINDS.map((kind) => [kind, parseRubles(fields[kind] || '0')])),
      }, today)
    : addReceipt(db, { ...operation, unitCost: parseRubles(fields.unitCost) }, today))
  return { type, fields, save }
}

// Выполняет запись и собирает, что изменилось: прибыль и себестоимость прежних продаж.
function measure(save) {
  const profitBefore = allTimeProfit()
  const changed = save()
  const { sales, total } = getReport(db, {})
  return {
    profitBefore,
    profitAfter: total?.profit ?? 0,
    changed: changed.map((change) => ({ ...change, sale: sales.find((sale) => sale.sale_id === change.saleId) })),
  }
}

function markInvalid(form, name) {
  for (const input of form.elements) input.removeAttribute('aria-invalid')
  const input = name && form.elements[name]
  if (!input) return
  input.setAttribute('aria-invalid', 'true')
  input.focus()
}

function describeError(error) {
  if (error instanceof InputError) return error.message
  if (!(error instanceof NotEnoughStockError)) throw error
  const { sale, missing, isNewSale } = error
  if (isNewSale) {
    const available = sale.qty - missing
    return `На ${day(sale.date)} на складе ${available === 0 ? 'этого товара нет' : `только ${available} шт`}. Уменьшите количество или сначала добавьте поступление.`
  }
  return `Тогда не хватит ${missing} шт для уже проведённой продажи ${sale.external_id} от ${day(sale.date)}. Сначала добавьте поступление или выберите дату позже.`
}

async function reset() {
  bytesBeforeChange = db?.export()
  db = await createDemoDb()
  await saveBytes(db.export())
  refresh()
  showNotice(bytesBeforeChange ? renderResetNotice() : '')
}

async function undo() {
  db = openDb(SQL, sqlTexts, bytesBeforeChange)
  notice.innerHTML = message('<p>Последнее действие отменено.</p>')
  refresh()
  await saveBytes(bytesBeforeChange)
}

function showNotice(html) {
  notice.innerHTML = html
  window.scrollTo({ top: 0 })
}

function allTimeProfit() {
  return getReport(db, {}).total?.profit ?? 0
}

function parseQty(text) {
  const digits = text.replace(/\s/g, '')
  return /^\d{1,9}$/.test(digits) ? Number(digits) : NaN
}

async function readText(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Не загрузился файл ${path}: ${response.status}`)
  return response.text()
}

function showFatalError(error) {
  console.error(error)
  main.innerHTML = `<div class="wide">${message(`
    <p><b>Не получилось открыть или сохранить данные, поэтому цифры не показываем.</b></p>
    <p>Обновите страницу. Если не поможет, нажмите «Вернуть исходные данные» внизу.</p>
    <p><small>Для разработчика: ${escapeHtml(error.message)}</small></p>`, { isBad: true })}</div>`
}
