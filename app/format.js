import { isRealDate } from '../core/operations.js'

const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const NBSP = '\u00a0'
const DAY_MS = 24 * 60 * 60 * 1000

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

export function money(kopecks) {
  return `${plainMoney(kopecks)}${NBSP}₽`
}

export function plainMoney(kopecks) {
  const digits = kopecks % 100 === 0 ? 0 : 2
  const text = (Math.abs(kopecks) / 100).toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return kopecks < 0 ? `−${text}` : text
}

export function percent(value) {
  if (value === null) return 'нет'
  return `${value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}${NBSP}%`
}

export function day(date) {
  const [year, month, dayOfMonth] = date.split('-').map(Number)
  const yearText = year === new Date().getFullYear() ? '' : `${NBSP}${year}`
  return `${dayOfMonth}${NBSP}${MONTHS[month - 1]}${yearText}`
}

export function shortDay(date) {
  const [, monthNumber, dayOfMonth] = date.split('-').map(Number)
  return `${dayOfMonth}${NBSP}${MONTHS_SHORT[monthNumber - 1]}`
}

// '2026-12' → «дек 2026»
export function month(key) {
  const [year, monthNumber] = key.split('-').map(Number)
  return `${MONTHS_SHORT[monthNumber - 1]}${NBSP}${year}`
}

// '2026-12' → «Декабрь 2026»
export function monthTitle(key) {
  const [year, monthNumber] = key.split('-').map(Number)
  return `${MONTHS_FULL[monthNumber - 1]} ${year}`
}

export function fullDay(date) {
  const [year, monthNumber, dayOfMonth] = date.split('-').map(Number)
  return `${dayOfMonth} ${MONTHS[monthNumber - 1]} ${year}`
}

export function rangeText(from, to) {
  const year = `${NBSP}${to.slice(0, 4)}`
  if (from === to) return shortDay(from) + year
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${shortDay(to)}${year}`
  return `${shortDay(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : NBSP + from.slice(0, 4)} – ${shortDay(to)}${year}`
}

// '2026-12-22' → «22.12.2026»
export function dateText(date) {
  return date.split('-').reverse().join('.')
}

// «22.12.2026», «5.12.26», «22122026» и «5.12» (год из today) → '2026-12-22'. Не дата: ''.
export function parseDate(text, today) {
  const match = /^(\d{1,2})[./\- ]?(\d{1,2})(?:[./\- ]?(\d{4}|\d{2}))?$/.exec(text.trim())
  if (!match) return ''
  const [, dayOfMonth, monthNumber, year = today.slice(0, 4)] = match
  const date = [year.padStart(4, '20'), monthNumber.padStart(2, '0'), dayOfMonth.padStart(2, '0')].join('-')
  return isRealDate(date) ? date : ''
}

export function addDays(date, count) {
  return new Date(Date.parse(date) + count * DAY_MS).toISOString().slice(0, 10)
}

// 31 января плюс месяц: 28 февраля, а не 3 марта.
export function addMonths(date, count) {
  const [year, monthNumber, dayOfMonth] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, monthNumber + count, 0))
  return addDays(lastDay.toISOString().slice(0, 10), Math.min(0, dayOfMonth - lastDay.getUTCDate()))
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
}

export function eachDay(from, to) {
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => new Date(Date.parse(from) + index * DAY_MS).toISOString().slice(0, 10))
}

export function plural(count, one, few, many) {
  const form = { one, few, many }[new Intl.PluralRules('ru').select(count)] ?? many
  return `${count.toLocaleString('ru-RU')}${NBSP}${form}`
}

// «1 500,50» → 150050 копеек. Через строку, без дробной арифметики. Не сумма: NaN.
export function parseRubles(text) {
  const match = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(text.replace(/[\s₽]/g, ''))
  if (!match) return NaN
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

export function isoDate(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}
