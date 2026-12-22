import { loadSqlTexts, openDb } from '../core/db.js'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale, EXPENSE_KINDS, InputError, seed } from '../core/operations.js'
import { getCatalog, getReconciliation, getReport } from '../core/reports.js'
import { day, isoDate, parseRubles } from './format.js'
import { clearBytes, loadBytes, saveBytes } from './storage.js'
import { renderDashboard, renderDetails, renderForm, renderNotice } from './views.js'

const main = document.querySelector('#main')
const notice = document.querySelector('#notice')
const period = document.querySelector('#period')
const periodError = document.querySelector('#period-error')
const detailsDialog = document.querySelector('#details')
const formDialog = document.querySelector('#form')

const view = { from: null, to: null, grouping: 'product', tab: 'sales' }
const today = isoDate(new Date())
let db
let report
let reconciliation

start().catch(showFatalError)

async function start() {
  // Раньше всего остального: если база не открылась, кнопка сброса должна работать.
  document.addEventListener('click', onClick)
  const [SQL, sqlTexts, savedBytes] = await Promise.all([
    initSqlJs({ locateFile: (file) => `vendor/sql.js/${file}` }),
    loadSqlTexts(readText),
    loadBytes(),
  ])
  db = openDb(SQL, sqlTexts, savedBytes)
  if (!savedBytes) await seedDemoData()

  period.addEventListener('change', onPeriodChange)
  formDialog.addEventListener('submit', onFormSubmit)
  reconciliation = getReconciliation(db)
  render()
}

async function seedDemoData() {
  const [catalog, ...feeds] = await Promise.all(['data/seed.json', 'data/ozon.json', 'data/wb.json'].map(async (path) => JSON.parse(await readText(path))))
  seed(db, { catalog, feeds }, today)
}

function render() {
  report = getReport(db, view)
  main.innerHTML = renderDashboard(report, { ...view, ...labels(), reconciliation })
  periodError.textContent = ''
  document.querySelector('#presets').innerHTML = presets().map(({ name, from, to }) => `
    <button type="button" data-action="set-period" data-from="${from ?? ''}" data-to="${to ?? ''}" aria-pressed="${from === view.from && to === view.to}">${name}</button>`).join('')
}

function presets() {
  const weekAgo = new Date()
  weekAgo.setDate(weekAgo.getDate() - 6)
  return [
    { name: 'Весь период', from: null, to: null },
    { name: 'Этот месяц', from: `${today.slice(0, 7)}-01`, to: today },
    { name: '7 дней', from: isoDate(weekAgo), to: today },
  ]
}

function labels() {
  const { from, to } = view
  let periodText = 'за весь период'
  if (from && to) periodText = from === to ? `за ${day(from)}` : `с ${day(from)} по ${day(to)}`
  else if (from) periodText = `с ${day(from)}`
  else if (to) periodText = `по ${day(to)}`
  return { periodText, stockDate: to && to < today ? to : today }
}

function onClick(event) {
  if (event.target === detailsDialog) return detailsDialog.close() // щелчок мимо окна; форму так не закрываем, чтобы не терять ввод
  const button = event.target.closest('[data-action]')
  if (!button) return
  const { action, name, value, from, to, ...filter } = button.dataset
  if (!db && action !== 'reset') return

  if (action === 'details') {
    detailsDialog.innerHTML = renderDetails(report, filter, labels())
    detailsDialog.showModal()
  }
  if (action === 'add-sale') openForm('sale')
  if (action === 'add-receipt') openForm('receipt')
  if (action === 'close') button.closest('dialog').close()
  if (action === 'hide-notice') notice.innerHTML = ''
  if (action === 'set-view') setView({ [name]: value }, `[data-name="${name}"][data-value="${value}"]`)
  if (action === 'set-period') setPeriod(from || null, to || null, `[data-action="set-period"][data-from="${from}"]`)
  if (action === 'all-time') setPeriod(null, null, '[data-action="set-period"]')
  if (action === 'reset') reset().catch(showFatalError)
}

