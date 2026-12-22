const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const NBSP = '\u00a0'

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
