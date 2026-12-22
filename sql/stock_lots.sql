-- Партии и их остаток на конец дня :as_of (NULL: по всем операциям).
SELECT
  r.id AS receipt_id, r.received_on, r.product_id, p.name AS product_name,
  r.qty, r.unit_cost, r.qty * r.unit_cost AS cost,
  r.qty - COALESCE(SUM(used.qty), 0) AS qty_left,
  (r.qty - COALESCE(SUM(used.qty), 0)) * r.unit_cost AS value_left
FROM receipts r
JOIN products p ON p.id = r.product_id
LEFT JOIN (
  SELECT sl.receipt_id, sl.qty
  FROM sale_lots sl
  JOIN sales s ON s.id = sl.sale_id
  WHERE :as_of IS NULL OR s.sold_on <= :as_of
) used ON used.receipt_id = r.id
WHERE :as_of IS NULL OR r.received_on <= :as_of
GROUP BY r.id
ORDER BY p.name, r.received_on, r.id;
