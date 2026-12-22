---
name: Аналитика продаж
description: Экран собственника, который торгует на Ozon и Wildberries
colors:
  page: "#f1f5f3"
  surface: "#ffffff"
  surface-sunken: "#e4ebe7"
  line: "#dbe2de"
  line-control: "#7c8d85"
  ink: "#17211d"
  ink-muted: "#56645e"
  money-revenue: "#7c8d85"
  money-cogs: "#4a7fc1"
  money-expenses: "#d9772b"
  money-profit: "#16875a"
  money-loss: "#b3261e"
  good-ink: "#0f6844"
  good-surface: "#e1f2e9"
  bad-ink: "#8c1d16"
  bad-surface: "#fbe7e5"
typography:
  hero: { fontFamily: "Golos, Segoe UI, sans-serif", fontSize: "3.5rem", fontWeight: 700, lineHeight: 1.15, letterSpacing: "-0.02em" }
  number: { fontFamily: "Golos, Segoe UI, sans-serif", fontSize: "1.75rem", fontWeight: 700, lineHeight: 1.2 }
  title: { fontFamily: "Golos, Segoe UI, sans-serif", fontSize: "1.1875rem", fontWeight: 700, lineHeight: 1.25 }
  body: { fontFamily: "Golos, Segoe UI, sans-serif", fontSize: "0.9375rem", fontWeight: 400, lineHeight: 1.45 }
  label: { fontFamily: "Golos, Segoe UI, sans-serif", fontSize: "0.8125rem", fontWeight: 400, lineHeight: 1.45 }
rounded:
  bar: "4px"
  control: "8px"
  panel: "12px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
components:
  button: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.control}", height: "44px", padding: "0 16px" }
  button-main: { backgroundColor: "{colors.ink}", textColor: "{colors.surface}", rounded: "{rounded.control}", height: "44px", padding: "0 16px" }
  input: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.control}", height: "44px", padding: "0 12px" }
  panel: { backgroundColor: "{colors.surface}", rounded: "{rounded.panel}", padding: "24px" }
---

## Overview

Собственник открывает экран, чтобы за несколько секунд понять, сколько заработал и где теряет. Поэтому первой стоит одна сумма, рядом видно, из чего она сложилась, а ниже подробности. Любую сумму можно нажать и дойти до операций.

Значения лежат в `app/tokens.css`, компоненты в `app/components.js` и `app/app.css`, живые образцы на странице `design.html`.

## Colors

Яркий цвет есть только у денег, и значит он всегда одно и то же: синий это себестоимость и товар на складе, оранжевый расходы площадок, зелёный прибыль, красный убыток, серый выручка. Кнопки чёрные, чтобы не спорить с цифрами.

Цвет никогда не работает один: рядом с полоской стоят название и сумма.

## Typography

Один шрифт Golos, пять размеров. Цифры одинаковой ширины, чтобы суммы в столбце стояли ровно. Самый крупный размер только у прибыли.

## Layout

Отступы кратны 4. На широком экране слева главное (товары, операции), справа узкая колонка (остатки, дни). До 1100 px всё в одну колонку. До 720 px строка таблицы превращается в карточку с четырьмя числами, остальное открывается по нажатию.

## Elevation & Depth

Панели лежат плоско, их отделяет фон. Тень только у окон поверх страницы и у выбранной кнопки переключателя.

## Shapes

Полоски 4 px, кнопки и поля 8 px, панели и окна 12 px. Панель в панель не вкладываем.

## Components

- **Сумма** (`figure`): при наведении появляется пунктир, по нажатию открывается расшифровка.
- **Каскад** (`cascade`): каждая полоса начинается там, где кончилась прошлая. Умеет показать убыток.
- **Столбики** (`columns`): прибыль вверх, убыток вниз. Нажатие оставляет только этот день.
- **Переключатель** (`toggle`): период, группировка, вид операций. Всегда нажата ровно одна кнопка, а если даты введены вручную, то ни одной.
- **Поле** (`field`): подпись сверху, ошибка красной рамкой и текстом, который говорит, что сделать.
- **Сообщение** (`message`): что произошло и как изменилась прибыль. После добавления и сброса рядом есть «Отменить», поэтому лишних вопросов «Вы уверены?» нет.
- **Форма**: расчёт виден до сохранения.

## Do's and Don'ts

- Новый цвет, размер или отступ сначала добавить в токены, потом использовать.
- Высота всего, что нажимают в форме и шапке, не меньше 44 px.
- Анимация до 200 мс и только когда что-то изменилось. С настройкой «меньше движения» её нет.
- Не красить кнопки и заголовки в цвета денег.
- Не прятать пояснение только в подсказку: на телефоне наведения нет.
- Иконки только из набора в `components.js`.
