// Разметка экрана. Функции получают готовый отчёт и возвращают HTML. Здесь только итоги показанных строк и доли для полосок.
import { cascade, choice, closeButton, columns, dataAttributes, dateInput, field, figure, icon, message, moneyInput, selectBox, stepper, toggle } from './components.js'
import { day, daysBetween, escapeHtml, eachDay, money, month, percent, plainMoney, plural, shortDay } from './format.js'

export const KINDS = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' }
const MAX_DAY_COLUMNS = 45 // дальше столбики по месяцам, иначе они тоньше пальца

export function renderDashboard(report, { grouping, tab, from, to, stockDate, periodText, reconciliation, allDays }) {
  const operations = renderOperations(report, tab, stockDate)
  const stock = renderStock(report.stock, stockDate)
  const days = allDays.length ? renderDays(allDays, { from, to }, !report.total) : ''
  if (!report.total) return renderBrokenCheck(reconciliation) + renderNoSales(periodText) + operations + stock + days
  return renderBrokenCheck(reconciliation)
    + renderResult(report, periodText)
    + renderBreakdown(report, grouping) + stock
    + operations + days
}

function renderResult({ total, insights }, periodText) {
  const isLoss = total.profit < 0
  const share = (value) => percent(total.revenue ? (value / total.revenue) * 100 : null)
  const kinds = Object.keys(KINDS).toSorted((a, b) => total[b] - total[a])
  const rows = [
    { name: 'Выручка', value: total.revenue, tone: 'revenue', share: '100\u00a0%', filter: { metric: 'revenue' } },
    { name: 'Себестоимость', value: -total.cogs, tone: 'cogs', share: share(total.cogs), filter: { metric: 'cogs' } },
    ...kinds.map((kind) => ({ name: KINDS[kind], value: -total[kind], tone: 'expenses', share: share(total[kind]), filter: { metric: 'expenses', kind } })),
    { name: isLoss ? 'Убыток' : 'Прибыль', value: total.profit, tone: isLoss ? 'loss' : 'profit', share: share(total.profit), filter: { metric: 'profit' }, isTotal: true },
  ]
  return `
    <section data-panel="result" class="panel wide result" aria-labelledby="result-title">
      <div>
        <h2 id="result-title">${isLoss ? 'Убыток' : 'Заработали'} ${periodText}</h2>
        ${figure(money(total.profit), { metric: 'profit' }, 'hero')}
        <p class="muted">Маржа ${percent(total.margin_pct)}, ${plural(total.sales_count, 'продажа', 'продажи', 'продаж')}</p>
        ${renderInsights(insights)}
      </div>
      <div>
        <p class="muted">Из чего сложилось. Любая строка и сумма открывается до операций.</p>
        ${cascade(rows, money)}
      </div>
    </section>`
}

function renderInsights({ best, losing, biggestExpense, weakest }) {
  const place = (row) => `${row.product_name}, ${row.marketplace_name}`
  const of = (row) => ({ metric: 'profit', product: row.product_id, marketplace: row.marketplace ?? '' })
  const items = [
    losing && { text: `В минусе <b>${escapeHtml(place(losing))}</b>: ${money(losing.profit)}`, filter: of(losing), isBad: true },
    best && { text: `Больше всего приносит <b>${escapeHtml(best.product_name)}</b>: ${money(best.profit)}`, filter: of(best) },
    biggestExpense && {
      text: `Самый большой расход площадок <b>${KINDS[biggestExpense.kind].toLowerCase()}</b>: ${money(biggestExpense.amount)}`,
      filter: { metric: 'expenses', kind: biggestExpense.kind },
    },
    weakest && { text: `Самая низкая маржа <b>${escapeHtml(place(weakest))}</b>: ${percent(weakest.margin_pct)}`, filter: of(weakest) },
  ].filter(Boolean)
  return `
    <ul class="insights">
      ${items.map(({ text, filter, isBad }) => `
        <li><button type="button" class="${isBad ? 'is-bad' : ''}" data-action="details" ${dataAttributes(filter)}>
          <span>${text}</span>${icon('right')}
        </button></li>`).join('')}
    </ul>`
}

