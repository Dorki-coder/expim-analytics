// Кирпичики интерфейса. Из них собран экран (views.js) и страница с образцами (design.html).
import { escapeHtml } from './format.js'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 8v5M12 16.5v.01M12 3.5l9 16H3z',
  right: 'M9.5 6l6 6-6 6',
  down: 'M6 9.5l6 6 6-6',
}

export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`
}

export function dataAttributes(data) {
  return Object.entries(data).map(([key, value]) => `data-${key}="${escapeHtml(value)}"`).join(' ')
}

// Сумма, которую можно раскрыть до операций.
export function figure(text, filter, className = '') {
  return `<button class="figure ${className}" type="button" data-action="details" ${dataAttributes(filter)}>${text}</button>`
}

export function toggle(name, current, options, label) {
  return `
    <div class="toggle" role="group" aria-label="${label}">
      ${Object.entries(options).map(([value, text]) => `
        <button type="button" data-action="set-view" data-name="${name}" data-value="${value}" aria-pressed="${value === current}">${text}</button>`).join('')}
    </div>`
}

export function closeButton(action, label = 'Закрыть') {
  return `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}">${icon('close')}</button>`
}

export function field(label, control) {
  return `<label class="field">${label}${control}</label>`
}

export function message(html, { action = '', isBad = false } = {}) {
  return `<div class="message ${isBad ? 'is-bad' : ''}">${icon(isBad ? 'alert' : 'check')}<div>${html}</div>${action}</div>`
}

// Каскад: каждая полоса начинается там, где закончилась предыдущая. Строки: { name, value, tone, share, filter, isTotal }.
// Положительные value прибавляются, отрицательные вычитаются, isTotal рисуется от нуля.
export function cascade(rows, formatValue) {
  let level = 0
  const spans = rows.map(({ value, isTotal }) => {
    const from = isTotal ? 0 : level
    const to = isTotal ? value : level + value
    level = to
    return [Math.min(from, to), Math.max(from, to)]
  })
  const min = Math.min(0, ...spans.flat())
  const size = Math.max(...spans.flat()) - min || 1
  return `
    <div class="cascade">
      ${rows.map(({ name, value, tone, share, filter, isTotal }, index) => {
        const [from, to] = spans[index]
        return `
          <button type="button" class="tone-${tone} ${isTotal ? 'is-total' : ''}" data-action="details" ${dataAttributes(filter)}>
            <span class="cascade-name">${name}</span>
            <span class="cascade-track"><span class="cascade-bar" style="left:${((from - min) / size) * 100}%;width:${((to - from) / size) * 100}%"></span></span>
            <span class="cascade-value">${formatValue(value)}</span>
            <small>${share}</small>
          </button>`
      }).join('')}
    </div>`
}

// Столбики от нулевой линии: прибыль вверх, убыток вниз. Точки: { value, label, tip, data }.
export function columns(points, formatValue, showEach) {
  const max = Math.max(0, ...points.map((point) => point.value))
  const min = Math.min(0, ...points.map((point) => point.value))
  const size = max - min || 1
  const zero = (max / size) * 100
  return `
    <div class="days">
      ${points.map(({ value, tip, data }) => {
        const height = (Math.abs(value) / size) * 100
        const top = value < 0 ? zero : zero - height
        return `
          <button type="button" data-action="set-period" ${dataAttributes(data)} data-tip="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
            ${value === 0 ? '' : `<span class="day-bar ${value < 0 ? 'is-loss' : ''}" style="top:${top}%;height:${height}%"></span>`}
            ${showEach && value !== 0 ? `<span class="day-value" style="top:${Math.min(top, zero)}%">${formatValue(value)}</span>` : ''}
          </button>`
      }).join('')}
      <span class="day-zero" style="top:${zero}%"></span>
    </div>
    <div class="days-axis ${showEach ? 'is-each' : ''}" aria-hidden="true">
      ${(showEach ? points : [points[0], points.at(-1)]).map((point) => `<span>${point.label}</span>`).join('')}
    </div>`
}
