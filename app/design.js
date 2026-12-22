// Страница с образцами. Берёт те же токены и компоненты, что и экран, поэтому не устаревает.
import { cascade, closeButton, columns, field, figure, icon, message, toggle } from './components.js'
import { money, plainMoney } from './format.js'

const COLORS = {
  'money-revenue': 'Выручка', 'money-cogs': 'Себестоимость и остатки', 'money-expenses': 'Расходы площадок', 'money-profit': 'Прибыль', 'money-loss': 'Убыток',
  ink: 'Текст, главная кнопка', 'ink-muted': 'Пояснения', page: 'Фон', surface: 'Панель', 'surface-sunken': 'Дорожка переключателя', 'line-control': 'Граница поля',
  'good-surface': 'Получилось', 'bad-surface': 'Ошибка',
}
const SIZES = { 'text-hero': '1 610 ₽', 'text-xl': '2 800 ₽', 'text-l': 'Заголовок панели', 'text-m': 'Основной текст и числа в таблицах', 'text-s': 'Пояснения и подписи' }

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
  panel('Поля', `<div class="fields" style="margin-top:var(--space-4)">
    ${field('Обычное', '<input value="1 500">')}
    ${field('Пустое', '<input placeholder="0">')}
    ${field('С ошибкой', '<input value="-5" aria-invalid="true">')}
    ${field('Список', '<select><option>Товар А</option><option>Товар Б</option></select>')}
  </div>`),
  panel('Сообщения', `<div style="margin-top:var(--space-4)">
    ${message('<p><b>Продажа добавлена.</b> Прибыль за всё время: 1 610 ₽ → <b>2 110 ₽</b>.</p>', { action: closeButton('none', 'Скрыть сообщение') })}
    ${message('<p><b>Прибыли пока нельзя верить.</b> Сверка себестоимости не сошлась в 1 продаже.</p>', { isBad: true })}
  </div>`),
  panel('Каскад: из чего сложилась прибыль', cascade([
    { name: 'Выручка', value: 300000, tone: 'revenue', share: '100 %', filter: {} },
    { name: 'Себестоимость', value: -240000, tone: 'cogs', share: '80 %', filter: {} },
    { name: 'Расходы', value: -90000, tone: 'expenses', share: '30 %', filter: {} },
    { name: 'Убыток', value: -30000, tone: 'loss', share: '−10 %', filter: {}, isTotal: true },
  ], money)),
  panel('Столбики: прибыль и убыток по дням', columns(
    [65000, 20000, -30000, 0, 76000].map((value, index) => ({ value, label: `${index + 1} дек`, tip: `${index + 1} декабря: ${money(value)}`, data: {} })), plainMoney, true)),
].join('')
