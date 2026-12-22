import { loadSqlTexts, openDb } from '../core/db.js'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale, EXPENSE_KINDS, InputError, seed } from '../core/operations.js'
import { getCatalog, getReconciliation, getReport } from '../core/reports.js'
import { dateRange, message } from './components.js'
import { day, escapeHtml, isoDate, parseRubles } from './format.js'
import { closeDialog, createToaster, transition } from './motion.js'
import { loadBytes, saveBytes } from './storage.js'
import { renderCheck, renderDashboard, renderDetails, renderForm, renderNotice, renderPreview, renderResetNotice, renderUndoNotice, stockText } from './views.js'
import './widgets.js'

const main = document.querySelector('#main')
const toaster = createToaster(document.querySelector('#toasts'))
const period = document.querySelector('#period')
const detailsDialog = document.querySelector('#details')
const formDialog = document.querySelector('#form')

const view = { from: null, to: null, grouping: 'product', tab: 'sales' }
const today = isoDate(new Date())
let SQL
let sqlTexts
let db
let report
let reconciliation
let allDays // прибыль по дням за всё время: для графика и отметок в календаре
let formStock
let touchedFields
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

  period.innerHTML = `<div class="toggle" role="group" aria-label="Готовые периоды">${presets().map(({ name, from, to }) => `
    <button type="button" data-action="set-period" data-from="${from ?? ''}" data-to="${to ?? ''}">${name}</button>`).join('')}</div>${dateRange(today)}`
  period.addEventListener('pick', ({ detail }) => setView(detail))
  formDialog.addEventListener('submit', onFormSubmit)
  formDialog.addEventListener('input', () => updatePreview())
  // Ошибку показываем, когда человек закончил с полем, а не на первой букве.
  formDialog.addEventListener('focusout', ({ target }) => {
    if (!target.matches('input') || !formDialog.open) return
    touchedFields.add(target.closest('[data-field]').dataset.field)
    updatePreview()
  })
  await refresh()
  document.querySelector('.foot').classList.add('is-ready')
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
  allDays = getReport(db, {}).days
  return render()
}

function render() {
  report = getReport(db, view)
  const html = renderDashboard(report, { ...view, ...labels(), reconciliation, allDays })
  return transition(() => {
    const focused = focusedSelector()
    main.innerHTML = html
    main.removeAttribute('aria-busy')
    document.querySelector('#check').innerHTML = renderCheck(reconciliation)
    if (focused) main.querySelector(focused)?.focus({ preventScroll: true })

    const picker = period.querySelector('date-picker')
    picker.marks = new Set(allDays.map((row) => row.day))
    picker.setRange(view.from, view.to)
    for (const button of period.querySelectorAll('[data-action=set-period]')) {
      button.setAttribute('aria-pressed', button.dataset.from === (view.from ?? '') && button.dataset.to === (view.to ?? ''))
    }
  })
}

// Кнопка в фокусе после перерисовки будет новой. Находим её по тем же data-атрибутам, чтобы работала клавиатура.
function focusedSelector() {
  const element = document.activeElement
  if (!main.contains(element)) return null
  return [...element.attributes].filter(({ name }) => name.startsWith('data-') && name !== 'data-tip')
    .map(({ name, value }) => `[${name}="${CSS.escape(value)}"]`).join('')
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
  if (action === 'hide-notice') toaster.hide()
  if (action === 'undo') undo().catch(showFatalError)
  if (action === 'set-view') setView({ [name]: value })
  if (action === 'set-period') setView({ from: from || null, to: to || null })
  if (action === 'all-time') setView({ from: null, to: null })
  if (action === 'toggle-sale') button.setAttribute('aria-expanded', button.getAttribute('aria-expanded') !== 'true')
  if (action === 'pick-days') {
    const isPicked = from === view.from && to === view.to // повторное нажатие возвращает всё время
    setView(isPicked ? { from: null, to: null } : { from, to })
  }
}

function setView(changes) {
  Object.assign(view, changes)
  render()
}

function openForm(type) {
  formStock = getReport(db, {}).stock
  touchedFields = new Set()
  formDialog.innerHTML = renderForm(type, getCatalog(db), formStock, today)
  updatePreview()
  formDialog.showModal()
  formDialog.querySelector('[name=unitPrice], [name=unitCost]').focus()
}