function renderNoSales(periodText) {
  return `
    <section data-panel="result" class="panel wide empty">
      <h2>Продаж ${periodText} нет</h2>
      <p>Остатки на складе показаны ниже. Чтобы увидеть прибыль, выберите период с продажами.</p>
      <button class="button" type="button" data-action="all-time">Показать всё время</button>
    </section>`
}

function renderBreakdown(report, grouping) {
  const byProduct = grouping === 'product'
  const groups = byProduct ? report.products : report.marketplaces
  const childrenOf = (group) => report.productMarketplaces.filter((row) => (
    byProduct ? row.product_id === group.product_id : row.marketplace === group.marketplace
  ))

  const row = (item, name, isChild) => {
    const filter = { product: item.product_id ?? '', marketplace: item.marketplace ?? '' }
    const cell = (label, metric, className = '') => `<td data-label="${label}" class="${className}">${figure(plainMoney(item[metric]), { metric, ...filter })}</td>`
    return `
      <tr class="${isChild ? 'child' : 'group'}">
        <th scope="row">${figure(escapeHtml(name), { metric: 'profit', ...filter })}</th>
        <td class="secondary">${item.qty}</td>
        ${cell('Выручка', 'revenue')}
        ${cell('Себестоимость', 'cogs', 'secondary')}
        ${cell('Расходы', 'expenses')}
        ${cell('Прибыль', 'profit', item.profit < 0 ? 'is-loss' : '')}
        <td data-label="Маржа"><span class="figure-text">${percent(item.margin_pct)}</span></td>
      </tr>`
  }

  return `
    <section data-panel="breakdown" class="panel" aria-labelledby="breakdown-title">
      <div class="panel-head">
        <h2 id="breakdown-title">Что приносит прибыль</h2>
        ${toggle('grouping', grouping, { product: 'Товары', marketplace: 'Площадки' }, 'Как сгруппировать')}
      </div>
      <table class="table">
        <thead><tr>
          <th scope="col">${byProduct ? 'Товар' : 'Площадка'}</th><th scope="col">Продано, шт</th><th scope="col">Выручка, ₽</th>
          <th scope="col">Себестоимость, ₽</th><th scope="col">Расходы, ₽</th><th scope="col">Прибыль, ₽</th><th scope="col">Маржа</th>
        </tr></thead>
        <tbody>
          ${groups.map((group) => row(group, byProduct ? group.product_name : group.marketplace_name, false)
            + childrenOf(group).map((child) => row(child, byProduct ? child.marketplace_name : child.product_name, true)).join('')).join('')}
        </tbody>
      </table>
    </section>`
}

function renderStock(stock, stockDate) {
  const age = (lot) => plural(daysBetween(lot.received_on, stockDate), 'день', 'дня', 'дней')
  const lotRow = (lot) => `
    <li>
      <span>${lot.qty_left} из ${lot.qty} шт по ${money(lot.unit_cost)}</span><small>лежит ${age(lot)}</small>
      <span class="meter" aria-hidden="true"><span style="width:${(lot.qty_left / lot.qty) * 100}%"></span></span>
    </li>`
  return `
    <section data-panel="stock" class="panel" aria-labelledby="stock-title">
      <div class="panel-head"><h2 id="stock-title">Деньги в остатках</h2></div>
      ${figure(money(sum(stock, 'value_left')), { metric: 'stock' }, 'big')}
      <p class="muted">${plural(sum(stock, 'qty_left'), 'штука', 'штуки', 'штук')} по цене закупки на конец дня ${day(stockDate)}</p>
      ${lotsByProduct(stock).map((lots) => {
        const left = lots.filter((lot) => lot.qty_left > 0)
        return `
          <div class="lots">
            <h3>${escapeHtml(lots[0].product_name)} ${figure(money(sum(lots, 'value_left')), { metric: 'stock', product: lots[0].product_id })}</h3>
            ${left.length ? `<ul>${left.map(lotRow).join('')}</ul>` : '<p class="muted">Распродан, все партии закончились.</p>'}
          </div>`
      }).join('')}
      ${stock.length === 0 ? '<p class="lots muted">На эту дату поступлений ещё не было.</p>' : ''}
    </section>`
}

