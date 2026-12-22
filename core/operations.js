// Запись операций. Любая запись идёт одной транзакцией с пересчётом FIFO по затронутым товарам.
import { allocateFifo, NotEnoughStockError } from './fifo.js'

export const EXPENSE_KINDS = ['commission', 'logistics', 'ads']
const EXPENSE_LABELS = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' }
const FIRST_DATE = '2020-01-01' // раньше это почти наверняка опечатка в годе

// Потолки на одну операцию: сумма партии остаётся точной в целых копейках (JS хранит целые до 2^53).
const MAX_QTY = 100_000
const MAX_KOPECKS = 1_000_000_000 // 10 млн ₽

export class InputError extends Error {
  constructor(message, field) {
    super(message)
    this.field = field // имя поля формы, чтобы показать, где ошибка
  }
}

export function seed(db, { catalog, feeds }, today) {
  db.transaction(() => {
    for (const { sku, name } of catalog.products) db.run('INSERT INTO products (sku, name) VALUES (?, ?)', [sku, name])
    for (const { code, name } of catalog.marketplaces) db.run('INSERT INTO marketplaces (code, name) VALUES (?, ?)', [code, name])
    for (const { sku, marketplace, externalId } of catalog.listings) {
      db.run(
        'INSERT INTO product_listings (product_id, marketplace, external_id) SELECT id, ?, ? FROM products WHERE sku = ?',
        [marketplace, externalId, sku],
      )
    }
    for (const { externalId, sku, date, qty, unitCost } of catalog.receipts) {
      db.run(
        `INSERT INTO receipts (source, external_id, product_id, received_on, qty, unit_cost)
         SELECT 'purchases', ?, id, ?, ?, ? FROM products WHERE sku = ?`,
        [externalId, date, qty, unitCost, sku],
      )
    }
  })
  for (const feed of feeds) importMarketplaceFeed(db, feed, today)
}

// Повторная загрузка той же выгрузки ничего не удваивает, изменённая задним числом операция обновляется.
// Одна плохая строка отменяет всю выгрузку: в прототипе нет очереди для разбора таких строк.
export function importMarketplaceFeed(db, { marketplace, operations }, today) {
  return db.transaction(() => {
    const touched = new Set()
    for (const operation of operations) {
      checkSale(operation, today, `Операция ${operation.operationId}. `)
      const listing = db.get('SELECT id, product_id FROM product_listings WHERE marketplace = ? AND external_id = ?', [
        marketplace, operation.productId,
      ])
      if (!listing) throw new InputError(`Карточка ${operation.productId} (${marketplace}) не привязана к товару`)
      // Карточку могли перепривязать: тогда пересчитать надо и прежний товар.
      const previous = db.get(
        `SELECT l.product_id FROM sales s JOIN product_listings l ON l.id = s.listing_id
         WHERE s.source = ? AND s.external_id = ?`,
        [marketplace, operation.operationId],
      )
      if (previous) touched.add(previous.product_id)
      touched.add(listing.product_id)
      upsertSale(db, { ...operation, source: marketplace, externalId: operation.operationId, listingId: listing.id })
    }
    return recalculate(db, [...touched])
  })
}

export function addReceipt(db, { productId, date, qty, unitCost }, today) {
  checkDate(date, today)
  checkQty(qty)
  checkMoney(unitCost, 'Цена закупки', 'unitCost')
  if (!db.get('SELECT 1 FROM products WHERE id = ?', [productId])) throw new InputError('Выберите товар')

  return db.transaction(() => {
    db.run(
      `INSERT INTO receipts (source, external_id, product_id, received_on, qty, unit_cost)
       VALUES ('manual', ?, ?, ?, ?, ?)`,
      [nextManualId(db, 'receipts'), productId, date, qty, unitCost],
    )
    return recalculate(db, [productId])
  })
}

export function addSale(db, { productId, marketplace, date, qty, unitPrice, expenses }, today) {
  checkSale({ date, qty, unitPrice, expenses }, today)
  const listing = db.get('SELECT id FROM product_listings WHERE product_id = ? AND marketplace = ?', [productId, marketplace])
  if (!listing) throw new InputError('У товара нет карточки на этой площадке')

  return db.transaction(() => {
    const externalId = nextManualId(db, 'sales')
    upsertSale(db, { source: 'manual', externalId, listingId: listing.id, date, qty, unitPrice, expenses })
    return recalculate(db, [productId], externalId)
  })
}

