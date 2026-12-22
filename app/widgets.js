// Поведение своих элементов ввода: список и выбор даты. Разметку для них делает components.js.
// Клавиатура и роли взяты из WAI-ARIA APG: Select-Only Combobox и Date Picker Dialog.
import { addDays, addMonths, dateText, fullDay, monthTitle, parseDate, parseRubles, plainMoney, rangeText } from './format.js'
import { icon } from './components.js'

const WEEKDAYS = { пн: 'понедельник', вт: 'вторник', ср: 'среда', чт: 'четверг', пт: 'пятница', сб: 'суббота', вс: 'воскресенье' }
const CELLS = 42 // всегда шесть недель, чтобы окно не меняло высоту от месяца к месяцу
const GAP = 6

// Окошко у кнопки. Щелчок мимо и Esc закрывают его силами браузера (popover="auto").
class PopoverHost extends HTMLElement {
  connect(trigger, popover) {
    this.trigger = trigger
    this.popup = popover
    let wasOpen = false // щелчок по кнопке открытого окошка сначала закрывает его, и click не должен открыть снова
    trigger.addEventListener('pointerdown', () => { wasOpen = this.isOpen })
    trigger.addEventListener('click', () => {
      if (!wasOpen) this.open()
      wasOpen = false
    })
    const place = () => this.place()
    popover.addEventListener('toggle', ({ newState }) => {
      const isOpen = newState === 'open'
      trigger.setAttribute('aria-expanded', isOpen)
      const method = isOpen ? 'addEventListener' : 'removeEventListener'
      window[method]('scroll', place, true)
      window[method]('resize', place)
    })
  }

  get isOpen() {
    return this.popup.matches(':popover-open')
  }

  open() {
    this.popup.showPopover()
    this.place()
  }

  close() {
    this.popup.hidePopover()
    this.trigger.focus()
  }

