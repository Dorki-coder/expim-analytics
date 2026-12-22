// Кирпичики интерфейса. Из них собран экран (views.js) и страница с образцами (design.html).
import { dateText, escapeHtml } from './format.js'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 8v5M12 16.5v.01M12 3.5l9 16H3z',
  right: 'M9.5 6l6 6-6 6',
  left: 'M14.5 6l-6 6 6 6',
  down: 'M6 9.5l6 6 6-6',
  minus: 'M5 12h14',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l5 5',
  calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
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

// Поле: подпись сверху, текст ошибки снизу. Ошибка ложится в промежуток между рядами, поэтому форма не прыгает.
export function field(name, label, control) {
  return `
    <div class="field" data-field="${name}">
      <label id="f-${name}-label" for="f-${name}">${label}</label>
      ${control}
      <small class="field-error" id="f-${name}-error"></small>
    </div>`
}

export function moneyInput(name, value = '') {
  return `<span class="control"><input type="text" id="f-${name}" name="${name}" data-money inputmode="decimal" autocomplete="off" value="${value}" placeholder="0" aria-describedby="f-${name}-error"><span class="affix">₽</span></span>`
}

export function stepper(name, value) {
  const button = (change, label, iconName) => `<button class="icon-button" type="button" data-step="${change}" aria-label="${label}">${icon(iconName)}</button>`
  return `
    <span class="control stepper">
      ${button(-1, 'Уменьшить', 'minus')}
      <input type="text" id="f-${name}" name="${name}" data-stepper inputmode="numeric" autocomplete="off" value="${value}" aria-describedby="f-${name}-error">
      ${button(1, 'Увеличить', 'plus')}
    </span>`
}

// Список, когда вариантов много. Варианты: { value, text, note }.
export function selectBox(name, items, selected = items[0]) {
  const content = ({ text, note }) => `<span>${escapeHtml(text)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ''}`
  return `
    <select-box>
      <button class="control select-button" type="button" id="f-${name}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="f-${name}-list" aria-labelledby="f-${name}-label f-${name}-value">
        <span class="select-value" id="f-${name}-value">${content(selected)}</span>${icon('down')}
      </button>
      <ul class="popover listbox" id="f-${name}-list" role="listbox" aria-labelledby="f-${name}-label" popover>
        ${items.map((item, index) => `
          <li role="option" id="f-${name}-${index}" data-value="${escapeHtml(item.value)}" data-text="${escapeHtml(item.text)}" aria-selected="${item === selected}">
            <span class="select-value">${content(item)}</span>${icon('check')}
          </li>`).join('')}
      </ul>
      <input type="hidden" name="${name}" value="${escapeHtml(selected.value)}">
    </select-box>`
}

// Выбор одного из двух-пяти: все варианты сразу на виду.
export function choice(name, label, items, selected = items[0].value) {
  return `
    <fieldset class="field" data-field="${name}">
      <legend>${label}</legend>
      <div class="toggle choice">
        ${items.map(({ value, text }) => `<label><input type="radio" name="${name}" value="${escapeHtml(value)}" ${value === selected ? 'checked' : ''}><span>${escapeHtml(text)}</span></label>`).join('')}
      </div>
    </fieldset>`
}

export function dateInput(name, value, max) {
  return `
    <date-picker value="${value}" max="${max}">
      <span class="control">
        <input type="text" id="f-${name}" inputmode="numeric" autocomplete="off" value="${dateText(value)}" placeholder="дд.мм.гггг" aria-describedby="f-${name}-error">
        <button class="icon-button" type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="Открыть календарь">${icon('calendar')}</button>
      </span>
      <div class="popover calendar" role="dialog" aria-label="Выбор даты" popover></div>
      <input type="hidden" name="${name}" value="${value}">
    </date-picker>`
}

export function dateRange(max) {
  return `
    <date-picker range max="${max}">
      <button class="button range-button" type="button" aria-haspopup="dialog" aria-expanded="false">${icon('calendar')}<span>Выбрать даты</span></button>
      <div class="popover calendar" role="dialog" aria-label="Выбор периода" popover></div>
    </date-picker>`
}

// Постоянное сообщение в странице. С isToast всплывает поверх неё и ничего не сдвигает.
export function message(html, { action = '', isBad = false, isToast = false } = {}) {
  return `<div class="message ${isBad ? 'is-bad' : ''} ${isToast ? 'toast' : ''}">${icon(isBad ? 'alert' : 'check')}<div>${html}</div>${action}</div>`
}

// Полоски от одного края в одном масштабе: длину легко сравнить. Строки: { name, note, value, parts, share, filter, isPart, isMain }.
// parts: из каких кусков состоит полоска, [{ value, tone }].
export function bars(rows, formatValue) {
  const max = Math.max(...rows.map((row) => Math.abs(row.value))) || 1
  return `
    <div class="bars">
      ${rows.map(({ name, note, value, parts, share, filter, isPart, isMain }, index) => `
        <button type="button" class="${isPart ? 'is-part' : ''} ${isMain ? 'is-main' : ''}" data-action="details" ${dataAttributes(filter)}>
          <span class="bars-name">${name}${note ? ` <small>${note}</small>` : ''}</span>
          <span class="bars-track" style="view-transition-name:bar-${index}">${parts.map((part) => `<span class="tone-${part.tone}" style="width:${(Math.abs(part.value) / max) * 100}%"></span>`).join('')}</span>
          <span class="bars-value">${formatValue(value)}</span>
          <small>${share}</small>
        </button>`).join('')}
    </div>`
}

// Полоска в строке таблицы. Шкала общая на всю таблицу: { min, max }, убыток растёт влево от нуля.
export function inlineBar(value, { min, max }) {
  const size = max - min || 1
  const left = (Math.min(value, 0) - min) / size
  return `<span class="inline-bar" aria-hidden="true" style="--zero:${(-min / size) * 100}%"><span class="tone-${value < 0 ? 'loss' : 'profit'}" style="left:${left * 100}%;width:${(Math.abs(value) / size) * 100}%"></span></span>`
}

// Столбики от нулевой линии: прибыль вверх, убыток вниз. Точки: { value, label, tip, data, isSelected, isMuted }.
export function columns(points, formatValue, showEach) {
  const max = Math.max(0, ...points.map((point) => point.value))
  const min = Math.min(0, ...points.map((point) => point.value))
  const size = max - min || 1
  const zero = (max / size) * 100
  return `
    <div class="days">
      ${points.map(({ value, tip, data, isSelected, isMuted }, index) => {
        const height = (Math.abs(value) / size) * 100
        const top = value < 0 ? zero : zero - height
        return `
          <button type="button" class="${isMuted ? 'is-muted' : ''} ${index >= points.length / 2 ? 'is-end' : ''}" data-action="pick-days" ${dataAttributes(data)} aria-pressed="${Boolean(isSelected)}" data-tip="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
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
