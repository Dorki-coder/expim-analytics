// FIFO без базы и браузера: на входе партии и продажи одного товара, на выходе какая партия ушла в какую продажу.

export class NotEnoughStockError extends Error {
  constructor(sale, missing) {
    super(`На ${sale.date} не хватает ${missing} шт`)
    this.name = 'NotEnoughStockError'
    this.sale = sale
    this.missing = missing
  }
}

// Правило одного дня: сначала поступления, потом продажи. Точного времени в данных нет.
export function allocateFifo(receipts, sales) {
  const lots = receipts.toSorted(byDateThenId).map((receipt) => ({ ...receipt, left: receipt.qty }))
  const allocations = []

  for (const sale of sales.toSorted(byDateThenId)) {
    let needed = sale.qty
    for (const lot of lots) {
      if (needed === 0 || lot.date > sale.date) break // партия, пришедшая позже продажи, её не закрывает
      const taken = Math.min(lot.left, needed)
      if (taken === 0) continue
      lot.left -= taken
      needed -= taken
      allocations.push({ saleId: sale.id, receiptId: lot.id, qty: taken })
    }
    if (needed > 0) throw new NotEnoughStockError(sale, needed)
  }

  return allocations
}

function byDateThenId(a, b) {
  return a.date.localeCompare(b.date) || a.id - b.id
}
