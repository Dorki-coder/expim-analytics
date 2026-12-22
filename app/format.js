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
