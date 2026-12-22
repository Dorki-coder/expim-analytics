-- Целевая схема рабочей системы, PostgreSQL. В прототипе реализована её часть: sql/schema.sql.
-- Это проект: в прототипе эта схема не запускается.
-- Деньги: целые копейки в bigint. Дата операции (когда случилось) и время загрузки (когда узнали) хранятся отдельно.

-- ===== Справочники =====
CREATE TABLE products (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku         text NOT NULL UNIQUE,
  name        text NOT NULL
);

CREATE TABLE marketplaces (
  code        text PRIMARY KEY,
  name        text NOT NULL
);

-- Кабинетов на одной площадке может быть несколько (разные юрлица).
CREATE TABLE marketplace_accounts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  marketplace  text NOT NULL REFERENCES marketplaces(code),
  title        text NOT NULL
);

CREATE TABLE product_listings (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id   bigint NOT NULL REFERENCES marketplace_accounts(id),
  external_id  text NOT NULL,
  product_id   bigint REFERENCES products(id),  -- NULL: карточка пришла из API, но ещё не привязана к товару
  UNIQUE (account_id, external_id)
);

-- ===== Загрузка =====
CREATE TABLE sync_runs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id     bigint NOT NULL REFERENCES marketplace_accounts(id),
  report         text NOT NULL,                 -- продажи, возвраты, финансовый отчёт, остатки
  period_from    date NOT NULL,
  period_to      date NOT NULL,
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz,
  status         text NOT NULL CHECK (status IN ('running', 'done', 'failed')),
  rows_received  integer,
  control_total  bigint,                        -- итог, который назвала сама площадка
  error          text
);

-- Ответ площадки как есть. Из него можно пересобрать операции, если в разборе нашлась ошибка.
CREATE TABLE raw_operations (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES marketplace_accounts(id),
  report        text NOT NULL,
  external_id   text NOT NULL,
  payload       jsonb NOT NULL,
  payload_hash  text NOT NULL,
  sync_run_id   bigint NOT NULL REFERENCES sync_runs(id),
  received_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),       -- последняя версия это строка с самым поздним временем
  UNIQUE (account_id, report, external_id, payload_hash)  -- новая версия операции это новая строка
);

-- ===== Операции =====
-- source это кабинет или способ ввода: 'ozon:12', 'wb:7', 'manual'. Номера разных кабинетов не пересекаются.
-- external_id продажи включает товар: в одном отправлении их бывает несколько.
CREATE TABLE receipts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text NOT NULL,
  external_id  text NOT NULL,                   -- номер строки накладной
  product_id   bigint NOT NULL REFERENCES products(id),
  received_on  date NOT NULL,
  qty          integer NOT NULL CHECK (qty > 0),
  unit_cost    bigint NOT NULL CHECK (unit_cost >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);

CREATE TABLE sales (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text NOT NULL,
  external_id  text NOT NULL,
  listing_id   bigint NOT NULL REFERENCES product_listings(id),
  sold_on      date NOT NULL,
  qty          integer NOT NULL CHECK (qty > 0),
  unit_price   bigint NOT NULL CHECK (unit_price >= 0),
  cost_status  text NOT NULL DEFAULT 'pending' CHECK (cost_status IN ('pending', 'ready', 'no_stock')),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);

CREATE TABLE returns (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source         text NOT NULL,
  external_id    text NOT NULL,
  sale_id        bigint NOT NULL REFERENCES sales(id),
  returned_on    date NOT NULL,
  qty            integer NOT NULL CHECK (qty > 0),
  refund_amount  bigint NOT NULL CHECK (refund_amount >= 0),
  resellable     boolean NOT NULL,              -- брак в остаток не возвращается, его себестоимость уходит в потери
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);

