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
    stock: db.all(db.sql.stock_lots, { ':as_of': to }),
  }
}

// Что собственнику стоит заметить первым. null: сказать нечего.
function getInsights(total, products, productMarketplaces) {
  const byMargin = productMarketplaces.filter((row) => row.margin_pct !== null).toSorted((a, b) => a.margin_pct - b.margin_pct)
  const [kind, amount] = Object.entries({ commission: total.commission, logistics: total.logistics, ads: total.ads }).toSorted((a, b) => b[1] - a[1])[0]
  const worst = productMarketplaces.at(-1) // строки отсортированы по прибыли
  const losing = worst.profit < 0 ? worst : null
  return {
    losing,
    best: products[0].profit > 0 ? products[0] : null,
    biggestExpense: amount > 0 ? { kind, amount } : null,
    weakest: !losing && byMargin.length > 1 ? byMargin[0] : null,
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
