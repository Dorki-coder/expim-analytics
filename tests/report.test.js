import assert from 'node:assert/strict'
import test from 'node:test'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale, importMarketplaceFeed, InputError } from '../core/operations.js'
import { getAllTimeProfit, getDays, getReconciliation, getReport } from '../core/reports.js'
import { createBigShop } from '../data/big-shop.js'
import { createDb, createSeededDb, readJson, reopenDb, TODAY } from './helpers.js'

const RUB = 100
const ALL_TIME = {}
const NO_EXPENSES = { commission: 0, logistics: 0, ads: 0 }
const [PRODUCT_A, PRODUCT_B] = [1, 2]

function rubles(row) {
  return { revenue: row.revenue / RUB, cogs: row.cogs / RUB, expenses: row.expenses / RUB, profit: row.profit / RUB, margin: row.margin_pct }
}

function stockValue(report) {
  return report.stock.reduce((sum, lot) => sum + lot.value_left, 0) / RUB
}

test('исходные данные: итог, товары, площадки и остатки сходятся с ручным расчётом', () => {
  const db = createSeededDb()
  const report = getReport(db, ALL_TIME)

  assert.deepEqual(rubles(report.total), { revenue: 6900, cogs: 4000, expenses: 1290, profit: 1610, margin: 23.3 })
  assert.deepEqual(report.sales.map((sale) => [sale.external_id, sale.cogs / RUB, sale.profit / RUB]), [
    ['OZ-1002', 1200, 760],
    ['WB-5001', 1000, 200],
    ['OZ-1001', 1800, 650],
  ])
  assert.deepEqual(report.marketplaces.map((row) => [row.marketplace, row.revenue / RUB, row.profit / RUB]), [
    ['ozon', 5400, 1410],
    ['wb', 1500, 200],
  ])
  assert.deepEqual(report.products.map((row) => [row.product_name, row.profit / RUB]), [['Товар А', 850], ['Товар Б', 760]])
  assert.deepEqual(report.stock.filter((lot) => lot.qty_left).map((lot) => [lot.product_name, lot.qty_left, lot.value_left / RUB]), [
    ['Товар А', 1, 1000],
    ['Товар Б', 3, 1800],
  ])
  assert.equal(getReconciliation(db).mismatchedSales, 0)
})

test('поступление задним числом меняет себестоимость следующих продаж', () => {
  const db = createSeededDb()
  const changed = addReceipt(db, { productId: PRODUCT_A, date: '2026-12-02', qty: 1, unitCost: 500 * RUB }, TODAY)

  // Ozon 05.12 теперь 800 + 500 вместо 800 + 1 000. WB 06.12 по-прежнему из партии по 1 000.
  assert.deepEqual(changed, [{ saleId: 1, before: 1800 * RUB, after: 1300 * RUB }])
  assert.equal(getReport(db, ALL_TIME).total.profit, 2110 * RUB)
})

test('продажа задним числом сдвигает партии у всех следующих продаж товара', () => {
  const db = createSeededDb()
  const sale = { productId: PRODUCT_A, marketplace: 'wb', date: '2026-12-02', qty: 1, unitPrice: 1500 * RUB, expenses: NO_EXPENSES }
  const changed = addSale(db, sale, TODAY)

  assert.deepEqual(changed, [{ saleId: 1, before: 1800 * RUB, after: 2000 * RUB }])
  const report = getReport(db, ALL_TIME)
  assert.equal(report.total.cogs, 5000 * RUB)
  assert.equal(stockValue(report), 1800)
})

test('продажа больше остатка не сохраняется целиком', () => {
  const db = createSeededDb()
  const sale = { productId: PRODUCT_A, marketplace: 'ozon', date: '2026-12-10', qty: 2, unitPrice: 1500 * RUB, expenses: NO_EXPENSES }
  assert.throws(() => addSale(db, sale, TODAY), (error) => error instanceof NotEnoughStockError && error.missing === 1 && error.isNewSale)
  assert.equal(getReport(db, ALL_TIME).total.profit, 1610 * RUB)
  assert.equal(getReport(db, ALL_TIME).sales.length, 3)
})

