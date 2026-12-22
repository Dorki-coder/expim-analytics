// Разметка экрана. Функции получают готовый отчёт и возвращают HTML. Здесь только итоги показанных строк и доли для полосок.
import { day, escapeHtml, money, percent, plainMoney, plural } from './format.js'

export const KINDS = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' }

export function renderDashboard(report, { grouping, tab, stockDate, periodText, reconciliation }) {
  return `
    <div class="summary">
      ${report.total ? renderResult(report.total, periodText) : renderNoSales(periodText)}
      ${renderStockTotal(report.stock, stockDate)}
    </div>
    ${report.total ? `<div class="split">${renderBreakdown(report, grouping)}${renderExpenses(report)}</div>` : ''}
    ${renderStock(report.stock, reconciliation, stockDate)}
    ${renderOperations(report, tab, stockDate)}`
}

function renderResult(total, periodText) {
  const isLoss = total.profit < 0
  const scale = Math.max(total.revenue, total.cogs + total.expenses)
  const part = (name, value) => (value > 0 ? `<span class="part-${name}" style="flex-grow:${value / scale}"></span>` : '')
  return `
    <section class="result" aria-labelledby="result-title">
      <h2 id="result-title">${isLoss ? 'Убыток' : 'Заработали'} ${periodText}</h2>
      <p class="hero-number">
        ${figure(money(total.profit), { metric: 'profit' })}
        <span class="hero-side">маржа ${percent(total.margin_pct)}<br>${plural(total.sales_count, 'продажа', 'продажи', 'продаж')}</span>
      </p>
      <div class="flow" aria-hidden="true">
        ${part('cogs', total.cogs)}${part('expenses', total.expenses)}${part('profit', total.profit)}
      </div>
      <dl class="equation">
        <div><dt>Выручка</dt><dd>${figure(money(total.revenue), { metric: 'revenue' })}</dd></div>
        <div class="key-cogs"><dt>Себестоимость</dt><dd><i>−</i>${figure(money(total.cogs), { metric: 'cogs' })}</dd></div>
        <div class="key-expenses"><dt>Расходы площадок</dt><dd><i>−</i>${figure(money(total.expenses), { metric: 'expenses' })}</dd></div>
        <div class="key-profit"><dt>Прибыль</dt><dd><i>=</i>${figure(money(total.profit), { metric: 'profit' })}</dd></div>
      </dl>
      <p class="hint">Нажмите на любую подчёркнутую сумму, чтобы увидеть, из каких операций она сложилась.</p>
    </section>`
}

function renderNoSales(periodText) {
  return `
    <section class="result">
      <h2>Продаж ${periodText} нет</h2>
      <p class="empty">Выберите другой период или добавьте продажу.</p>
      <button class="button" type="button" data-action="all-time">Показать весь период</button>
    </section>`
}

function renderStockTotal(stock, stockDate) {
  const value = sum(stock, 'value_left')
  return `
    <section class="stock-total" aria-labelledby="stock-total-title">
      <h2 id="stock-total-title">Деньги в остатках</h2>
      <p class="stock-number">${figure(money(value), { metric: 'stock' })}</p>
      <p>${plural(sum(stock, 'qty_left'), 'штука', 'штуки', 'штук')} по цене закупки<br>на конец дня ${day(stockDate)}</p>
      <ul>${lotsByProduct(stock).map((lots) => `<li><span>${escapeHtml(lots[0].product_name)}</span><b>${money(sum(lots, 'value_left'))}</b></li>`).join('')}</ul>
    </section>`
}

