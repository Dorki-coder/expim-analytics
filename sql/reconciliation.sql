-- Сверка. Себестоимость каждой продажи считается вторым способом, без таблицы sale_lots:
-- все штуки товара выстраиваются в одну очередь, у партий и продаж в ней свои отрезки,
-- пересечение отрезков и есть списание по FIFO. Результат сравнивается с основным расчётом.
-- Отдельно проверяется, что у каждой проданной штуки есть партия того же товара, пришедшая не позже продажи.
WITH lots AS (
  SELECT product_id, unit_cost, SUM(qty) OVER w - qty AS start_at, SUM(qty) OVER w AS end_at
  FROM receipts
  WINDOW w AS (PARTITION BY product_id ORDER BY received_on, id)
),
sold AS (
  SELECT s.id, l.product_id, s.qty, SUM(s.qty) OVER w - s.qty AS start_at, SUM(s.qty) OVER w AS end_at
  FROM sales s
  JOIN product_listings l ON l.id = s.listing_id
  WINDOW w AS (PARTITION BY l.product_id ORDER BY s.sold_on, s.id)
),
second_opinion AS (
  SELECT sold.id, sold.qty,
         SUM(MIN(sold.end_at, lots.end_at) - MAX(sold.start_at, lots.start_at)) AS covered_qty,
         SUM((MIN(sold.end_at, lots.end_at) - MAX(sold.start_at, lots.start_at)) * lots.unit_cost) AS cogs
  FROM sold
  LEFT JOIN lots ON lots.product_id = sold.product_id
                AND lots.start_at < sold.end_at AND lots.end_at > sold.start_at
  GROUP BY sold.id
),
valid_lots AS (
  SELECT sl.sale_id, SUM(sl.qty) AS qty
  FROM sale_lots sl
  JOIN receipts r         ON r.id = sl.receipt_id
  JOIN sales s            ON s.id = sl.sale_id
  JOIN product_listings l ON l.id = s.listing_id
  WHERE r.product_id = l.product_id AND r.received_on <= s.sold_on
  GROUP BY sl.sale_id
)
SELECT
  (SELECT COALESCE(SUM(qty * unit_cost), 0) FROM receipts) AS purchased,
  (SELECT COALESCE(SUM(cogs), 0) FROM sale_economics) AS sold_cost,
  (SELECT COUNT(*)
     FROM sale_economics e
     LEFT JOIN second_opinion o ON o.id = e.sale_id
     LEFT JOIN valid_lots v ON v.sale_id = e.sale_id
    WHERE o.covered_qty IS NOT e.qty OR o.cogs IS NOT e.cogs OR v.qty IS NOT e.qty) AS mismatched_sales;
