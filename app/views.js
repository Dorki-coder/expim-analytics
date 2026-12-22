// Разметка экрана. Функции получают готовый отчёт и возвращают HTML. Здесь только итоги показанных строк и доли для полосок.
import { bars, choice, closeButton, columns, dataAttributes, dateInput, field, figure, icon, inlineBar, message, moneyInput, selectBox, stepper, toggle } from './components.js'
import { day, daysBetween, escapeHtml, eachDay, money, month, percent, plainMoney, plural, shortDay } from './format.js'

export const KINDS = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' }
const MAX_DAY_COLUMNS = 45 // дальше столбики по месяцам, иначе они тоньше пальца
const MAX_OPEN_ROWS = 12 // если строк немного, площадки внутри товаров открыты сразу
const MAX_DETAILS = 40 // длиннее: сначала по товарам, потом продажи одного товара
const MAX_CHANGED = 5
const DENSE_SHARE = .35 // расход съел такую долю выручки или больше: самый плотный оттенок
export const PAGE = { rows: 10, operations: 10, stockRows: 5 } // сколько строк видно, пока не попросили больше

const COLUMNS = {
  name: 'Товар', revenue: 'Выручка', cogs: 'Себестоимость', commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама', profit: 'Прибыль', margin_pct: 'Маржа',
}
const SORTS = [
  { value: 'profit:desc', text: 'Сначала прибыльные' }, { value: 'profit:asc', text: 'Сначала убыточные' },
  { value: 'revenue:desc', text: 'Выручка' }, { value: 'cogs:desc', text: 'Себестоимость' },
  { value: 'commission:desc', text: 'Комиссия' }, { value: 'logistics:desc', text: 'Логистика' }, { value: 'ads:desc', text: 'Реклама' },
  { value: 'margin_pct:asc', text: 'Низкая маржа' }, { value: 'margin_pct:desc', text: 'Высокая маржа' }, { value: 'name:asc', text: 'По алфавиту' },
]

export function renderDashboard(report, view) {
  const { stockDate, periodText, reconciliation, allDays } = view
  const side = `<div class="side">${renderStock(report.stock, view)}${allDays.length ? renderDays(allDays, view) : ''}</div>`
  return renderBrokenCheck(reconciliation)
    + (report.total ? renderResult(report, periodText) + renderBreakdown(report, view) : renderNoSales(periodText))
    + side + renderOperations(report, view, stockDate)
}

// Пришло, ушло, осталось. Те же три группы и цвета повторяются в таблице товаров.
function renderResult({ total, insights }, periodText) {
  const isLoss = total.profit < 0
  const share = (value) => percent(total.revenue ? (value / total.revenue) * 100 : null)
  const costs = total.cogs + total.expenses
  const spent = [
    { name: 'Себестоимость', value: total.cogs, tone: 'cogs', filter: { metric: 'cogs' } },
    ...Object.entries(KINDS).map(([kind, name]) => ({ name, value: total[kind], tone: 'expenses', filter: { metric: 'expenses', kind } })),
  ].toSorted((a, b) => b.value - a.value)
  const rows = [
    { name: 'Пришло', note: 'выручка', value: total.revenue, parts: [{ value: total.revenue, tone: 'revenue' }], share: '100\u00a0%', filter: { metric: 'revenue' }, isMain: true },
    { name: 'Ушло', value: costs, parts: [{ value: total.cogs, tone: 'cogs' }, { value: total.expenses, tone: 'expenses' }], share: share(costs), filter: { metric: 'costs' }, isMain: true },
    ...spent.map(({ tone, ...row }) => ({ ...row, parts: [{ value: row.value, tone }], share: share(row.value), isPart: true })),
    { name: isLoss ? 'Не хватило' : 'Осталось', note: isLoss ? 'убыток' : 'прибыль', value: total.profit, parts: [{ value: total.profit, tone: isLoss ? 'loss' : 'profit' }], share: share(total.profit), filter: { metric: 'profit' }, isMain: true },
  ]
  return `
    <section data-panel="result" class="panel wide result" aria-labelledby="result-title">
      <div>
        <h2 id="result-title">${isLoss ? 'Убыток' : 'Заработали'} ${periodText}</h2>
        ${figure(money(total.profit), { metric: 'profit' }, `hero ${isLoss ? 'is-loss' : ''}`)}
        <p class="muted">Маржа ${percent(total.margin_pct)}, ${plural(total.sales_count, 'продажа', 'продажи', 'продаж')}</p>
        ${renderInsights(insights, share)}
      </div>
      ${bars(rows, money)}
    </section>`
}