// После перерисовки возвращаем фокус на ту же кнопку, чтобы работала клавиатура.
function setView(changes, focusSelector) {
  Object.assign(view, changes)
  render()
  if (focusSelector) document.querySelector(focusSelector).focus()
}

function setPeriod(from, to, focusSelector) {
  period.elements.from.value = from ?? ''
  period.elements.to.value = to ?? ''
  setView({ from, to }, focusSelector)
}

// Браузер шлёт change и посреди набора: пустая дата, пока стёрт день, или год 0002, пока вводят 2026.
// Такие значения пропускаем, введённое не трогаем.
function onPeriodChange() {
  if ([period.elements.from, period.elements.to].some((input) => input.validity.badInput)) return
  const from = period.elements.from.value || null
  const to = period.elements.to.value || null
  if ([from, to].some((date) => date && date < '2000')) return
  if (from && to && from > to) {
    periodError.textContent = 'Начало периода позже конца, отчёт пока за прежний период.'
    return
  }
  setView({ from, to })
}

function openForm(type) {
  formDialog.innerHTML = renderForm(type, getCatalog(db), today)
  formDialog.showModal()
}

async function onFormSubmit(event) {
  event.preventDefault()
  const form = event.target
  const { type } = form.dataset
  const fields = Object.fromEntries(new FormData(form))
  const operation = { productId: Number(fields.productId), date: fields.date, qty: parseQty(fields.qty) }

  const profitBefore = allTimeProfit()
  let changed
  try {
    changed = type === 'sale'
      ? addSale(db, {
          ...operation,
          marketplace: fields.marketplace,
          unitPrice: parseRubles(fields.unitPrice),
          expenses: Object.fromEntries(EXPENSE_KINDS.map((kind) => [kind, parseRubles(fields[kind] || '0')])),
        }, today)
      : addReceipt(db, { ...operation, unitCost: parseRubles(fields.unitCost) }, today)
  } catch (error) {
    const message = describeError(error)
    if (!message) return showFatalError(error)
    const box = form.querySelector('.form-error')
    box.textContent = message
    box.hidden = false
    return
  }

  formDialog.close()
  reconciliation = getReconciliation(db)
  render()
  const allSales = getReport(db, {}).sales
  notice.innerHTML = renderNotice({
    type,
    profitBefore,
    profitAfter: allTimeProfit(),
    changed: changed.map((change) => ({ ...change, sale: allSales.find((sale) => sale.sale_id === change.saleId) })),
    // Старое поступление видно всегда: из него считаются остатки и себестоимость периода.
    hiddenByPeriod: (type === 'sale' && view.from && operation.date < view.from) || (view.to && operation.date > view.to),
  })
  window.scrollTo({ top: 0, behavior: 'smooth' })
  await saveBytes(db.export()).catch(showFatalError)
}

function describeError(error) {
  if (error instanceof InputError) return error.message
  if (!(error instanceof NotEnoughStockError)) return null
  const { sale, missing, isNewSale } = error
  if (isNewSale) {
    return `Не сохранено: на ${day(sale.date)} не хватает ${missing} шт. На складе было ${sale.qty - missing} из ${sale.qty}. Если товар приходил, сначала добавьте поступление.`
  }
  return `Не сохранено: после этой записи не хватит ${missing} шт для уже проведённой продажи ${sale.external_id} от ${day(sale.date)}.`
}

async function reset() {
  if (!confirm('Удалить все добавленные операции и вернуть исходные данные?')) return
  await clearBytes()
  location.reload()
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
  main.innerHTML = '<p class="fatal" role="alert"></p>'
  main.firstChild.textContent = `Не получилось открыть или сохранить данные, поэтому цифры не показываем. Обновите страницу. Если не поможет, нажмите «Вернуть исходные данные» внизу. Для разработчика: ${error.message}`
}
