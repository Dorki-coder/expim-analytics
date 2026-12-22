// Отчёты: только чтение. Вся арифметика в SQL, здесь результат раскладывается по полкам.

export function getReport(db, { from = null, to = null }) {
  const period = { ':from': from, ':to': to }
  const slices = db.all(db.sql.profit_report, period)
  const lotsBySale = Object.groupBy(db.all(db.sql.sale_lots_list, period), (lot) => lot.sale_id)

  const slice = (name) => slices.filter((row) => row.slice === name)
  const total = slice('total')[0] ?? null // null: продаж за период нет
  const products = slice('product')
  const productMarketplaces = slice('product_marketplace')

  return {
    total,
    products,
    productMarketplaces,
    marketplaces: slice('marketplace'),
    days: slice('day').toSorted((a, b) => a.day.localeCompare(b.day)),
    insights: total && getInsights(total, products, productMarketplaces),
    sales: db.all(db.sql.sales_list, period).map((sale) => ({ ...sale, lots: lotsBySale[sale.sale_id] ?? [] })),
    // Остаток всегда на конец периода: на эту дату он и был на складе.
    stock: getStock(db, to),
  }
}

export function getStock(db, asOf = null) {
  return db.all(db.sql.stock_lots, { ':as_of': asOf })
}

// Прибыль по дням за всё время: для графика и отметок в календаре.
export function getDays(db) {
  return db.all('SELECT sold_on AS day, SUM(revenue - cogs - commission - logistics - ads) AS profit FROM sale_economics GROUP BY sold_on ORDER BY sold_on')
}

export function getAllTimeProfit(db) {
  return db.get('SELECT COALESCE(SUM(revenue - cogs - commission - logistics - ads), 0) AS profit FROM sale_economics').profit
}

export function getSale(db, saleId) {
  return db.get(`SELECT *, commission + logistics + ads AS expenses, revenue - cogs - commission - logistics - ads AS profit
    FROM sale_economics WHERE sale_id = ?`, [saleId])
}

// Что собственнику стоит заметить первым. null: сказать нечего.
function getInsights(total, products, productMarketplaces) {
  const byMargin = productMarketplaces.filter((row) => row.margin_pct !== null).toSorted((a, b) => a.margin_pct - b.margin_pct)
  const [kind, amount] = Object.entries({ commission: total.commission, logistics: total.logistics, ads: total.ads }).toSorted((a, b) => b[1] - a[1])[0]
  const losing = productMarketplaces.filter((row) => row.profit < 0) // товар может быть в плюсе в целом и в минусе на одной площадке
  return {
    losing: losing.length ? {
      place: losing.length === 1 ? losing[0] : null,
      products: new Set(losing.map((row) => row.product_id)).size,
      profit: losing.reduce((sum, row) => sum + row.profit, 0),
    } : null,
    best: products[0].profit > 0 ? products[0] : null,
    biggestExpense: amount > 0 ? { kind, amount } : null,
    weakest: !losing.length && byMargin.length > 1 ? byMargin[0] : null,
  }
}

// Дорогая проверка по всей истории: запускается после записи, а не при каждом открытии отчёта.
export function getReconciliation(db) {
  const { purchased, sold_cost, mismatched_sales } = db.get(db.sql.reconciliation)
  return { purchased, soldCost: sold_cost, mismatchedSales: mismatched_sales }
}

export function getCatalog(db) {
  return {
    products: db.all('SELECT id, name FROM products ORDER BY name'),
    marketplaces: db.all('SELECT code, name FROM marketplaces ORDER BY name'),
  }
}
