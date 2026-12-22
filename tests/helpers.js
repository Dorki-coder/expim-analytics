import { readFile } from 'node:fs/promises'
import initSqlJs from '../vendor/sql.js/sql-wasm.js'
import { loadSqlTexts, openDb } from '../core/db.js'
import { seed } from '../core/operations.js'

const root = new URL('../', import.meta.url)
const SQL = await initSqlJs()
const sqlTexts = await loadSqlTexts((path) => readFile(new URL(path, root), 'utf8'))

export async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, root), 'utf8'))
}

const fixtures = {
  catalog: await readJson('data/seed.json'),
  feeds: [await readJson('data/ozon.json'), await readJson('data/wb.json')],
}

export const TODAY = '2026-12-22'

export function createDb(data) {
  const db = openDb(SQL, sqlTexts)
  seed(db, data, TODAY)
  return db
}

export function createSeededDb() {
  return createDb(fixtures)
}

export function reopenDb(bytes) {
  return openDb(SQL, sqlTexts, bytes)
}