// Все дни, а не только выбранные: видно место периода среди остальных, и график не исчезает после нажатия.
function renderDays(days, { from, to }, isWide) {
  const all = eachDay(days[0].day, days.at(-1).day)
  const byMonth = all.length > MAX_DAY_COLUMNS
  const profit = Object.fromEntries(days.map((row) => [row.day, row.profit]))
  const points = byMonth
    ? [...new Set(all.map((date) => date.slice(0, 7)))].map((key) => {
        const dates = all.filter((date) => date.startsWith(key))
        const value = dates.reduce((total, date) => total + (profit[date] ?? 0), 0)
        return { value, label: month(key), tip: `${month(key)}: ${money(value)}`, data: { from: dates[0], to: dates.at(-1) } }
      })
    : all.map((date) => {
        const value = profit[date] ?? 0
        return { value, label: shortDay(date), tip: `${day(date)}: ${money(value)}`, data: { from: date, to: date } }
      })
  const isAll = !from && !to
  const marked = points.map((point) => {
    const isInside = (!from || point.data.to >= from) && (!to || point.data.from <= to)
    return { ...point, isSelected: !isAll && isInside, isMuted: !isInside }
  })
  return `
    <section data-panel="days" class="panel ${isWide ? 'wide' : ''}" aria-labelledby="days-title">
      <div class="panel-head"><h2 id="days-title">Прибыль по ${byMonth ? 'месяцам' : 'дням'}</h2></div>
      <p class="muted">Нажмите на ${byMonth ? 'месяц' : 'день'}, чтобы выбрать его.</p>
      ${columns(marked, plainMoney, points.length <= 7)}
    </section>`
}

function renderOperations({ sales, stock }, tab, stockDate) {
  return `
    <section data-panel="operations" class="panel" aria-labelledby="operations-title">
      <div class="panel-head">
        <h2 id="operations-title">Операции</h2>
        ${toggle('tab', tab, { sales: 'Продажи', receipts: 'Поступления' }, 'Какие операции показать')}
      </div>
      ${tab === 'sales' ? renderSales(sales) : renderReceipts(stock, stockDate)}
    </section>`
}

function renderSales(sales) {
  if (sales.length === 0) return '<p class="muted">За этот период продаж нет.</p>'
  return `
    <ul class="sales">
      ${sales.map((sale) => `
        <li>
          <button type="button" class="sale" data-action="toggle-sale" aria-expanded="false" aria-controls="sale-${sale.sale_id}">
            <span><b>${escapeHtml(sale.product_name)}</b><small>${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}</small></span>
            <span>${sale.qty} × ${money(sale.unit_price)}</span>
            <span>${money(sale.profit)}<small>прибыль</small></span>
            ${icon('down')}
          </button>
          <div class="collapse" id="sale-${sale.sale_id}"><div>
          <dl class="calc">
            <dt>Выручка</dt><dd>${sale.qty} × ${money(sale.unit_price)}</dd><dd>${money(sale.revenue)}</dd>
            <dt>Себестоимость</dt><dd>${lotsText(sale.lots)}</dd><dd>−${money(sale.cogs)}</dd>
            <dt>Расходы</dt><dd>${expensesText(sale)}</dd><dd>−${money(sale.expenses)}</dd>
            <dt class="is-total">Прибыль</dt><dd class="is-total">маржа ${percent(sale.revenue ? (sale.profit / sale.revenue) * 100 : null)}</dd><dd class="is-total">${money(sale.profit)}</dd>
            <dt>Операция</dt><dd>${escapeHtml(sale.external_id)}</dd><dd></dd>
          </dl>
          </div></div>
        </li>`).join('')}
    </ul>`
}