-- Все деньги, кроме выручки. Расход может относиться к продаже, к товару, к кабинету или ко всей компании.
CREATE TABLE finance_operations (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text NOT NULL,
  external_id  text NOT NULL,
  account_id   bigint REFERENCES marketplace_accounts(id),
  sale_id      bigint REFERENCES sales(id),
  product_id   bigint REFERENCES products(id),
  kind         text NOT NULL,                   -- комиссия, логистика, реклама, хранение, штраф, налог
  occurred_on  date NOT NULL,
  amount       bigint NOT NULL,                 -- минус: площадка вернула деньги
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id, kind)            -- у комиссии и логистики одной операции общий номер
);

-- ===== Расчёт =====
-- Плюс: продажа забрала штуки из партии. Минус: возврат положил их обратно в ту же партию.
CREATE TABLE lot_movements (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receipt_id  bigint NOT NULL REFERENCES receipts(id),
  sale_id     bigint NOT NULL REFERENCES sales(id),
  return_id   bigint REFERENCES returns(id),
  moved_on    date NOT NULL,
  qty         integer NOT NULL CHECK ((return_id IS NULL AND qty > 0) OR (return_id IS NOT NULL AND qty < 0))
);

-- Очередь пересчёта: товар и самая ранняя дата, начиная с которой цифры устарели.
CREATE TABLE recalculation_queue (
  product_id  bigint PRIMARY KEY REFERENCES products(id),
  dirty_from  date NOT NULL
);

-- Готовые дневные итоги для быстрых отчётов. Пересобираются вместе с FIFO.
-- Расходы без товара (хранение, реклама на кабинет, налог) сюда не входят, отчёт берёт их из finance_operations.
CREATE TABLE daily_product_totals (
  day          date NOT NULL,
  product_id   bigint NOT NULL REFERENCES products(id),
  marketplace  text NOT NULL REFERENCES marketplaces(code),
  sales_count  integer NOT NULL,
  qty          integer NOT NULL,
  revenue      bigint NOT NULL,
  cogs         bigint NOT NULL,
  expenses     jsonb NOT NULL,                  -- по видам: {"commission": 30000, "logistics": 10000}
  PRIMARY KEY (day, product_id, marketplace)
);

-- ===== Контроль =====
-- Закрытый месяц: зафиксированные итоги. Поздние правки видны как отклонение от них.
CREATE TABLE closed_periods (
  month      date PRIMARY KEY,
  revenue    bigint NOT NULL,
  cogs       bigint NOT NULL,
  expenses   bigint NOT NULL,
  closed_by  text NOT NULL,
  closed_at  timestamptz NOT NULL DEFAULT now()
);

-- Почему изменилась цифра: что было, что стало и какая загрузка или какой человек это сделал.
CREATE TABLE change_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name   text NOT NULL,
  row_id       bigint NOT NULL,
  before       jsonb,
  after        jsonb,
  author       text NOT NULL,
  sync_run_id  bigint REFERENCES sync_runs(id),
  changed_at   timestamptz NOT NULL DEFAULT now()
);

-- Очередь событий для новых модулей: пишется в той же транзакции, что и сами данные.
CREATE TABLE events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type         text NOT NULL,                   -- sale.changed, receipt.added, cost.recalculated
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- До какого события дочитал каждый модуль.
CREATE TABLE event_consumers (
  module         text PRIMARY KEY,
  last_event_id  bigint NOT NULL DEFAULT 0
);

-- Повторный пересчёт не может записать одно списание дважды.
CREATE UNIQUE INDEX lot_movements_sale_once ON lot_movements (sale_id, receipt_id) WHERE return_id IS NULL;
CREATE UNIQUE INDEX lot_movements_return_once ON lot_movements (return_id, receipt_id) WHERE return_id IS NOT NULL;

CREATE INDEX listings_by_product ON product_listings (product_id);
CREATE INDEX receipts_by_product ON receipts (product_id, received_on);
CREATE INDEX sales_by_listing ON sales (listing_id, sold_on);
CREATE INDEX sales_by_date ON sales (sold_on);
CREATE INDEX finance_by_date ON finance_operations (occurred_on, kind);
CREATE INDEX finance_by_sale ON finance_operations (sale_id);
CREATE INDEX returns_by_sale ON returns (sale_id);
CREATE INDEX lot_movements_by_receipt ON lot_movements (receipt_id, moved_on);
