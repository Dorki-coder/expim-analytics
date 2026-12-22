// Основной расчёт FIFO (core/fifo.js) против второго, на оконных функциях SQL (sql/reconciliation.sql):
// 200 случайных историй с операциями задним числом.
import assert from 'node:assert/strict'
import test from 'node:test'
import { NotEnoughStockError } from '../core/fifo.js'
import { addReceipt, addSale } from '../core/operations.js'
import { createSeededDb, TODAY } from './helpers.js'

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
    assert.equal(db.get(db.sql.reconciliation).mismatched_sales, 0)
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
