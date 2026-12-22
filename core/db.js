// Тонкая обёртка над sql.js (SQLite, собранный в WebAssembly). Один и тот же код работает в браузере и в тестах.

const SQL_FILES = ['schema', 'profit_report', 'sales_list', 'sale_lots_list', 'stock_lots', 'reconciliation']

export async function loadSqlTexts(readText) {
  const texts = await Promise.all(SQL_FILES.map((name) => readText(`sql/${name}.sql`)))
  return Object.fromEntries(SQL_FILES.map((name, index) => [name, texts[index]]))
}

export function openDb(SQL, sqlTexts, bytes) {
  const raw = new SQL.Database(bytes)
  const db = {
    sql: sqlTexts,
    all(sql, params) {
      const statement = raw.prepare(sql)
      try {
        statement.bind(params)
        const rows = []
        while (statement.step()) rows.push(statement.getAsObject())
        return rows
      } finally {
        statement.free()
      }
    },
    get(sql, params) { return db.all(sql, params)[0] },
    run(sql, params) { raw.run(sql, params) },
    // Либо записалось всё вместе с пересчётом, либо ничего. SAVEPOINT, а не BEGIN: можно вкладывать друг в друга.
    transaction(action) {
      raw.run('SAVEPOINT step')
      try {
        const result = action()
        raw.run('RELEASE step')
        return result
      } catch (error) {
        raw.run('ROLLBACK TO step')
        raw.run('RELEASE step')
        throw error
      }
    },
    // Выполнить по-настоящему, посмотреть на результат и всё откатить.
    dryRun(action) {
      raw.run('SAVEPOINT trial')
      try {
        return action()
      } finally {
        raw.run('ROLLBACK TO trial')
        raw.run('RELEASE trial')
      }
    },
    export() {
      const data = raw.export()
      raw.run('PRAGMA foreign_keys = ON') // export() переоткрывает базу и сбрасывает настройку
      return data
    },
  }
  raw.run('PRAGMA foreign_keys = ON')
  if (!bytes) raw.exec(sqlTexts.schema)
  return db
}
