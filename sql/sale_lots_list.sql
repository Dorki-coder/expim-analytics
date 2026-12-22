-- Расшифровка FIFO: какие партии закрыли каждую продажу периода.
SELECT sl.sale_id, sl.receipt_id, r.received_on, sl.qty, r.unit_cost, sl.qty * r.unit_cost AS cost
FROM sale_lots sl
JOIN receipts r ON r.id = sl.receipt_id
JOIN sales s    ON s.id = sl.sale_id
WHERE (:from IS NULL OR s.sold_on >= :from)
  AND (:to   IS NULL OR s.sold_on <= :to)
ORDER BY sl.sale_id, r.received_on, r.id;