function renderReceipts(stock, stockDate) {
  if (stock.length === 0) return '<p class="muted">На эту дату поступлений ещё не было.</p>'
  return `
    <p class="muted">Все партии по ${day(stockDate)}, даже если пришли до начала периода: из них считается себестоимость.</p>
    <table class="table table-lined">
      <thead><tr><th scope="col">Товар</th><th scope="col">Количество, шт</th><th scope="col">Цена, ₽</th><th scope="col">Сумма, ₽</th><th scope="col">Осталось, шт</th></tr></thead>
      <tbody>
        ${stock.toSorted((a, b) => b.received_on.localeCompare(a.received_on) || b.receipt_id - a.receipt_id).map((lot) => `
          <tr>
            <th scope="row"><b>${escapeHtml(lot.product_name)}</b> <small>${day(lot.received_on)}</small></th>
            <td data-label="Количество">${lot.qty}</td><td data-label="Цена">${plainMoney(lot.unit_cost)}</td>
            <td data-label="Сумма">${plainMoney(lot.cost)}</td><td data-label="Осталось">${lot.qty_left}</td>
          </tr>`).join('')}
      </tbody>
    </table>`
}

// Сошлось: спокойная строка внизу. Не сошлось: предупреждение над цифрами.
export function renderCheck({ purchased, soldCost, mismatchedSales }) {
  if (mismatchedSales > 0) return ''
  return `${icon('check')} Сверка сходится: себестоимость посчитана двумя независимыми способами. Закуплено на ${money(purchased)}, себестоимость проданного ${money(soldCost)}, на складе ${money(purchased - soldCost)}.`
}

function renderBrokenCheck({ mismatchedSales }) {
  if (mismatchedSales === 0) return ''
  return `<div class="wide">${message(`<b>Прибыли пока нельзя верить.</b> Сверка себестоимости не сошлась в ${plural(mismatchedSales, 'продаже', 'продажах', 'продажах')}.`, { isBad: true })}</div>`
}

const METRICS = {
  profit: { title: 'Прибыль', rule: 'Выручка минус себестоимость и расходы' },
  revenue: { title: 'Выручка' },
  cogs: { title: 'Себестоимость', rule: 'Первой списывается самая старая партия (FIFO)' },
  expenses: { title: 'Расходы' },
}

// Боковая панель «из чего сложилась сумма». Итог складывается из показанных строк, а не берётся готовым.
export function renderDetails(report, { metric, product, marketplace, kind }, { stockDate, periodText }) {
  if (metric === 'stock') return renderStockDetails(report.stock, product, stockDate)

  const sales = report.sales.filter((sale) => (!product || sale.product_id === Number(product)) && (!marketplace || sale.marketplace === marketplace))
  const where = [product && sales[0].product_name, marketplace && sales[0].marketplace_name].filter(Boolean).join(', ')
  const partsOf = {
    profit: (sale) => [{ text: 'Выручка', value: sale.revenue }, { text: 'Себестоимость', value: -sale.cogs }, { text: 'Расходы', value: -sale.expenses }],
    revenue: (sale) => [{ text: piecesText(sale.qty, sale.unit_price) }],
    cogs: (sale) => sale.lots.map((lot) => ({ text: `${piecesText(lot.qty, lot.unit_cost)}, партия ${day(lot.received_on)}`, value: lot.qty * lot.unit_cost })),
    expenses: (sale) => (kind ? [] : Object.entries(KINDS).map(([key, text]) => ({ text, value: sale[key] }))),
  }[metric]

  return detailsFrame({
    title: kind ? KINDS[kind] : METRICS[metric].title,
    subtitle: [where || 'Все товары и площадки', periodText].join(', '),
    rule: kind ? '' : METRICS[metric].rule,
    rows: sales.map((sale) => ({
      name: sale.product_name,
      note: `${sale.marketplace_name}, ${day(sale.sold_on)}`,
      parts: partsOf(sale),
      value: sale[kind || metric],
    })),
    emptyText: 'Операций нет.',
  })
}