// Пока человек печатает, показываем, что получится, если сохранить.
function updatePreview() {
  const form = formDialog.querySelector('form')
  const { type, fields, save } = readForm(form)
  form.querySelector('#f-productId-note').textContent = stockText(formStock, Number(fields.productId))
  try {
    const result = (fields.unitPrice ?? fields.unitCost).trim() === '' ? {} : db.dryRun(() => {
      const effect = measure(save)
      const newest = db.get('SELECT MAX(id) AS id FROM sales').id
      return { ...effect, sale: type === 'sale' && getReport(db, {}).sales.find((sale) => sale.sale_id === newest) }
    })
    showPreview(form, result)
  } catch (error) {
    showPreview(form, error instanceof NotEnoughStockError || touchedFields.has(error.field) ? { error } : {})
  }
}

// Под полем коротко, что не так. В общем блоке, что делать.
function showPreview(form, result) {
  const problem = result.error && describeError(result.error)
  const preview = form.querySelector('#preview')
  preview.classList.toggle('is-bad', Boolean(problem))
  preview.innerHTML = renderPreview(form.dataset.type, problem ? { error: problem.advice } : result)
  for (const wrapper of form.querySelectorAll('[data-field]')) {
    const isBad = wrapper.dataset.field === problem?.field
    const note = wrapper.querySelector('.field-note')
    wrapper.classList.toggle('is-bad', isBad)
    wrapper.querySelector('input:not([type=hidden])')?.setAttribute('aria-invalid', isBad)
    if (note && wrapper.dataset.field !== 'productId') note.textContent = isBad ? problem.short : note.dataset.hint
  }
}

async function onFormSubmit(event) {
  event.preventDefault()
  if (!formDialog.open) return // второй Enter, пока окно закрывается
  const form = event.target
  const { type, fields, save } = readForm(form)
  const bytes = db.export()

  let effect
  try {
    effect = measure(save)
  } catch (error) {
    touchedFields.add(error.field)
    showPreview(form, { error })
    form.querySelector('.is-bad input:not([type=hidden])')?.focus()
    return
  }

  bytesBeforeChange = bytes
  const saved = saveBytes(db.export()) // раньше анимаций: вкладку могут закрыть сразу
  await closeDialog(formDialog)
  await refresh()
  // Старое поступление видно всегда: из него считаются остатки и себестоимость периода.
  const isHidden = (type === 'sale' && view.from && fields.date < view.from) || (view.to && fields.date > view.to)
  toaster.show(renderNotice({ ...effect, type, isHidden }), { isSticky: effect.changed.length > 0 })
  await saved.catch(showFatalError)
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

// Ошибка для человека: у какого поля, коротко и что делать.
function describeError(error) {
  if (error instanceof InputError) {
    const short = error.message.replace(/^[^:]+: /, '')
    return { field: error.field, short: short[0].toUpperCase() + short.slice(1), advice: 'Исправьте отмеченное поле, и расчёт появится снова.' }
  }
  if (!(error instanceof NotEnoughStockError)) throw error
  const { sale, missing, isNewSale } = error
  if (isNewSale) {
    const available = sale.qty - missing
    return {
      field: 'qty',
      short: available ? `Есть только ${available} шт` : 'Товара ещё нет',
      advice: `На ${day(sale.date)} на складе ${available ? `только ${available} шт` : 'этого товара нет'}. Уменьшите количество или сначала добавьте поступление.`,
    }
  }
  return {
    field: 'date',
    short: 'Товара не хватит',
    advice: `Не хватит ${missing} шт для продажи ${sale.external_id} от ${day(sale.date)}. Сначала добавьте поступление или выберите дату позже.`,
  }
}

async function reset() {
  bytesBeforeChange = db?.export()
  db = await createDemoDb()
  await saveBytes(db.export())
  await refresh()
  if (bytesBeforeChange) toaster.show(renderResetNotice())
}

async function undo() {
  db = openDb(SQL, sqlTexts, bytesBeforeChange)
  await saveBytes(bytesBeforeChange)
  await refresh()
  toaster.show(renderUndoNotice())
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
