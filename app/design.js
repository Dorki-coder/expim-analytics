// Страница с образцами. Берёт те же токены и компоненты, что и экран, поэтому не устаревает.
import { bars, choice, closeButton, columns, dateInput, dateRange, field, figure, icon, inlineBar, message, moneyInput, selectBox, stepper, toggle } from './components.js'
import { isoDate, money, plainMoney } from './format.js'
import './widgets.js'

const COLORS = {
  'money-revenue': 'Выручка', 'money-cogs': 'Себестоимость и остатки', 'money-expenses': 'Расходы площадок', 'money-profit': 'Прибыль', 'money-loss': 'Убыток',
  ink: 'Текст, главная кнопка', 'ink-muted': 'Пояснения', page: 'Фон', surface: 'Панель', 'surface-sunken': 'Дорожка переключателя', 'line-control': 'Граница поля',
  'good-surface': 'Получилось', 'bad-surface': 'Ошибка',
}
const SIZES = { 'text-hero': '1 610 ₽', 'text-xl': '2 800 ₽', 'text-l': 'Заголовок панели', 'text-m': 'Основной текст и числа в таблицах', 'text-s': 'Пояснения и подписи' }

const RULES = [
  ['Выбрать одно из 2–5', 'Переключатель', 'Все варианты на виду, один щелчок'],
  ['Выбрать одно из многих', 'Список', 'Не занимает место, ищет по первым буквам'],
  ['Указать день', 'Поле с календарём', 'Известную дату быстрее напечатать, неизвестную найти в календаре'],
  ['Указать период', 'Готовые кнопки и календарь', 'Частые периоды в один щелчок, остальные вручную'],
  ['Сообщить, что получилось', 'Всплывающее сообщение', 'Не сдвигает страницу и само уходит'],
  ['Предупредить, что цифрам нельзя верить', 'Сообщение в странице', 'Не исчезает, пока причина не устранена'],
  ['Сравнить суммы', 'Полоски от одного края', 'Длину легко сравнить, когда начало общее'],
  ['Сравнить много строк', 'Таблица с сортировкой и полоской', 'Любая колонка отвечает на свой вопрос: кто первый по прибыли, кто по расходам'],
  ['Показать длинный список', 'Первые строки и «Показать ещё»', 'Страница остаётся короткой на любом объёме'],
  ['Показать, из чего сумма', 'Небольшое окно, на телефоне лист снизу', 'Коротко, в центре внимания, отчёт под ним не меняется'],
  ['Ввести операцию', 'Окно, на телефоне лист снизу', 'Короткая задача с понятным концом'],
  ['Опасное действие', 'Сразу выполнить и дать «Отменить»', 'Вопрос «Вы уверены?» нажимают не читая'],
]
const TODAY = isoDate(new Date())
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
const panel = (title, html) => `<section class="panel"><h2>${title}</h2>${html}</section>`

document.querySelector('#main').innerHTML = [
  panel('Цвета', `<div class="swatches">${Object.entries(COLORS).map(([name, use]) => `
    <div><i style="background:var(--${name})"></i>${use}<small>--${name}, ${token(name)}</small></div>`).join('')}</div>`),
  panel('Размеры шрифта', Object.entries(SIZES).map(([name, sample]) => `
    <p style="margin-top:var(--space-3)"><small>--${name}, ${token(name)}</small><br><span style="font-size:var(--${name})">${sample}</span></p>`).join('')),
  panel('Кнопки', `<div class="row">
    <button class="button button-main" type="button">${icon('plus')}Продажа</button>
    <button class="button" type="button">${icon('plus')}Поступление</button>
    <button class="button" type="button" disabled>Недоступна</button>
    <button class="link" type="button">Отменить</button>
    ${closeButton('none')}
    ${toggle('sample', 'a', { a: 'Товары', b: 'Площадки' }, 'Образец')}
    ${figure(money(161000), {})}
  </div>`),
  panel('Поля', `<div class="fields fields-3" style="margin-top:var(--space-4)">
    ${field('sample-list', 'Список: вариантов много', selectBox('sample-list', ['Товар А', 'Товар Б', 'Товар В'].map((text, index) => ({ value: index, text, note: `на складе ${index + 1}` }))))}
    ${choice('sample-choice', 'Выбор: вариантов до пяти', [{ value: 'ozon', text: 'Ozon' }, { value: 'wb', text: 'Wildberries' }])}
    ${field('sample-date', 'Дата', dateInput('sample-date', TODAY, TODAY))}
    ${field('sample-qty', 'Количество', stepper('sample-qty', 1))}
    ${field('sample-money', 'Сумма', moneyInput('sample-money', '1 500'))}
    ${field('sample-bad', 'Ошибка', moneyInput('sample-bad', 'сто')).replace('class="field"', 'class="field is-bad"').replace('></small>', '>Число, как 1500,50</small>')}
  </div>
  <div class="row">${dateRange(TODAY)}<span class="muted">Период: первый щелчок начало, второй конец</span></div>`),
  panel('Что когда использовать', `<table class="table table-lined rules" style="margin-top:var(--space-4)">
    <thead><tr><th scope="col">Задача</th><th scope="col" class="text">Компонент</th><th scope="col" class="text">Почему</th></tr></thead>
    <tbody>${RULES.map(([task, component, reason]) => `<tr><th scope="row">${task}</th><td class="text" data-label="Компонент">${component}</td><td class="text" data-label="Почему">${reason}</td></tr>`).join('')}</tbody>
  </table>`),
  panel('Сообщения', `<div style="margin-top:var(--space-4)">
    ${message('<p><b>Продажа добавлена.</b> Прибыль за всё время: 1 610 ₽ → <b>2 110 ₽</b>.</p>', { action: closeButton('none', 'Скрыть сообщение') })}
    ${message('<p><b>Прибыли пока нельзя верить.</b> Сверка себестоимости не сошлась в 1 продаже.</p>', { isBad: true })}
  </div>`),
  panel('Полоски: пришло, ушло, осталось', `<div style="margin-top:var(--space-4)">${bars([
    { name: 'Пришло', note: 'выручка', value: 300000, parts: [{ value: 300000, tone: 'revenue' }], share: '100 %', filter: {}, isMain: true },
    { name: 'Ушло', value: 330000, parts: [{ value: 240000, tone: 'cogs' }, { value: 90000, tone: 'expenses' }], share: '110 %', filter: {}, isMain: true },
    { name: 'Себестоимость', value: 240000, parts: [{ value: 240000, tone: 'cogs' }], share: '80 %', filter: {}, isPart: true },
    { name: 'Комиссия', value: 90000, parts: [{ value: 90000, tone: 'expenses' }], share: '30 %', filter: {}, isPart: true },
    { name: 'Не хватило', note: 'убыток', value: -30000, parts: [{ value: 30000, tone: 'loss' }], share: '−10 %', filter: {}, isMain: true },
  ], money)}</div>`),
  panel('Полоска в строке таблицы: одна шкала на всю таблицу', `<div style="display:grid;gap:var(--space-3);width:240px;margin-top:var(--space-4)">${[850, 400, -350].map((value) => inlineBar(value, { min: -350, max: 850 })).join('')}</div>`),
  panel('Столбики: прибыль и убыток по дням', columns(
    [65000, 20000, -30000, 0, 76000].map((value, index) => ({ value, label: `${index + 1} дек`, tip: `${index + 1} декабря: ${money(value)}`, data: {} })), plainMoney, true)),
].join('')
