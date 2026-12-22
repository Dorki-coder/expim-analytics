import { loadSqlTexts, openDb } from '../core/db.js'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale, EXPENSE_KINDS, InputError, seed } from '../core/operations.js'
import { getCatalog, getReport } from '../core/reports.js'
import { day, isoDate, parseRubles } from './format.js'
import { clearBytes, loadBytes, saveBytes } from './storage.js'
import { renderDashboard, renderDetails, renderForm, renderNotice } from './views.js'

const main = document.querySelector('#main')
const notice = document.querySelector('#notice')
const period = document.querySelector('#period')
const detailsDialog = document.querySelector('#details')
const formDialog = document.querySelector('#form')

const view = { from: null, to: null, grouping: 'product', tab: 'sales' }
const today = isoDate(new Date())
let db
let report

start().catch(showFatalError)

async function start() {
  const [SQL, sqlTexts, savedBytes] = await Promise.all([
    initSqlJs({ locateFile: (file) => `vendor/sql.js/${file}` }),
    loadSqlTexts(readText),
    loadBytes(),
  ])
  db = openDb(SQL, sqlTexts, savedBytes)
  if (!savedBytes) await seedDemoData()

  document.addEventListener('click', onClick)
  period.addEventListener('change', onPeriodChange)
  formDialog.addEventListener('submit', onFormSubmit)
  render()
}

async function seedDemoData() {
  const [catalog, ...feeds] = await Promise.all(['data/seed.json', 'data/ozon.json', 'data/wb.json'].map(async (path) => JSON.parse(await readText(path))))
  seed(db, { catalog, feeds })
}

function render() {
  report = getReport(db, view)
  main.innerHTML = renderDashboard(report, { ...view, ...labels() })
  period.elements.from.value = view.from ?? ''
  period.elements.to.value = view.to ?? ''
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
  if (event.target === detailsDialog || event.target === formDialog) return event.target.close() // щелчок мимо окна
  const button = event.target.closest('[data-action]')
  if (!button) return
  const { action, name, value, from, to, ...filter } = button.dataset

  if (action === 'details') {
    detailsDialog.innerHTML = renderDetails(report, filter, labels())
    detailsDialog.showModal()
  }
  if (action === 'add-sale') openForm('sale')
  if (action === 'add-receipt') openForm('receipt')
  if (action === 'close') button.closest('dialog').close()
  if (action === 'hide-notice') notice.innerHTML = ''
  if (action === 'set-view') setView({ [name]: value }, `[data-name="${name}"][data-value="${value}"]`)
  if (action === 'set-period') setView({ from: from || null, to: to || null }, `[data-action="set-period"][data-from="${from}"]`)
  if (action === 'all-time') setView({ from: null, to: null })
  if (action === 'reset') reset().catch(showFatalError)
}

// После перерисовки возвращаем фокус на ту же кнопку, чтобы работала клавиатура.
function setView(changes, focusSelector) {
  Object.assign(view, changes)
  render()
  if (focusSelector) document.querySelector(focusSelector).focus()
}

function onPeriodChange() {
  let from = period.elements.from.value || null
  let to = period.elements.to.value || null
  if (from && to && from > to) [from, to] = [to, from]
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
  render()
  const allSales = getReport(db, {}).sales
  notice.innerHTML = renderNotice({
    type,
    profitBefore,
    profitAfter: allTimeProfit(),
    changed: changed.map((change) => ({ ...change, sale: allSales.find((sale) => sale.sale_id === change.saleId) })),
    hiddenByPeriod: (view.from && operation.date < view.from) || (view.to && operation.date > view.to),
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
  return /^\d{1,9}$/.test(text.trim()) ? Number(text) : NaN
}

async function readText(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Не загрузился файл ${path}: ${response.status}`)
  return response.text()
}

function showFatalError(error) {
  console.error(error)
  main.innerHTML = '<p class="fatal" role="alert"></p>'
  main.firstChild.textContent = `Что-то сломалось, цифры не показываем, чтобы не ввести в заблуждение. ${error.message}`
}