function renderBreakdown(report, grouping) {
  const byProduct = grouping === 'product'
  const groups = byProduct ? report.products : report.marketplaces
  const childrenOf = (group) => report.productMarketplaces.filter((row) => (
    byProduct ? row.product_id === group.product_id : row.marketplace === group.marketplace
  ))
  const maxProfit = Math.max(...report.productMarketplaces.concat(groups).map((row) => Math.abs(row.profit)), 1)

  const row = (item, name, isChild) => {
    const filter = { product: item.product_id ?? '', marketplace: item.marketplace ?? '' }
    const cell = (label, metric) => `<td data-label="${label}">${figure(plainMoney(item[metric]), { metric, ...filter })}</td>`
    return `
      <tr class="${isChild ? 'child' : 'group'}">
        <th scope="row">${escapeHtml(name)}</th>
        <td data-label="Продано, шт">${item.qty}</td>
        ${cell('Выручка', 'revenue')}${cell('Себестоимость', 'cogs')}${cell('Расходы', 'expenses')}
        <td data-label="Прибыль" class="profit-cell">
          ${figure(plainMoney(item.profit), { metric: 'profit', ...filter })}
          <span class="mini-bar ${item.profit < 0 ? 'is-loss' : ''}" style="width:${(Math.abs(item.profit) / maxProfit) * 100}%"></span>
        </td>
        <td data-label="Маржа">${percent(item.margin_pct)}</td>
      </tr>`
  }

  return `
    <section class="breakdown" aria-labelledby="breakdown-title">
      <div class="section-head">
        <h2 id="breakdown-title">Что приносит прибыль</h2>
        ${toggle('grouping', grouping, { product: 'По товарам', marketplace: 'По площадкам' })}
      </div>
      <table class="numbers">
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

function renderExpenses({ total, productMarketplaces }) {
  const kinds = Object.keys(KINDS).map((kind) => ({ name: KINDS[kind], value: total[kind], base: total.expenses, filter: { metric: 'expenses', kind } }))
  const places = productMarketplaces.map((row) => ({
    name: `${row.product_name}, ${row.marketplace_name}`,
    value: row.expenses,
    base: row.revenue,
    filter: { metric: 'expenses', product: row.product_id, marketplace: row.marketplace },
  }))
  return `
    <section class="expenses" aria-labelledby="expenses-title">
      <div class="section-head"><h2 id="expenses-title">Куда уходят расходы</h2></div>
      ${total.expenses === 0 ? '<p class="empty">Расходов за период нет.</p>' : `
        ${barList('По видам', '% от всех расходов', kinds)}
        ${barList('По товарам и площадкам', '% от выручки', places)}`}
    </section>`
}

function barList(title, shareLabel, items) {
  const sorted = items.toSorted((a, b) => b.value - a.value)
  const max = sorted[0].value || 1
  return `
    <h3>${title} <small>${shareLabel}</small></h3>
    <ul class="bars">
      ${sorted.map(({ name, value, base, filter }) => `
        <li>
          <span class="bar-name">${escapeHtml(name)}</span>
          <span class="bar-value">${figure(money(value), filter)} <small>${percent(base ? (value / base) * 100 : null)}</small></span>
          <span class="bar" style="width:${(value / max) * 100}%"></span>
        </li>`).join('')}
    </ul>`
}

function renderStock(stock, reconciliation, stockDate) {
  const products = lotsByProduct(stock)
  const { purchased, soldCost, mismatchedSales } = reconciliation
  const ok = mismatchedSales === 0
  return `
    <section aria-labelledby="stock-title">
      <div class="section-head"><h2 id="stock-title">Остатки по партиям</h2><p>на конец дня ${day(stockDate)}</p></div>
      ${products.length === 0 ? '<p class="empty">На эту дату поступлений ещё не было.</p>' : `
      <div class="stock-list">
        ${products.map((lots) => `
          <article>
            <h3>${escapeHtml(lots[0].product_name)} <span>${sum(lots, 'qty_left')} шт, ${figure(money(sum(lots, 'value_left')), { metric: 'stock', product: lots[0].product_id })}</span></h3>
            <ul>
              ${lots.map((lot) => `
                <li class="${lot.qty_left === 0 ? 'is-empty' : ''}">
                  <span>${day(lot.received_on)}, по ${money(lot.unit_cost)}</span>
                  <span class="meter" aria-hidden="true"><span style="width:${(lot.qty_left / lot.qty) * 100}%"></span></span>
                  <span>${lot.qty_left === 0 ? `продана вся, ${lot.qty} шт` : `осталось ${lot.qty_left} из ${lot.qty}`}</span>
                </li>`).join('')}
            </ul>
          </article>`).join('')}
      </div>`}
      <p class="check ${ok ? '' : 'is-bad'}">
        <b>${ok ? '✓ Сверка сходится.' : `✕ Сверка не сходится в ${plural(mismatchedSales, 'продаже', 'продажах', 'продажах')}, прибыли пока нельзя верить.`}</b>
        Себестоимость каждой продажи посчитана двумя независимыми способами.
        За всё время закуплено на ${money(purchased)}. Себестоимость проданного ${money(soldCost)}, на складе сегодня ${money(purchased - soldCost)}.
      </p>
    </section>`
}

function renderOperations({ sales, stock }, tab, stockDate) {
  return `
    <section aria-labelledby="operations-title">
      <div class="section-head">
        <h2 id="operations-title">Операции</h2>
        ${toggle('tab', tab, { sales: 'Продажи', receipts: 'Поступления' })}
      </div>
      ${tab === 'sales' ? renderSales(sales) : renderReceipts(stock, stockDate)}
    </section>`
}

function renderSales(sales) {
  if (sales.length === 0) return '<p class="empty">За период продаж нет.</p>'
  return `
    <ul class="sales">
      ${sales.map((sale) => `
        <li><details>
          <summary>
            <span class="sale-what"><b>${escapeHtml(sale.product_name)}</b> ${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}</span>
            <span class="sale-count">${sale.qty} × ${money(sale.unit_price)}</span>
            <span class="sale-profit">прибыль <b>${money(sale.profit)}</b></span>
          </summary>
          <dl class="calc">
            <dt>Выручка</dt><dd>${sale.qty} × ${money(sale.unit_price)}</dd><dd>${money(sale.revenue)}</dd>
            <dt>Себестоимость, сначала старые партии</dt><dd>${lotsText(sale.lots)}</dd><dd>−${money(sale.cogs)}</dd>
            <dt>Расходы</dt><dd>${expensesText(sale)}</dd><dd>−${money(sale.expenses)}</dd>
            <dt class="calc-total">Прибыль</dt><dd class="calc-total">маржа ${percent(sale.revenue ? (sale.profit / sale.revenue) * 100 : null)}</dd><dd class="calc-total">${money(sale.profit)}</dd>
          </dl>
          <p class="hint">Номер операции: ${escapeHtml(sale.external_id)}</p>
        </details></li>`).join('')}
    </ul>`
}

function renderReceipts(stock, stockDate) {
  if (stock.length === 0) return '<p class="empty">На эту дату поступлений ещё не было.</p>'
  return `
    <p class="hint">Все партии по ${day(stockDate)} включительно, даже если они пришли до начала периода: из них считается себестоимость.</p>
    <table class="numbers receipts">
      <thead><tr><th scope="col">Дата</th><th scope="col">Товар</th><th scope="col">Количество, шт</th><th scope="col">Цена закупки, ₽</th><th scope="col">Сумма, ₽</th><th scope="col">Осталось, шт</th></tr></thead>
      <tbody>
        ${stock.toSorted((a, b) => b.received_on.localeCompare(a.received_on) || b.receipt_id - a.receipt_id).map((lot) => `
          <tr>
            <th scope="row">${day(lot.received_on)}</th><td data-label="Товар" class="text">${escapeHtml(lot.product_name)}</td>
            <td data-label="Количество">${lot.qty}</td><td data-label="Цена закупки">${plainMoney(lot.unit_cost)}</td>
            <td data-label="Сумма">${plainMoney(lot.cost)}</td><td data-label="Осталось">${lot.qty_left}</td>
          </tr>`).join('')}
      </tbody>
    </table>`
}

const METRICS = {
  profit: { title: 'Прибыль', rule: 'Выручка минус себестоимость минус расходы площадки.' },
  revenue: { title: 'Выручка', rule: 'Количество умножаем на цену продажи.' },
  cogs: { title: 'Себестоимость', rule: 'Метод FIFO: сначала списывается самая старая партия, которая уже была на складе в день продажи.' },
  expenses: { title: 'Расходы', rule: 'Комиссия, логистика и реклама по этим продажам.' },
}

// Боковая панель «из чего сложилась сумма». Итог складывается из показанных строк, а не берётся готовым.
export function renderDetails(report, { metric, product, marketplace, kind }, { stockDate, periodText }) {
  if (metric === 'stock') return renderStockDetails(report.stock, product, stockDate)

  const sales = report.sales.filter((sale) => (!product || sale.product_id === Number(product)) && (!marketplace || sale.marketplace === marketplace))
  const field = kind || metric
  const where = [product && sales[0].product_name, marketplace && sales[0].marketplace_name].filter(Boolean).join(', ')
  const explain = {
    profit: (sale) => `${money(sale.revenue)} − ${money(sale.cogs)} − ${money(sale.expenses)}`,
    revenue: (sale) => `${sale.qty} × ${money(sale.unit_price)}`,
    cogs: (sale) => lotsText(sale.lots),
    expenses: (sale) => (kind ? KINDS[kind].toLowerCase() : expensesText(sale)),
  }[metric]

  return detailsFrame({
    title: kind ? `Расходы: ${KINDS[kind].toLowerCase()}` : METRICS[metric].title,
    subtitle: [where || 'Все товары и площадки', periodText].join(', '),
    rule: kind ? 'Сумма по каждой продаже.' : METRICS[metric].rule,
    rows: sales.map((sale) => ({
      name: `${sale.product_name}, ${sale.marketplace_name}`,
      note: `${day(sale.sold_on)}, ${sale.external_id}`,
      explain: explain(sale),
      value: sale[field],
    })),
    emptyText: 'Операций нет.',
  })
}

function renderStockDetails(stock, product, stockDate) {
  const all = stock.filter((lot) => !product || lot.product_id === Number(product))
  const lots = all.filter((lot) => lot.qty_left > 0)
  return detailsFrame({
    title: 'Деньги в остатках',
    subtitle: `${product ? all[0].product_name : 'Все товары'}, на конец дня ${day(stockDate)}`,
    rule: 'Непроданные штуки по цене той партии, в которой они пришли.',
    rows: lots.map((lot) => ({
      name: lot.product_name,
      note: `партия от ${day(lot.received_on)}`,
      explain: `${lot.qty_left} × ${money(lot.unit_cost)}`,
      value: lot.value_left,
    })),
    emptyText: 'На эту дату на складе пусто.',
  })
}

function detailsFrame({ title, subtitle, rule, rows, emptyText }) {
  return `
    <div class="dialog-body">
    <div class="dialog-head">
      <div><h2 id="details-title">${title}</h2><p>${escapeHtml(subtitle)}</p></div>
      <button class="close" type="button" data-action="close" aria-label="Закрыть">×</button>
    </div>
    <p class="details-total">${money(sum(rows, 'value'))}</p>
    <p class="hint">${rule}</p>
    <ul class="details-rows">
      ${rows.map((row) => `
        <li><b>${escapeHtml(row.name)}</b><b>${money(row.value)}</b><small>${escapeHtml(row.note)}</small><span>${row.explain}</span></li>`).join('')}
    </ul>
    ${rows.length === 0 ? `<p class="empty">${emptyText}</p>` : ''}
    </div>`
}

export function renderForm(type, catalog, today) {
  const isSale = type === 'sale'
  const moneyField = (name, label, value = '') => `
    <label>${label}<input name="${name}" inputmode="decimal" autocomplete="off" required value="${value}" placeholder="0"></label>`
  return `
    <form method="dialog" class="dialog-body" data-type="${type}" novalidate>
      <div class="dialog-head">
        <h2 id="form-title">${isSale ? 'Новая продажа' : 'Новое поступление'}</h2>
        <button class="close" type="button" data-action="close" aria-label="Закрыть">×</button>
      </div>
      <div class="fields">
        <label>Товар<select name="productId">${catalog.products.map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('')}</select></label>
        ${isSale ? `<label>Площадка<select name="marketplace">${catalog.marketplaces.map((item) => `<option value="${item.code}">${escapeHtml(item.name)}</option>`).join('')}</select></label>` : ''}
        <label>Дата<input type="date" name="date" required min="2020-01-01" max="${today}" value="${today}"></label>
        <label>Количество, шт<input name="qty" inputmode="numeric" autocomplete="off" required value="1"></label>
        ${isSale ? moneyField('unitPrice', 'Цена за штуку, ₽') : moneyField('unitCost', 'Цена закупки за штуку, ₽')}
      </div>
      ${isSale ? `
        <fieldset><legend>Расходы на всю продажу, ₽</legend>
          <div class="fields">${Object.entries(KINDS).map(([kind, name]) => moneyField(kind, name, '0')).join('')}</div>
        </fieldset>` : ''}
      <p class="hint">Можно задним числом: себестоимость следующих продаж пересчитается сама.</p>
      <p class="form-error" role="alert" hidden></p>
      <button class="button button-main" type="submit">${isSale ? 'Добавить продажу' : 'Добавить поступление'}</button>
    </form>`
}

export function renderNotice({ type, profitBefore, profitAfter, changed, hiddenByPeriod }) {
  const effect = profitBefore === profitAfter
    ? 'Прибыль за всё время не изменилась.'
    : `Прибыль за всё время: ${money(profitBefore)} → <b>${money(profitAfter)}</b>.`
  return `
    <div class="notice">
      <div>
        <p><b>${type === 'sale' ? 'Продажа добавлена.' : 'Поступление добавлено.'}</b> ${effect}${hiddenByPeriod ? ' Дата операции вне выбранного периода, поэтому на экране её нет.' : ''}</p>
        ${changed.length ? `
          <p>Изменилась себестоимость прежних продаж:</p>
          <ul>${changed.map(({ sale, before, after }) => `<li>${escapeHtml(sale.product_name)}, ${escapeHtml(sale.marketplace_name)}, ${day(sale.sold_on)}: ${money(before)} → ${money(after)}</li>`).join('')}</ul>` : ''}
      </div>
      <button class="close" type="button" data-action="hide-notice" aria-label="Скрыть">×</button>
    </div>`
}

function figure(text, filter) {
  const data = Object.entries(filter).map(([key, value]) => `data-${key}="${escapeHtml(value)}"`).join(' ')
  return `<button class="figure" type="button" data-action="details" ${data}>${text}</button>`
}

function toggle(name, current, options) {
  return `<div class="toggle">${Object.entries(options).map(([value, label]) => `
    <button type="button" data-action="set-view" data-name="${name}" data-value="${value}" aria-pressed="${value === current}">${label}</button>`).join('')}</div>`
}

function lotsByProduct(stock) {
  return Object.values(Object.groupBy(stock, (lot) => lot.product_id))
}

function lotsText(lots) {
  return lots.map((lot) => `${lot.qty} × ${money(lot.unit_cost)} <small>из партии ${day(lot.received_on)}</small>`).join(' + ')
}

function expensesText(sale) {
  return Object.keys(KINDS).map((kind) => `${KINDS[kind].toLowerCase()} ${money(sale[kind])}`).join(' + ')
}

function sum(rows, field) {
  return rows.reduce((total, row) => total + row[field], 0)
}