function renderStockDetails(stock, product, stockDate) {
  const all = stock.filter((lot) => !product || lot.product_id === Number(product))
  return detailsFrame({
    title: 'Деньги в остатках',
    subtitle: `${product ? all[0].product_name : 'Все товары'}, на конец дня ${day(stockDate)}`,
    rule: 'По цене закупки каждой партии',
    rows: all.filter((lot) => lot.qty_left > 0).map((lot) => ({
      name: lot.product_name,
      note: `партия ${day(lot.received_on)}`,
      parts: [{ text: piecesText(lot.qty_left, lot.unit_cost) }],
      value: lot.value_left,
    })),
    emptyText: 'На эту дату на складе пусто.',
  })
}

// Слева слова, справа суммы. Сумму части пишем, только когда частей несколько: иначе она повторяет итог строки.
function detailsFrame({ title, subtitle, rule, rows, emptyText }) {
  const partRow = ({ text, value }, _, parts) => `<li><span>${text}</span>${parts.length > 1 ? `<span>${money(value)}</span>` : ''}</li>`
  return `
    <div class="dialog-body">
      <div class="dialog-head">
        <div><h2 id="details-title">${title}</h2><small>${escapeHtml(subtitle)}</small></div>
        ${closeButton('close')}
      </div>
      <div><p class="big">${money(sum(rows, 'value'))}</p>${rule ? `<small>${rule}</small>` : ''}</div>
      ${rows.length === 0 ? `<p class="muted">${emptyText}</p>` : `
        <ul class="ledger">
          ${rows.map((row) => `
            <li>
              <p><span><b>${escapeHtml(row.name)}</b> <small>${escapeHtml(row.note)}</small></span><b>${money(row.value)}</b></p>
              ${row.parts.length ? `<ul>${row.parts.map(partRow).join('')}</ul>` : ''}
            </li>`).join('')}
        </ul>`}
    </div>`
}

export function renderForm(type, catalog, stock, today) {
  const isSale = type === 'sale'
  const products = catalog.products.map(({ id, name }) => ({ value: id, text: name, note: stockText(stock, id) }))
  const marketplaces = catalog.marketplaces.map(({ code, name }) => ({ value: code, text: name }))
  return `
    <form method="dialog" class="dialog-body" data-type="${type}" novalidate>
      <div class="dialog-head">
        <h2 id="form-title">${isSale ? 'Новая продажа' : 'Новое поступление'}</h2>
        ${closeButton('close')}
      </div>
      <div>
        <div class="fields ${isSale ? '' : 'fields-1'}">
          ${field('productId', 'Товар', selectBox('productId', products))}
          ${isSale ? choice('marketplace', 'Площадка', marketplaces) : ''}
        </div>
        <div class="fields fields-3 fields-main">
          ${field('date', 'Дата', dateInput('date', today, today))}
          ${field('qty', 'Количество, шт', stepper('qty', 1))}
          ${isSale ? field('unitPrice', 'Цена за штуку', moneyInput('unitPrice')) : field('unitCost', 'Закупка за штуку', moneyInput('unitCost'))}
        </div>
        ${isSale ? `
          <fieldset><legend>Расходы на всю продажу</legend>
            <div class="fields fields-3">${Object.entries(KINDS).map(([kind, name]) => field(kind, name, moneyInput(kind))).join('')}</div>
          </fieldset>` : ''}
      </div>
      <div class="preview" id="preview" role="status"></div>
      <button class="button button-main" type="submit">${isSale ? 'Добавить продажу' : 'Добавить поступление'}</button>
    </form>`
}