test('продажа задним числом, из-за которой не хватит на следующую, тоже не сохраняется', () => {
  const db = createSeededDb()
  const sale = { productId: PRODUCT_A, marketplace: 'ozon', date: '2026-12-04', qty: 2, unitPrice: 1500 * RUB, expenses: NO_EXPENSES }
  assert.throws(() => addSale(db, sale, TODAY), (error) => error.isNewSale === false && error.sale.external_id === 'WB-5001')
  assert.equal(getReport(db, ALL_TIME).total.profit, 1610 * RUB)
})

test('фильтр отбирает продажи, но FIFO считает по всей истории, а остаток показывает на конец периода', () => {
  const db = createSeededDb()

  const wbDay = getReport(db, { from: '2026-12-06', to: '2026-12-06' })
  assert.deepEqual(rubles(wbDay.total), { revenue: 1500, cogs: 1000, expenses: 300, profit: 200, margin: 13.3 })
  assert.equal(stockValue(wbDay), 1000 + 3000)

  const beforeSales = getReport(db, { to: '2026-12-04' })
  assert.equal(beforeSales.total, null)
  assert.equal(stockValue(beforeSales), 6800)
})

test('повторная загрузка выгрузки ничего не удваивает, исправленная операция обновляется', async () => {
  const db = createSeededDb()
  const feed = await readJson('data/ozon.json')
  assert.deepEqual(importMarketplaceFeed(db, feed, TODAY), [])
  assert.equal(getReport(db, ALL_TIME).total.profit, 1610 * RUB)

  feed.operations[0].qty = 1 // Ozon задним числом отменил одну штуку
  importMarketplaceFeed(db, feed, TODAY)
  const report = getReport(db, ALL_TIME)
  assert.equal(report.sales.length, 3)
  assert.equal(report.total.revenue, 5400 * RUB)
  assert.equal(report.sales.find((sale) => sale.external_id === 'OZ-1001').cogs, 800 * RUB)
})

test('ошибки ввода и сохранение базы', () => {
  const db = createSeededDb()
  const receipt = { productId: PRODUCT_B, date: '2026-12-08', qty: 1, unitCost: 700 * RUB }
  assert.throws(() => addReceipt(db, { ...receipt, qty: 1.5 }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, unitCost: NaN }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, date: '2027-01-01' }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, date: '0026-12-06' }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, date: '2026-02-31' }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, qty: 999_999_999 }, TODAY), InputError)
  assert.throws(() => addReceipt(db, { ...receipt, unitCost: 1e12 }, TODAY), InputError)

  addReceipt(db, receipt, TODAY)
  const reopened = reopenDb(db.export())
  assert.equal(stockValue(getReport(reopened, ALL_TIME)), 3500)
  assert.equal(db.get('PRAGMA foreign_keys').foreign_keys, 1)
})

test('выгрузка с плохой строкой отклоняется целиком и называет операцию', async () => {
  const db = createSeededDb()
  const feed = await readJson('data/wb.json')
  const good = feed.operations[0]
  const broken = [{ date: '2026-12-06T10:15:00Z' }, { date: '2027-05-01' }, { unitPrice: 100.5 }, { qty: 0 }, { expenses: { commission: 0 } }]
  for (const change of broken) {
    const operations = [{ ...good, unitPrice: 1 }, { ...good, operationId: 'WB-9', ...change }]
    assert.throws(() => importMarketplaceFeed(db, { ...feed, operations }, TODAY), (error) => error instanceof InputError && error.message.includes('WB-9'))
  }
  assert.equal(getReport(db, ALL_TIME).total.profit, 1610 * RUB)
})

test('об изменении себестоимости сообщаем, даже если раньше она была нулевой', () => {
  const db = createSeededDb()
  addReceipt(db, { productId: PRODUCT_B, date: '2026-12-01', qty: 2, unitCost: 0 }, TODAY)
  const changed = addReceipt(db, { productId: PRODUCT_B, date: '2026-11-30', qty: 2, unitCost: 500 * RUB }, TODAY)
  assert.deepEqual(changed.map(({ before, after }) => [before / RUB, after / RUB]), [[0, 1000]])
})

