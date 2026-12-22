// Независимая проверка: те же себестоимости считает SQL на оконных функциях,
// другим способом (пересечение накопленных штук), на 200 случайных историях.
import assert from 'node:assert/strict'
import test from 'node:test'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale } from '../core/operations.js'
import { createSeededDb, TODAY } from './helpers.js'

const INTERVAL_FIFO = `
WITH lots AS (
  SELECT product_id, unit_cost,
         SUM(qty) OVER w - qty AS start, SUM(qty) OVER w AS finish
  FROM receipts WINDOW w AS (PARTITION BY product_id ORDER BY received_on, id)
), sold AS (
  SELECT s.id, l.product_id,
         SUM(s.qty) OVER w - s.qty AS start, SUM(s.qty) OVER w AS finish
  FROM sales s JOIN product_listings l ON l.id = s.listing_id
  WINDOW w AS (PARTITION BY l.product_id ORDER BY s.sold_on, s.id)
)
SELECT sold.id, SUM((MIN(sold.finish, lots.finish) - MAX(sold.start, lots.start)) * lots.unit_cost) AS cogs
FROM sold JOIN lots ON lots.product_id = sold.product_id AND lots.start < sold.finish AND lots.finish > sold.start
GROUP BY sold.id ORDER BY sold.id`

test('два независимых расчёта FIFO совпадают на случайных историях', () => {
  const random = createRandom(20261222)
  const int = (min, max) => min + Math.floor(random() * (max - min + 1))
  let accepted = 0
  let rejected = 0

  for (let history = 0; history < 200; history++) {
    const db = createSeededDb()
    for (let step = 0; step < 15; step++) {
      const common = { productId: int(1, 2), date: `2026-12-${String(int(1, 20)).padStart(2, '0')}`, qty: int(1, 4) }
      try {
        if (random() < 0.5) addReceipt(db, { ...common, unitCost: int(1, 200000) }, TODAY)
        else addSale(db, { ...common, marketplace: 'wb', unitPrice: 200000, expenses: { commission: 0, logistics: 0, ads: 0 } }, TODAY)
        accepted++
      } catch (error) {
        if (!(error instanceof NotEnoughStockError)) throw error
        rejected++
      }
    }
    assert.deepEqual(db.all('SELECT sale_id AS id, cogs FROM sale_economics ORDER BY sale_id'), db.all(INTERVAL_FIFO))
  }
  assert.ok(accepted > 1000 && rejected > 100, `принято ${accepted}, отклонено ${rejected}`)
})

// Случайные числа с зерном, чтобы упавший тест повторялся.
function createRandom(seed) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