  // Под кнопкой, если помещается, иначе над ней. За край экрана не выходит.
  place() {
    const anchor = (this.querySelector('.control') ?? this.trigger).getBoundingClientRect()
    if (this.popup.classList.contains('listbox')) this.popup.style.minWidth = `${anchor.width}px`
    const { offsetWidth: width, offsetHeight: height } = this.popup
    const below = anchor.bottom + GAP
    const top = below + height <= innerHeight ? below : anchor.top - GAP - height
    this.popup.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`
    this.popup.style.left = `${Math.max(GAP, Math.min(anchor.left, document.documentElement.clientWidth - width - GAP))}px`
  }
}

class SelectBox extends PopoverHost {
  connectedCallback() {
    if (this.popup) return
    this.input = this.querySelector('input')
    this.options = [...this.querySelectorAll('[role=option]')]
    this.connect(this.querySelector('button'), this.querySelector('[popover]'))
    this.trigger.addEventListener('keydown', (event) => this.onKey(event))
    this.popup.addEventListener('click', (event) => {
      const option = event.target.closest('[role=option]')
      if (option) this.choose(option)
    })
    this.popup.addEventListener('pointermove', (event) => {
      const option = event.target.closest('[role=option]')
      if (option) this.activate(option)
    })
  }

  open() {
    super.open()
    this.trigger.focus() // Safari не ставит фокус на кнопку от щелчка, а стрелки слушает она
    this.activate(this.options.find((option) => option.dataset.value === this.input.value))
  }

  activate(option) {
    if (this.active === option) return
    this.active?.classList.remove('is-active')
    this.active = option
    option.classList.add('is-active')
    option.scrollIntoView({ block: 'nearest' })
    this.trigger.setAttribute('aria-activedescendant', option.id)
  }

  choose(option) {
    for (const item of this.options) item.setAttribute('aria-selected', item === option)
    this.input.value = option.dataset.value
    this.trigger.querySelector('.select-value').innerHTML = option.querySelector('.select-value').innerHTML
    this.close()
    this.input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  onKey(event) {
    const { key } = event
    const isLetter = key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
    if (!this.isOpen) {
      if (!['ArrowDown', 'ArrowUp'].includes(key) && !isLetter) return // Enter и пробел сами нажмут кнопку
      event.preventDefault()
      this.open()
      if (!isLetter) return
    }
    const index = this.options.indexOf(this.active)
    const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: this.options.length - 1 }
    if (key in moves) {
      event.preventDefault()
      this.activate(this.options[Math.max(0, Math.min(moves[key], this.options.length - 1))])
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      this.choose(this.active)
    } else if (key === 'Tab') {
      this.choose(this.active)
    } else if (isLetter) {
      this.search(key)
    }
  }

  // Набор первых букв, как в обычном списке.
  search(letter) {
    clearTimeout(this.searchTimer)
    this.searchTimer = setTimeout(() => { this.searchText = '' }, 700)
    this.searchText = (this.searchText ?? '') + letter.toLowerCase()
    const found = this.options.find((option) => option.dataset.text.toLowerCase().startsWith(this.searchText))
    if (found) this.activate(found)
  }
}

// Один день: поле, куда можно печатать, плюс календарь. Период (атрибут range): кнопка с календарём.
class DatePicker extends PopoverHost {
  connectedCallback() {
    if (this.popup) return
    this.isRange = this.hasAttribute('range')
    this.max = this.getAttribute('max')
    this.marks = new Set() // дни с продажами
    this.from = this.to = this.getAttribute('value')
    this.connect(this.querySelector('[aria-haspopup]'), this.querySelector('[popover]'))
    this.popup.addEventListener('click', (event) => this.onClick(event))
    this.popup.addEventListener('keydown', (event) => this.onKey(event))
    this.popup.addEventListener('pointerover', (event) => {
      const { date } = event.target.dataset
      if (this.first && date) this.paint(date)
    })

    this.text = this.querySelector('input[type=text]')
    this.text?.addEventListener('input', () => {
      this.from = this.to = parseDate(this.text.value, this.max)
      this.querySelector('input[type=hidden]').value = this.from
    })
    this.text?.addEventListener('blur', () => { if (this.from) this.text.value = dateText(this.from) })
  }

  setRange(from, to) {
    this.from = from
    this.to = to
    this.trigger.querySelector('span').textContent = from ? rangeText(from, to) : 'Выбрать даты'
  }

  open() {
    this.first = null
    this.show(this.to || this.max)
    super.open()
    this.focusDay()
  }

  // Рисует месяц, в котором лежит date, и делает этот день текущим для клавиатуры.
  show(date) {
    this.current = date > this.max ? this.max : date
    const month = this.current.slice(0, 7)
    const firstDay = `${month}-01`
    const offset = (new Date(firstDay).getUTCDay() + 6) % 7
    const cells = Array.from({ length: CELLS }, (_, index) => addDays(firstDay, index - offset))
    const cell = (day) => `
      <button type="button" role="gridcell" class="day ${day.startsWith(month) ? '' : 'is-outside'} ${this.marks.has(day) ? 'is-marked' : ''}"
        data-date="${day}" tabindex="${day === this.current ? 0 : -1}" ${day > this.max ? 'disabled' : ''} ${day === this.max ? 'aria-current="date"' : ''}
        aria-label="${fullDay(day)}${this.marks.has(day) ? ', были продажи' : ''}">${Number(day.slice(8))}</button>`

    this.popup.innerHTML = `
      <div class="calendar-head">
        <button class="icon-button" type="button" data-month="-1" aria-label="Предыдущий месяц">${icon('left')}</button>
        <b aria-live="polite">${monthTitle(month)}</b>
        <button class="icon-button" type="button" data-month="1" aria-label="Следующий месяц" ${month === this.max.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <div role="grid" aria-label="${monthTitle(month)}">
        <div role="row" class="week">${Object.entries(WEEKDAYS).map(([short, full]) => `<small role="columnheader" aria-label="${full}">${short}</small>`).join('')}</div>
        ${[0, 1, 2, 3, 4, 5].map((week) => `<div role="row" class="week">${cells.slice(week * 7, week * 7 + 7).map(cell).join('')}</div>`).join('')}
      </div>
      <div class="calendar-foot">${this.isRange ? '<p class="muted" role="status"></p>' : `
        <button class="button" type="button" data-date="${addDays(this.max, -1)}">Вчера</button>
        <button class="button" type="button" data-date="${this.max}">Сегодня</button>`}
      </div>`
    this.paint(this.first)
  }

  // Подсвечивает выбранное. Пока выбран только первый день, тянет период до дня под курсором.
  paint(hovered) {
    const [from, to] = this.first ? [this.first, hovered ?? this.first].sort() : [this.from, this.to]
    for (const button of this.popup.querySelectorAll('.day')) {
      const { date } = button.dataset
      const isEdge = date === from || date === to
      button.classList.toggle('is-edge', isEdge)
      button.classList.toggle('is-between', Boolean(from) && date > from && date < to)
      button.setAttribute('aria-selected', isEdge || button.classList.contains('is-between'))
    }
    const hint = this.popup.querySelector('[role=status]')
    const text = this.first ? 'Теперь последний день' : 'Выберите первый день'
    if (hint && hint.textContent !== text) hint.textContent = text
  }

  focusDay() {
    this.popup.querySelector(`.day[data-date="${this.current}"]`).focus()
  }

  onClick(event) {
    const button = event.target.closest('button')
    if (!button) return
    if (button.dataset.month) {
      const { month } = button.dataset
      this.show(addMonths(this.current, Number(month)))
      const again = this.popup.querySelector(`[data-month="${month}"]`)
      return again.disabled ? this.focusDay() : again.focus()
    }
    this.pick(button.dataset.date)
  }

  pick(date) {
    if (this.isRange && !this.first) {
      this.first = date
      this.show(date)
      return this.focusDay()
    }
    if (this.isRange) {
      const [from, to] = [this.first, date].sort()
      this.close()
      return this.dispatchEvent(new CustomEvent('pick', { bubbles: true, detail: { from, to } }))
    }
    this.text.value = dateText(date)
    this.close()
    this.text.dispatchEvent(new Event('input', { bubbles: true }))
  }

  onKey(event) {
    if (!event.target.matches('.day')) return
    const { date } = event.target.dataset
    const weekday = (new Date(date).getUTCDay() + 6) % 7
    const next = {
      ArrowLeft: () => addDays(date, -1), ArrowRight: () => addDays(date, 1), ArrowUp: () => addDays(date, -7), ArrowDown: () => addDays(date, 7),
      Home: () => addDays(date, -weekday), End: () => addDays(date, 6 - weekday),
      PageUp: () => addMonths(date, event.shiftKey ? -12 : -1), PageDown: () => addMonths(date, event.shiftKey ? 12 : 1),
    }[event.key]
    if (!next) return
    event.preventDefault()
    this.show(next())
    if (this.first) this.paint(this.current)
    this.focusDay()
  }
}

customElements.define('select-box', SelectBox)
customElements.define('date-picker', DatePicker)

// Кнопки «минус» и «плюс» и стрелки у количества.
function step(input, change) {
  const value = Number(input.value.replace(/\s/g, '')) || 0
  input.value = Math.max(1, value + change)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-step]')
  if (button) step(button.parentElement.querySelector('input'), Number(button.dataset.step))
})
document.addEventListener('keydown', (event) => {
  const change = { ArrowUp: 1, ArrowDown: -1 }[event.key]
  if (!change || !event.target.matches('[data-stepper]')) return
  event.preventDefault()
  step(event.target, change)
})

// «1500» после ввода становится «1 500».
document.addEventListener('focusout', (event) => {
  if (!event.target.matches('[data-money]')) return
  const kopecks = parseRubles(event.target.value)
  if (!Number.isNaN(kopecks)) event.target.value = plainMoney(kopecks)
})