test('сверка замечает испорченный расчёт', () => {
  const breakages = [
    'UPDATE sale_lots SET qty = 2 WHERE sale_id = 1 AND receipt_id = 1',
    'DELETE FROM sale_lots WHERE sale_id = 2',
    "UPDATE receipts SET received_on = '2026-12-20' WHERE product_id = 2", // партия «пришла» позже продажи
  ]
  for (const sql of breakages) {
    const db = createSeededDb()
    db.run(sql)
    assert.equal(getReconciliation(db).mismatchedSales, 1, sql)
  }
})

test('прибыль по дням складывается в общую прибыль, период отсекает лишние дни', () => {
  const db = createSeededDb()
  const byDay = ({ days }) => days.map((row) => [row.day, row.profit / RUB])

  assert.deepEqual(byDay(getReport(db, ALL_TIME)), [['2026-12-05', 650], ['2026-12-06', 200], ['2026-12-07', 760]])
  assert.deepEqual(byDay(getReport(db, { from: '2026-12-06', to: '2026-12-06' })), [['2026-12-06', 200]])
})

test('выводы: лучший товар, главный расход и слабая маржа, а при убытке убыточная связка', () => {
  const db = createSeededDb()
  const { insights } = getReport(db, ALL_TIME)
  assert.equal(insights.best.product_name, 'Товар А')
  assert.deepEqual(insights.biggestExpense, { kind: 'commission', amount: 690 * RUB })
  assert.deepEqual([insights.weakest.product_name, insights.weakest.marketplace], ['Товар А', 'wb'])
  assert.equal(insights.losing, null)

  addSale(db, { productId: PRODUCT_B, marketplace: 'wb', date: '2026-12-08', qty: 1, unitPrice: 100 * RUB, expenses: NO_EXPENSES }, TODAY)
  const afterLoss = getReport(db, ALL_TIME).insights
  assert.deepEqual([afterLoss.losing.place.product_name, afterLoss.losing.place.marketplace, afterLoss.losing.profit], ['Товар Б', 'wb', -500 * RUB])
  assert.equal(afterLoss.weakest, null)
  assert.equal(getReport(db, { from: '2026-12-20' }).insights, null)
})

test('расчёт до сохранения ничего не меняет в базе, даже если внутри ошибка', () => {
  const db = createSeededDb()
  const receipt = { productId: PRODUCT_A, date: '2026-12-02', qty: 1, unitCost: 500 * RUB }
  const before = getReport(db, ALL_TIME)

  const trialProfit = db.dryRun(() => {
    addReceipt(db, receipt, TODAY)
    return getReport(db, ALL_TIME).total.profit
  })
  assert.equal(trialProfit, 2110 * RUB)
  assert.throws(() => db.dryRun(() => addReceipt(db, { ...receipt, qty: 0 }, TODAY)), InputError)
  assert.deepEqual(getReport(db, ALL_TIME), before)
})

test('большой магазин: одинаковый при каждой сборке, проходит FIFO и сверку, все разрезы дают один итог', () => {
  const shop = createBigShop(TODAY)
  assert.deepEqual(createBigShop(TODAY), shop)

  const db = createDb(shop)
  const { total, sales, products, marketplaces, productMarketplaces, days, insights } = getReport(db, ALL_TIME)
  assert.ok(sales.length > 5000 && products.length === 48)
  for (const slice of [sales, products, marketplaces, productMarketplaces, days]) {
    for (const key of ['revenue', 'cogs', 'expenses', 'profit']) assert.equal(slice.reduce((sum, row) => sum + row[key], 0), total[key])
  }
  assert.equal(getAllTimeProfit(db), total.profit)
  assert.deepEqual(getDays(db), days.map(({ day, profit }) => ({ day, profit })))
  assert.equal(getReconciliation(db).mismatchedSales, 0)
  assert.ok(insights.losing.products > 1 && insights.losing.place === null)
})