function upsertSale(db, { source, externalId, listingId, date, qty, unitPrice, expenses }) {
  const { id } = db.get(
    `INSERT INTO sales (source, external_id, listing_id, sold_on, qty, unit_price)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (source, external_id) DO UPDATE SET
       listing_id = excluded.listing_id, sold_on = excluded.sold_on, qty = excluded.qty, unit_price = excluded.unit_price
     RETURNING id`,
    [source, externalId, listingId, date, qty, unitPrice],
  )
  for (const kind of EXPENSE_KINDS) {
    db.run(
      `INSERT INTO sale_expenses (sale_id, kind, amount) VALUES (?, ?, ?)
       ON CONFLICT (sale_id, kind) DO UPDATE SET amount = excluded.amount`,
      [id, kind, expenses[kind]],
    )
  }
}

// Пересобирает FIFO по всей истории товара: операция задним числом сдвигает партии у всех следующих продаж.
// Возвращает старые продажи, у которых из-за этого изменилась себестоимость.
function recalculate(db, productIds, newSaleExternalId) {
  const changed = []
  for (const productId of productIds) {
    const before = saleCosts(db, productId)
    const receipts = db.all('SELECT id, received_on AS date, qty FROM receipts WHERE product_id = ?', [productId])
    const sales = db.all(
      `SELECT s.id, s.sold_on AS date, s.qty, s.source, s.external_id, l.marketplace
       FROM sales s JOIN product_listings l ON l.id = s.listing_id WHERE l.product_id = ?`,
      [productId],
    )

    let allocations
    try {
      allocations = allocateFifo(receipts, sales)
    } catch (error) {
      if (error instanceof NotEnoughStockError) {
        error.isNewSale = error.sale.source === 'manual' && error.sale.external_id === newSaleExternalId
      }
      throw error
    }

    // Чистим и по продажам, и по партиям товара: продажа могла переехать с другого товара.
    db.run(
      `DELETE FROM sale_lots
       WHERE receipt_id IN (SELECT id FROM receipts WHERE product_id = :id)
          OR sale_id IN (SELECT s.id FROM sales s JOIN product_listings l ON l.id = s.listing_id WHERE l.product_id = :id)`,
      { ':id': productId },
    )
    for (const { saleId, receiptId, qty } of allocations) {
      db.run('INSERT INTO sale_lots (sale_id, receipt_id, qty) VALUES (?, ?, ?)', [saleId, receiptId, qty])
    }

    const after = saleCosts(db, productId)
    for (const [saleId, cost] of after) {
      if (before.has(saleId) && before.get(saleId) !== cost) changed.push({ saleId, before: before.get(saleId), after: cost })
    }
  }
  return changed
}

function saleCosts(db, productId) {
  // Только продажи, у которых уже есть партии: новая продажа ещё не посчитана, и «изменилась» не про неё.
  const rows = db.all(
    'SELECT sale_id, cogs FROM sale_economics WHERE product_id = ? AND sale_id IN (SELECT sale_id FROM sale_lots)',
    [productId],
  )
  return new Map(rows.map((row) => [row.sale_id, row.cogs]))
}

function nextManualId(db, table) {
  const { count } = db.get(`SELECT COUNT(*) AS count FROM ${table} WHERE source = 'manual'`)
  return `Р-${count + 1}`
}

function checkSale({ date, qty, unitPrice, expenses }, today, prefix = '') {
  checkDate(date, today, prefix)
  checkQty(qty, prefix)
  checkMoney(unitPrice, `${prefix}Цена продажи`, 'unitPrice')
  for (const kind of EXPENSE_KINDS) checkMoney(expenses?.[kind], `${prefix}${EXPENSE_LABELS[kind]}`, kind)
}

function checkDate(date, today, prefix = '') {
  if (!isRealDate(date)) throw new InputError(`${prefix}Укажите дату`, 'date')
  if (date < FIRST_DATE) throw new InputError(`${prefix}Проверьте год: дата слишком ранняя`, 'date')
  if (date > today) throw new InputError(`${prefix}Дата ещё не наступила`, 'date')
}

// 31 февраля Date молча превращает в март, поэтому сравниваем с исходной строкой.
function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}

function checkQty(value, prefix = '') {
  if (!Number.isSafeInteger(value) || value <= 0) throw new InputError(`${prefix}Количество: нужно целое число больше нуля`, 'qty')
  if (value > MAX_QTY) throw new InputError(`${prefix}Количество: не больше ${MAX_QTY.toLocaleString('ru-RU')} за одну операцию`, 'qty')
}

function checkMoney(value, label, field) {
  if (!Number.isSafeInteger(value) || value < 0) throw new InputError(`${label}: нужна сумма в рублях, например 1500 или 1500,50`, field)
  if (value > MAX_KOPECKS) throw new InputError(`${label}: не больше ${(MAX_KOPECKS / 100).toLocaleString('ru-RU')} ₽`, field)
}
