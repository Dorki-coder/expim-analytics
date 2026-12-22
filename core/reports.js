// Отчёты: только чтение. Вся арифметика в SQL, здесь результат раскладывается по полкам.

export function getReport(db, { from = null, to = null }) {
  const period = { ':from': from, ':to': to }
  const slices = db.all(db.sql.profit_report, period)
  const lotsBySale = Object.groupBy(db.all(db.sql.sale_lots_list, period), (lot) => lot.sale_id)
  const { purchased, sold_cost, stock_value, units_without_cost } = db.get(db.sql.reconciliation)

  return {
    total: slices.find((row) => row.slice === 'total') ?? null, // null: продаж за период нет
    products: slices.filter((row) => row.slice === 'product'),
    marketplaces: slices.filter((row) => row.slice === 'marketplace'),
    productMarketplaces: slices.filter((row) => row.slice === 'product_marketplace'),
    sales: db.all(db.sql.sales_list, period).map((sale) => ({ ...sale, lots: lotsBySale[sale.sale_id] ?? [] })),
    // Остаток всегда на конец периода: на эту дату он и был на складе.
    stock: db.all(db.sql.stock_lots, { ':as_of': to }),
    reconciliation: {
      purchased, soldCost: sold_cost, stockValue: stock_value,
      ok: purchased === sold_cost + stock_value && units_without_cost === 0,
    },
  }
}

export function getCatalog(db) {
  return {
    products: db.all('SELECT id, name FROM products ORDER BY name'),
    marketplaces: db.all('SELECT code, name FROM marketplaces ORDER BY name'),
    ...db.get(`SELECT MIN(date) AS firstDate, MAX(date) AS lastDate
               FROM (SELECT received_on AS date FROM receipts UNION ALL SELECT sold_on FROM sales)`),
  }
}
