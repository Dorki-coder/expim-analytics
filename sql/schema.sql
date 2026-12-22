-- Схема прототипа. Деньги хранятся целыми копейками, даты в виде 'YYYY-MM-DD'.

CREATE TABLE products (
  id    INTEGER PRIMARY KEY,
  sku   TEXT NOT NULL UNIQUE,
  name  TEXT NOT NULL
);

CREATE TABLE marketplaces (
  code  TEXT PRIMARY KEY,
  name  TEXT NOT NULL
);

-- Один наш товар, несколько карточек: на Ozon и WB у него разные номера.
CREATE TABLE product_listings (
  id           INTEGER PRIMARY KEY,
  product_id   INTEGER NOT NULL REFERENCES products(id),
  marketplace  TEXT NOT NULL REFERENCES marketplaces(code),
  external_id  TEXT NOT NULL,
  UNIQUE (marketplace, external_id)
);

-- Каждое поступление это отдельная партия со своей ценой.
CREATE TABLE receipts (
  id           INTEGER PRIMARY KEY,
  source       TEXT NOT NULL,
  external_id  TEXT NOT NULL,
  product_id   INTEGER NOT NULL REFERENCES products(id),
  received_on  TEXT NOT NULL,
  qty          INTEGER NOT NULL CHECK (qty > 0),
  unit_cost    INTEGER NOT NULL CHECK (unit_cost >= 0),
  UNIQUE (source, external_id)
);

CREATE TABLE sales (
  id           INTEGER PRIMARY KEY,
  source       TEXT NOT NULL,
  external_id  TEXT NOT NULL,
  listing_id   INTEGER NOT NULL REFERENCES product_listings(id),
  sold_on      TEXT NOT NULL,
  qty          INTEGER NOT NULL CHECK (qty > 0),
  unit_price   INTEGER NOT NULL CHECK (unit_price >= 0),
  UNIQUE (source, external_id)
);

CREATE TABLE sale_expenses (
  sale_id  INTEGER NOT NULL REFERENCES sales(id),
  kind     TEXT NOT NULL CHECK (kind IN ('commission', 'logistics', 'ads')),
  amount   INTEGER NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (sale_id, kind)
);

-- Результат FIFO: сколько штук какой партии ушло в какую продажу.
-- Таблица вычисляемая, её можно целиком пересобрать из receipts и sales.
CREATE TABLE sale_lots (
  sale_id     INTEGER NOT NULL REFERENCES sales(id),
  receipt_id  INTEGER NOT NULL REFERENCES receipts(id),
  qty         INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (sale_id, receipt_id)
);

CREATE INDEX receipts_by_product ON receipts (product_id, received_on);
CREATE INDEX sales_by_date ON sales (sold_on);
CREATE INDEX sales_by_listing ON sales (listing_id, sold_on);
CREATE INDEX sale_lots_by_receipt ON sale_lots (receipt_id);

-- Экономика одной продажи. Расходы и партии сворачиваются отдельно:
-- если соединить их напрямую, строки перемножатся и суммы завысятся.
CREATE VIEW sale_economics AS
SELECT
  s.id           AS sale_id,
  s.sold_on,
  s.external_id,
  l.product_id,
  p.name         AS product_name,
  l.marketplace,
  m.name         AS marketplace_name,
  s.qty,
  s.unit_price,
  s.qty * s.unit_price AS revenue,
  (SELECT COALESCE(SUM(sl.qty * r.unit_cost), 0)
     FROM sale_lots sl JOIN receipts r ON r.id = sl.receipt_id
    WHERE sl.sale_id = s.id) AS cogs,
  COALESCE(e.commission, 0) AS commission,
  COALESCE(e.logistics, 0)  AS logistics,
  COALESCE(e.ads, 0)        AS ads
FROM sales s
JOIN product_listings l ON l.id = s.listing_id
JOIN products p         ON p.id = l.product_id
JOIN marketplaces m     ON m.code = l.marketplace
LEFT JOIN (
  SELECT sale_id,
         SUM(CASE kind WHEN 'commission' THEN amount END) AS commission,
         SUM(CASE kind WHEN 'logistics'  THEN amount END) AS logistics,
         SUM(CASE kind WHEN 'ads'        THEN amount END) AS ads
  FROM sale_expenses
  GROUP BY sale_id
) e ON e.sale_id = s.id;