// Вывод словами. Нажатие настраивает таблицу под ним так, чтобы ответ стоял в первых строках.
function renderInsights({ best, losing, biggestExpense, weakest }, share) {
  const place = (row) => escapeHtml(`${row.product_name}, ${row.marketplace_name}`)
  const items = [
    best && { text: `Больше всего приносит <b>${escapeHtml(best.product_name)}</b>`, value: money(best.profit), sort: 'profit:desc' },
    losing && {
      text: `В минусе <b>${losing.place ? place(losing.place) : plural(losing.products, 'товар', 'товара', 'товаров')}</b>`,
      value: money(losing.profit), sort: 'profit:asc', filter: 'losing', isBad: true,
    },
    biggestExpense && { text: `Главный расход площадок <b>${KINDS[biggestExpense.kind].toLowerCase()}</b>`, value: share(biggestExpense.amount), sort: `${biggestExpense.kind}:desc` },
    weakest && { text: `Самая низкая маржа <b>${place(weakest)}</b>`, value: percent(weakest.margin_pct), sort: 'margin_pct:asc' },
  ].filter(Boolean)
  return `
    <ul class="insights">
      ${items.map(({ text, value, sort, filter = 'all', isBad }) => `
        <li><button type="button" class="${isBad ? 'is-bad' : ''}" data-action="explore" ${dataAttributes({ sort, filter })}>
          <span>${text}</span><span>${value}</span>${icon('down')}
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

function renderBreakdown(report, view) {
  const losing = selectRows(report, { ...view, filter: 'losing', query: '' }).length
  const groups = view.grouping === 'product' ? report.products : report.marketplaces
  return `
    <section data-panel="breakdown" class="panel wide" aria-labelledby="breakdown-title">
      <div class="panel-head">
        <h2 id="breakdown-title">Прибыль и расходы по ${view.grouping === 'product' ? 'товарам' : 'площадкам'}</h2>
        ${toggle('grouping', view.grouping, { product: 'Товары', marketplace: 'Площадки' }, 'Как сгруппировать')}
      </div>
      <div class="tools">
        ${losing ? toggle('filter', view.filter, { all: `Все ${groups.length}`, losing: `Есть убыток ${losing}` }, 'Какие строки показать') : ''}
        ${report.products.length > PAGE.rows ? `<label class="control search">${icon('search')}<input type="text" data-search aria-label="Найти товар" placeholder="Найти товар" autocomplete="off" value="${escapeHtml(view.query)}"></label>` : ''}
        <div class="sort-select"><span id="f-sort-label" hidden>Порядок строк</span>${selectBox('sort', SORTS, SORTS.find((sort) => sort.value === view.sort) ?? SORTS[0])}</div>
      </div>
      <div id="breakdown-table">${renderBreakdownTable(report, view)}</div>
    </section>`
}

// Строки таблицы: группы с вложенными строками, уже отобранные и отсортированные.
function selectRows(report, { grouping, filter, query, sort }) {
  const byProduct = grouping === 'product'
  const [key, direction] = sort.split(':')
  const text = query.trim().toLowerCase()
  const matches = (row) => Boolean(row.product_name?.toLowerCase().includes(text))
  const compare = (a, b) => (key === 'name' ? a.name.localeCompare(b.name, 'ru') : (a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * (direction === 'asc' ? 1 : -1)

  return (byProduct ? report.products : report.marketplaces)
    .map((group) => ({
      ...group,
      id: byProduct ? group.product_id : group.marketplace,
      name: byProduct ? group.product_name : group.marketplace_name,
      children: report.productMarketplaces
        .filter((row) => (byProduct ? row.product_id === group.product_id : row.marketplace === group.marketplace))
        .filter((row) => matches(row) && (filter !== 'losing' || row.profit < 0))
        .map((row) => ({ ...row, name: byProduct ? row.marketplace_name : row.product_name }))
        .toSorted(compare),
    }))
    .filter((group) => (filter === 'losing' ? group.children.length > 0 || (group.profit < 0 && matches(group)) : group.children.length > 0))
    .toSorted(compare)
}

export function renderBreakdownTable(report, view) {
  const groups = selectRows(report, view)
  if (groups.length === 0) return `<div class="nothing"><p>Ничего не нашлось.</p><button class="link" type="button" data-action="show-all">Показать все строки</button></div>`

  const isFiltered = view.filter === 'losing' || view.query.trim() !== ''
  const isShort = groups.length + report.productMarketplaces.length <= MAX_OPEN_ROWS
  const isOpen = (group) => (isShort || view.filter === 'losing') !== view.toggled.has(String(group.id))
  const shown = groups.slice(0, view.rows)
  const profits = shown.flatMap((group) => [group, ...(isOpen(group) ? group.children : [])]).map((row) => row.profit)
  const scale = { min: Math.min(0, ...profits), max: Math.max(0, ...profits) }
  const [sortKey, sortDirection] = view.sort.split(':')

  const header = (key, className = '') => {
    const isCurrent = key === sortKey
    const next = isCurrent ? (sortDirection === 'desc' ? 'asc' : 'desc') : (key === 'name' ? 'asc' : 'desc')
    return `
      <th scope="col" class="${className}" ${isCurrent ? `aria-sort="${sortDirection}ending"` : ''}>
        <button type="button" data-key="sort-${key}" data-action="set-view" data-name="sort" data-value="${key}:${next}">${key === 'name' && view.grouping !== 'product' ? 'Площадка' : COLUMNS[key]}${icon('down')}</button>
      </th>`
  }

  return `
    <table class="table money-table">
      <thead>
        <tr class="sides"><td></td><th scope="colgroup" class="side-in">Пришло, ₽</th><th scope="colgroup" colspan="4" class="side-out">Ушло, ₽</th><th scope="colgroup" colspan="2" class="side-left">Осталось, ₽</th></tr>
        <tr>${header('name')}${header('revenue', 'first')}${header('cogs', 'first')}${Object.keys(KINDS).map((kind) => header(kind)).join('')}${header('profit', 'first')}${header('margin_pct')}</tr>
      </thead>
      <tbody>
        ${shown.map((group) => moneyRow(group, { scale, isOpen: isOpen(group) })
          + (isOpen(group) ? group.children.map((child) => moneyRow(child, { scale, isChild: true })).join('') : '')).join('')}
      </tbody>
      ${isFiltered ? '' : `<tfoot>${moneyRow({ ...report.total, name: 'Итого' }, { isTotal: true })}</tfoot>`}
    </table>
    <div class="under-table">
      ${moreButton('rows', view.rows, groups.length, groups.length)}
      <small>Чем темнее оранжевый, тем большую часть выручки съедает расход.</small>
    </div>`
}

function moneyRow(row, { scale, isOpen, isChild, isTotal }) {
  const where = { product: row.product_id ?? '', marketplace: row.marketplace ?? '' }
  const cell = (key, filter, { className = '', style = '' } = {}) => `<td data-label="${COLUMNS[key]}" class="${className}" ${style && `style="${style}"`}>${figure(plainMoney(row[key]), { ...filter, ...where })}</td>`
  const shade = (kind) => `--shade:${Math.round(Math.min(row.revenue ? row[kind] / row.revenue / DENSE_SHARE : 1, 1) * 65)}%`
  const name = `<span>${escapeHtml(row.name)} <small>${row.qty.toLocaleString('ru-RU')}\u00a0шт</small></span>`
  return `
    <tr class="${isChild ? 'child' : 'group'}">
      <th scope="row">${isChild || isTotal ? name : `<button type="button" class="group-toggle" data-action="toggle-group" data-group="${escapeHtml(row.id)}" aria-expanded="${isOpen}">${icon('right')}${name}</button>`}</th>
      ${cell('revenue', { metric: 'revenue' }, { className: 'first' })}
      ${cell('cogs', { metric: 'cogs' }, { className: 'first' })}
      ${Object.keys(KINDS).map((kind) => cell(kind, { metric: 'expenses', kind }, isTotal ? {} : { className: 'shaded', style: shade(kind) })).join('')}
      <td data-label="Прибыль" class="first profit ${row.profit < 0 ? 'is-loss' : ''}"><div>${scale ? inlineBar(row.profit, scale) : '<span></span>'}${figure(plainMoney(row.profit), { metric: 'profit', ...where })}</div></td>
      <td data-label="Маржа" class="${row.margin_pct < 0 ? 'is-loss' : ''}"><span class="figure-text">${percent(row.margin_pct)}</span></td>
    </tr>`
}

// Длинный список открывается частями: страница остаётся короткой.
function moreButton(name, shown, total, next = shown + PAGE[name]) {
  if (total <= PAGE[name]) return ''
  const isAll = shown >= total
  const text = isAll ? 'Свернуть' : next >= total ? `Показать все ${total.toLocaleString('ru-RU')}` : `Показать ещё ${PAGE[name]} из ${(total - shown).toLocaleString('ru-RU')}`
  return `<button type="button" class="link" data-key="more-${name}" data-action="show-more" data-name="${name}" data-value="${isAll ? PAGE[name] : next}">${text}</button>`
}

function renderStock(stock, { stockDate, stockRows }) {
  const products = Object.values(Object.groupBy(stock, (lot) => lot.product_id)).map((lots) => {
    const left = lots.filter((lot) => lot.qty_left > 0)
    return { id: lots[0].product_id, name: lots[0].product_name, value: sum(left, 'value_left'), qty: sum(left, 'qty_left'), lots: left }
  }).toSorted((a, b) => b.value - a.value)
  const inStock = products.filter((product) => product.qty > 0)
  const soldOut = products.filter((product) => product.qty === 0)
  const max = Math.max(...inStock.map((product) => product.value))
  const age = ({ lots }) => `${lots.length > 1 ? 'лежит до ' : 'лежит '}${plural(daysBetween(lots[0].received_on, stockDate), lots.length > 1 ? 'дня' : 'день', lots.length > 1 ? 'дней' : 'дня', 'дней')}`
  return `
    <section data-panel="stock" class="panel" aria-labelledby="stock-title">
      <div class="panel-head"><h2 id="stock-title">Деньги в остатках</h2></div>
      ${figure(money(sum(stock, 'value_left')), { metric: 'stock' }, 'big')}
      <p class="muted">${plural(sum(stock, 'qty_left'), 'штука', 'штуки', 'штук')} по цене закупки на конец дня ${day(stockDate)}</p>
      <ul class="stock">
        ${inStock.slice(0, stockRows).map((product) => `
          <li>
            <b>${escapeHtml(product.name)}</b>${figure(money(product.value), { metric: 'stock', product: product.id })}
            <span class="meter" aria-hidden="true"><span style="width:${(product.value / max) * 100}%"></span></span>
            <small>${product.qty.toLocaleString('ru-RU')}\u00a0шт</small><small>${age(product)}</small>
          </li>`).join('')}
      </ul>
      ${moreButton('stockRows', stockRows, inStock.length, inStock.length)}
      ${soldOut.length ? `<p class="muted">Распродано: ${soldOut.length > 3 ? plural(soldOut.length, 'товар', 'товара', 'товаров') : soldOut.map((product) => escapeHtml(product.name)).join(', ')}.</p>` : ''}
      ${stock.length === 0 ? '<p class="muted">На эту дату поступлений ещё не было.</p>' : ''}
    </section>`
}

// Все дни, а не только выбранные: видно место периода среди остальных, и график не исчезает после нажатия.
function renderDays(days, { from, to }) {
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
    <section data-panel="days" class="panel" aria-labelledby="days-title">
      <div class="panel-head"><h2 id="days-title">Прибыль по ${byMonth ? 'месяцам' : 'дням'}</h2></div>
      <p class="muted">Нажмите на ${byMonth ? 'месяц' : 'день'}, чтобы выбрать его.</p>
      ${columns(marked, plainMoney, points.length <= 7)}
    </section>`
}

function renderOperations({ sales, stock }, { tab, operations }, stockDate) {
  return `
    <section data-panel="operations" class="panel" aria-labelledby="operations-title">
      <div class="panel-head">
        <h2 id="operations-title">Операции</h2>
        ${toggle('tab', tab, { sales: 'Продажи', receipts: 'Поступления' }, 'Какие операции показать')}
      </div>
      ${tab === 'sales' ? renderSales(sales, operations) : renderReceipts(stock, stockDate, operations)}
      ${moreButton('operations', operations, (tab === 'sales' ? sales : stock).length)}
    </section>`
}

function renderSales(sales, limit) {
  if (sales.length === 0) return '<p class="muted">За этот период продаж нет.</p>'
  return `
    <ul class="sales">
      ${sales.slice(0, limit).map((sale) => `
        <li>
          <button type="button" class="sale" data-action="toggle-sale" aria-expanded="false" aria-controls="sale-${sale.sale_id}">
            <span><b>${escapeHtml(sale.product_name)}</b><small>${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}</small></span>
            <span>${sale.qty} × ${money(sale.unit_price)}</span>
            <span class="${sale.profit < 0 ? 'is-loss' : ''}">${money(sale.profit)}<small>${sale.profit < 0 ? 'убыток' : 'прибыль'}</small></span>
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

function renderReceipts(stock, stockDate, limit) {
  if (stock.length === 0) return '<p class="muted">На эту дату поступлений ещё не было.</p>'
  return `
    <p class="muted">Все партии по ${day(stockDate)}, даже если пришли до начала периода: из них считается себестоимость.</p>
    <table class="table table-lined">
      <thead><tr><th scope="col">Товар</th><th scope="col">Количество, шт</th><th scope="col">Цена, ₽</th><th scope="col">Сумма, ₽</th><th scope="col">Осталось, шт</th></tr></thead>
      <tbody>
        ${stock.toSorted((a, b) => b.received_on.localeCompare(a.received_on) || b.receipt_id - a.receipt_id).slice(0, limit).map((lot) => `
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
  expenses: { title: 'Расходы площадок' },
  costs: { title: 'Ушло', rule: 'Себестоимость и расходы площадок' },
}

// Окно «из чего сложилась сумма». Итог складывается из показанных строк, а не берётся готовым.
export function renderDetails(report, { metric, product, marketplace, kind }, { stockDate, periodText, canGoBack }) {
  if (metric === 'stock') return renderStockDetails(report.stock, product, { stockDate, canGoBack })

  const sales = report.sales.filter((sale) => (!product || sale.product_id === Number(product)) && (!marketplace || sale.marketplace === marketplace))
  const where = [product && sales[0].product_name, marketplace && sales[0].marketplace_name].filter(Boolean).join(', ')
  const partsOf = {
    profit: (sale) => [{ text: 'Выручка', value: sale.revenue }, { text: 'Себестоимость', value: -sale.cogs }, { text: 'Расходы', value: -sale.expenses }],
    revenue: (sale) => [{ text: piecesText(sale.qty, sale.unit_price) }],
    cogs: (sale) => sale.lots.map((lot) => ({ text: `${piecesText(lot.qty, lot.unit_cost)}, партия ${day(lot.received_on)}`, value: lot.qty * lot.unit_cost })),
    expenses: (sale) => (kind ? [] : expenseParts(sale)),
    costs: (sale) => [{ text: 'Себестоимость', value: sale.cogs }, ...expenseParts(sale)],
  }[metric]

  const valueOf = (sale) => (metric === 'costs' ? sale.cogs + sale.expenses : sale[kind || metric])
  return detailsFrame({
    canGoBack,
    filter: { metric, kind: kind ?? '', marketplace: marketplace ?? '' },
    isGrouped: !product && sales.length > MAX_DETAILS,
    countText: (count) => plural(count, 'продажа', 'продажи', 'продаж'),
    title: kind ? KINDS[kind] : METRICS[metric].title,
    subtitle: [where || 'Все товары и площадки', periodText].join(', '),
    rule: kind ? '' : METRICS[metric].rule,
    rows: sales.map((sale) => ({
      // Товар уже назван в заголовке окна: повторять его в каждой строке незачем.
      name: product ? sale.marketplace_name : sale.product_name,
      productId: sale.product_id,
      productName: sale.product_name,
      note: product ? day(sale.sold_on) : `${sale.marketplace_name}, ${day(sale.sold_on)}`,
      parts: () => partsOf(sale),
      value: valueOf(sale),
    })),
    emptyText: 'Операций нет.',
  })
}

function renderStockDetails(stock, product, { stockDate, canGoBack }) {
  const all = stock.filter((lot) => !product || lot.product_id === Number(product))
  const left = all.filter((lot) => lot.qty_left > 0)
  return detailsFrame({
    canGoBack,
    filter: { metric: 'stock' },
    isGrouped: !product && left.length > MAX_DETAILS,
    countText: (count) => plural(count, 'партия', 'партии', 'партий'),
    title: 'Деньги в остатках',
    subtitle: `${product ? all[0].product_name : 'Все товары'}, на конец дня ${day(stockDate)}`,
    rule: 'По цене закупки каждой партии',
    rows: left.map((lot) => ({
      name: lot.product_name,
      productId: lot.product_id,
      productName: lot.product_name,
      note: `партия ${day(lot.received_on)}`,
      parts: () => [{ text: piecesText(lot.qty_left, lot.unit_cost) }],
      value: lot.value_left,
    })),
    emptyText: 'На эту дату на складе пусто.',
  })
}

// Слева слова, справа суммы. Сумму части пишем, только когда частей несколько: иначе она повторяет итог строки.
// Когда операций много, сначала список товаров, из него можно зайти в продажи одного товара.
function detailsFrame({ title, subtitle, rule, rows, emptyText, canGoBack, isGrouped, filter, countText }) {
  const partRow = ({ text, value }, _, parts) => `<li><span>${text}</span>${parts.length > 1 ? `<span>${money(value)}</span>` : ''}</li>`
  const operationRow = (row) => {
    const parts = row.parts()
    return `
      <li>
        <p><span><b>${escapeHtml(row.name)}</b> <small>${escapeHtml(row.note)}</small></span><b>${money(row.value)}</b></p>
        ${parts.length ? `<ul>${parts.map(partRow).join('')}</ul>` : ''}
      </li>`
  }
  const productRow = (group) => `
    <li><button type="button" data-action="details" ${dataAttributes({ ...filter, product: group[0].productId })}>
      <span><b>${escapeHtml(group[0].productName)}</b> <small>${countText(group.length)}</small></span><b>${money(sum(group, 'value'))}</b>${icon('right')}
    </button></li>`
  const groups = isGrouped ? Object.values(Object.groupBy(rows, (row) => row.productId)).toSorted((a, b) => sum(b, 'value') - sum(a, 'value')) : []
  return `
    <div class="dialog-body">
      <div class="dialog-head">
        ${canGoBack ? `<button class="icon-button is-back" type="button" data-action="back" aria-label="Назад">${icon('left')}</button>` : ''}
        <div><h2 id="details-title">${title}</h2><small>${escapeHtml(subtitle)}</small></div>
        ${closeButton('close')}
      </div>
      <div><p class="big">${money(sum(rows, 'value'))}</p>${rule ? `<small>${rule}</small>` : ''}</div>
      ${rows.length === 0 ? `<p class="muted">${emptyText}</p>` : `
        <ul class="ledger">${isGrouped ? groups.map(productRow).join('') : rows.slice(0, MAX_DETAILS).map(operationRow).join('')}</ul>`}
      ${!isGrouped && rows.length > MAX_DETAILS ? `<p class="muted">Показаны ${MAX_DETAILS} из ${rows.length.toLocaleString('ru-RU')}. Сумма сверху посчитана по всем.</p>` : ''}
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
      <ul>${changed.slice(0, MAX_CHANGED).map(({ sale, before, after }) => `<li>${escapeHtml(sale.product_name)}, ${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}: ${money(before)} → ${money(after)}</li>`).join('')}</ul>
      ${changed.length > MAX_CHANGED ? `<p>И ещё ${plural(changed.length - MAX_CHANGED, 'продажа', 'продажи', 'продаж')}.</p>` : ''}` : ''}`,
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

function piecesText(qty, price) {
  return `${qty} шт по ${money(price)}`
}

function lotsText(lots) {
  return lots.map((lot) => `${lot.qty} × ${money(lot.unit_cost)} <small>из партии ${day(lot.received_on)}</small>`).join(' + ')
}

function expenseParts(sale) {
  return Object.entries(KINDS).map(([kind, text]) => ({ text, value: sale[kind] }))
}

function expensesText(sale) {
  return Object.keys(KINDS).map((kind) => `${KINDS[kind].toLowerCase()} ${money(sale[kind])}`).join(' + ')
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + row[key], 0)
}
