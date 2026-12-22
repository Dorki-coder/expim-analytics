import assert from 'node:assert/strict'
import test from 'node:test'
import { allocateFifo, NotEnoughStockError } from '../core/fifo.js'

test('партии списываются от старой к новой, продажа может закрыться двумя', () => {
  const receipts = [
    { id: 2, date: '2026-12-03', qty: 3 },
    { id: 1, date: '2026-12-01', qty: 1 },
  ]
  const sales = [{ id: 10, date: '2026-12-05', qty: 2 }]
  assert.deepEqual(allocateFifo(receipts, sales), [
    { saleId: 10, receiptId: 1, qty: 1 },
    { saleId: 10, receiptId: 2, qty: 1 },
  ])
})

test('партия, пришедшая после продажи, её не закрывает', () => {
  const receipts = [{ id: 1, date: '2026-12-06', qty: 10 }]
  const sales = [{ id: 10, date: '2026-12-05', qty: 1 }]
  assert.throws(() => allocateFifo(receipts, sales), NotEnoughStockError)
})

test('поступление и продажа в один день: поступление считается первым', () => {
  const receipts = [{ id: 1, date: '2026-12-05', qty: 1 }]
  const sales = [{ id: 10, date: '2026-12-05', qty: 1 }]
  assert.equal(allocateFifo(receipts, sales).length, 1)
})
