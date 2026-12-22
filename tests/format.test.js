import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, addMonths, parseDate, rangeText } from '../app/format.js'

const TODAY = '2026-12-22'

test('дату понимаем так, как её пишут люди', () => {
  for (const text of ['22.12.2026', '22.12.26', '22/12/2026', '22122026', '221226', ' 22.12 ']) assert.equal(parseDate(text, TODAY), TODAY, text)
  assert.equal(parseDate('5.1.2026', TODAY), '2026-01-05')
  for (const text of ['', '31.02.2026', '32.13', 'вчера', '22.12.202']) assert.equal(parseDate(text, TODAY), '', text)
})

test('календарь переходит через границы месяцев и лет', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonths('2028-02-29', -12), '2027-02-28')
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15')
})

test('подпись периода не повторяет месяц и год', () => {
  const plain = (from, to) => rangeText(from, to).replaceAll('\u00a0', ' ')
  assert.equal(plain('2026-12-06', '2026-12-06'), '6 дек 2026')
  assert.equal(plain('2026-12-01', '2026-12-07'), '1–7 дек 2026')
  assert.equal(plain('2026-11-28', '2026-12-07'), '28 ноя – 7 дек 2026')
  assert.equal(plain('2025-12-28', '2026-01-03'), '28 дек 2025 – 3 янв 2026')
})