function stockText(stock, productId) {
  const left = sum(stock.filter((lot) => lot.product_id === productId), 'qty_left')
  return left ? `на складе ${left}` : 'нет на складе'
}

// Что будет, если сохранить. Считается настоящей записью с откатом, поэтому не расходится с результатом.
// Одна главная сумма, под ней не больше двух строк: из чего она и что станет с общей прибылью.
export function renderPreview(type, { sale, receiptCost, profitBefore, profitAfter, changed = [], error } = {}) {
  if (error) return `<p class="preview-error">${icon('alert')}<span>${escapeHtml(error)}</span></p>`

  const isLoss = type === 'sale' && sale?.profit < 0
  const title = type === 'receipt' ? 'Сумма поступления' : `${isLoss ? 'Убыток' : 'Прибыль'} с продажи`
  if (profitAfter === undefined) return `<p class="preview-main muted"><span>${title}</span></p><small>Появится, когда введёте цену</small>`

  const parts = sale && [`${money(sale.revenue)} выручка`, `${money(sale.cogs)} себестоимость`, sale.expenses > 0 && `${money(sale.expenses)} расходы`]
  const total = profitBefore === profitAfter ? 'не изменится' : `${money(profitBefore)} → ${money(profitAfter)}`
  return `
    <p class="preview-main ${isLoss ? 'is-loss' : ''}"><span>${title}</span><b>${money(sale ? sale.profit : receiptCost)}</b></p>
    ${parts ? `<small>${parts.filter(Boolean).join(' − ')}</small>` : ''}
    <small>Прибыль за всё время: ${total}</small>
    ${changed.length ? `<small>Пересчитается ${plural(changed.length, 'прежняя продажа', 'прежние продажи', 'прежних продаж')}</small>` : ''}`
}

export function renderNotice({ type, profitBefore, profitAfter, changed, isHidden }) {
  return message(`
    <p><b>${type === 'sale' ? 'Продажа добавлена.' : 'Поступление добавлено.'}</b> ${effectText(profitBefore, profitAfter)}${isHidden ? ' Дата вне выбранного периода, поэтому на экране операции нет.' : ''}</p>
    ${changed.length ? `
      <p>Изменилась себестоимость прежних продаж:</p>
      <ul>${changed.map(({ sale, before, after }) => `<li>${escapeHtml(sale.product_name)}, ${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}: ${money(before)} → ${money(after)}</li>`).join('')}</ul>` : ''}`,
  { action: undoButtons(), isToast: true })
}

export function renderUndoNotice() {
  return message('<p>Последнее действие отменено.</p>', { action: closeButton('hide-notice', 'Скрыть сообщение'), isToast: true })
}

export function renderResetNotice() {
  return message('<p><b>Исходные данные возвращены.</b> Добавленные операции убраны.</p>', { action: undoButtons(), isToast: true })
}

function undoButtons() {
  return `<button class="link" type="button" data-action="undo">Отменить</button>${closeButton('hide-notice', 'Скрыть сообщение')}`
}

function effectText(before, after) {
  return before === after ? 'Прибыль за всё время не меняется.' : `Прибыль за всё время: ${money(before)} → <b>${money(after)}</b>.`
}

function lotsByProduct(stock) {
  return Object.values(Object.groupBy(stock, (lot) => lot.product_id))
}

function piecesText(qty, price) {
  return `${qty} шт по ${money(price)}`
}

function lotsText(lots) {
  return lots.map((lot) => `${lot.qty} × ${money(lot.unit_cost)} <small>из партии ${day(lot.received_on)}</small>`).join(' + ')
}

function expensesText(sale) {
  return Object.keys(KINDS).map((kind) => `${KINDS[kind].toLowerCase()} ${money(sale[kind])}`).join(' + ')
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + row[key], 0)
}
