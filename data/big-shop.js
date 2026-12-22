// Большой магазин для проверки экрана: 48 товаров, год продаж. Данные выдуманные, но при одной и той же дате всегда одинаковые.
// Формат тот же, что у data/*.json, поэтому они проходят обычную загрузку, FIFO и сверку.
import { addDays } from '../app/format.js'

const DAYS = 365
const RESTOCK_DAYS = 45 // на сколько дней закупаем

// Название, закупка и цена в рублях, продаж в день, доля комиссии, логистика за штуку, доля рекламы.
const PRODUCTS = [
  ['Термокружка 450 мл', 420, 1190, .9, .17, 75, .06], ['Бутылка для воды 750 мл', 260, 790, .8, .17, 70, .07],
  ['Ланчбокс с приборами', 310, 890, .6, .17, 85, .08], ['Набор контейнеров, 5 шт', 540, 1390, .5, .16, 140, .07],
  ['Сковорода 26 см', 980, 2290, .4, .15, 190, .06], ['Кастрюля 3 л', 1250, 2690, .3, .15, 230, .05],
  ['Нож поварской', 390, 1290, .5, .16, 65, .08], ['Доска разделочная, бамбук', 280, 740, .5, .17, 110, .07],
  ['Весы кухонные', 450, 1090, .6, .15, 80, .09], ['Кофемолка ручная', 890, 2190, .3, .15, 110, .08],
  ['Френч-пресс 600 мл', 480, 1150, .4, .16, 120, .06], ['Чайник заварочный', 620, 1240, .3, .16, 150, .1],
  ['Коврик для йоги', 560, 1490, .5, .16, 210, .09], ['Эспандер, набор 5 шт', 210, 690, .7, .18, 60, .08],
  ['Гантели 2 × 2 кг', 780, 1390, .3, .16, 340, .08], ['Скакалка скоростная', 120, 490, .6, .19, 55, .09],
  ['Ролик массажный', 390, 990, .4, .17, 160, .08], ['Рюкзак городской 20 л', 1190, 2890, .4, .18, 170, .09],
  ['Сумка для ноутбука 15"', 720, 1790, .4, .18, 130, .08], ['Органайзер для кабелей', 140, 520, .6, .18, 50, .07],
  ['Зонт автоматический', 430, 1090, .4, .19, 90, .07], ['Дождевик взрослый', 170, 490, .3, .19, 60, .1],
  ['Плед 150 × 200 см', 690, 1590, .5, .17, 210, .06], ['Подушка с эффектом памяти', 890, 1990, .4, .17, 240, .08],
  ['Комплект полотенец, 3 шт', 640, 1490, .4, .17, 150, .06], ['Наволочка, 2 шт', 260, 690, .4, .18, 70, .06],
  ['Шторка для ванной', 330, 840, .3, .18, 100, .07], ['Коврик для ванной', 290, 760, .4, .18, 120, .07],
  ['Дозатор для мыла', 180, 590, .4, .18, 70, .08], ['Корзина для белья', 520, 1190, .3, .16, 320, .07],
  ['Вешалки, 10 шт', 240, 640, .4, .17, 130, .06], ['Вакуумные пакеты, 6 шт', 190, 590, .6, .18, 70, .1],
  ['Лампа настольная LED', 740, 1690, .4, .14, 140, .1], ['Ночник с датчиком', 220, 690, .6, .16, 55, .09],
  ['Гирлянда 10 м', 190, 590, .5, .17, 60, .11], ['Удлинитель 3 м', 340, 790, .4, .14, 110, .05],
  ['Увлажнитель воздуха', 990, 2290, .3, .14, 190, .12], ['Подставка для телефона', 110, 450, .7, .18, 50, .09],
  ['Держатель в машину', 230, 790, .6, .17, 60, .1], ['Щётка для одежды', 90, 390, .4, .19, 50, .08],
  ['Миска для кошки', 160, 520, .4, .17, 80, .07], ['Лежанка для питомца', 690, 1590, .3, .17, 260, .08],
  ['Поводок 5 м', 380, 990, .4, .17, 75, .07], ['Игрушка-дразнилка', 70, 320, .5, .19, 50, .09],
  // Заведомо слабые: логистика, реклама или закупка съедают всю прибыль.
  ['Кресло-мешок', 1890, 2990, .2, .17, 690, .12], ['Сушилка для белья', 1090, 1690, .3, .16, 480, .09],
  ['Чехол для телефона', 90, 290, .7, .21, 60, .3], ['Зеркало напольное', 2190, 3290, .2, .16, 590, .13],
]

export function createBigShop(today) {
  const random = createRandom(20261222)
  const between = (min, max) => min + random() * (max - min)
  const firstDay = addDays(today, -DAYS)
  const catalog = { products: [], marketplaces: [{ code: 'ozon', name: 'Ozon' }, { code: 'wb', name: 'Wildberries' }], listings: [], receipts: [] }
  const operations = { ozon: [], wb: [] }

  PRODUCTS.forEach(([name, cost, price, perDay, commission, logistics, ads], index) => {
    const sku = `BIG-${index + 1}`
    catalog.products.push({ sku, name })
    const listingIds = { ozon: String(1750000000 + index), wb: String(230000000 + index) }
    for (const [marketplace, externalId] of Object.entries(listingIds)) catalog.listings.push({ sku, marketplace, externalId })

    let stock = 0
    for (let offset = 0; offset < DAYS; offset++) {
      const date = addDays(firstDay, offset + 1)
      if (stock < perDay * 7 + 6) {
        const qty = Math.ceil(perDay * RESTOCK_DAYS * between(.8, 1.2)) + 6
        const growth = 1 + (offset / DAYS) * .12 // закупка за год дорожает
        catalog.receipts.push({ externalId: `П-${catalog.receipts.length + 1}`, sku, date, qty, unitCost: rubles(cost * growth * between(.95, 1.05)) })
        stock += qty
      }
      const season = date.slice(5, 7) >= '11' ? 1.7 : 1
      if (random() > perDay * season * .8) continue

      const marketplace = random() < .58 ? 'ozon' : 'wb'
      const isWb = marketplace === 'wb'
      const qty = random() < .8 ? 1 : 2
      const unitPrice = rubles(price * between(.92, 1.05) * (isWb ? .95 : 1))
      stock -= qty
      operations[marketplace].push({
        operationId: `${isWb ? 'WB' : 'OZ'}-${10001 + operations[marketplace].length}`, productId: listingIds[marketplace], date, qty, unitPrice,
        expenses: {
          commission: rubles((unitPrice / 100) * qty * (commission + (isWb ? .03 : 0))),
          logistics: rubles(logistics * qty * between(.9, 1.2) * (isWb ? 1.15 : 1)),
          ads: rubles((unitPrice / 100) * qty * ads * between(.5, 1.6)),
        },
      })
    }
  })
  return { catalog, feeds: Object.entries(operations).map(([marketplace, list]) => ({ marketplace, operations: list })) }
}

function rubles(value) {
  return Math.round(value) * 100
}

// Простой генератор с заданным началом (mulberry32): Math.random дал бы каждый раз новый магазин.
function createRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
