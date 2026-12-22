-- Сверка: всё закупленное либо продано, либо лежит на складе.
-- И у каждой проданной штуки есть партия. Оба расхождения должны быть равны нулю.
-- «Закуплено» и «осталось» считаются независимо: остаток берётся из штук, а не вычитанием сумм.
SELECT
  (SELECT COALESCE(SUM(qty * unit_cost), 0) FROM receipts) AS purchased,
  (SELECT COALESCE(SUM(cogs), 0) FROM sale_economics) AS sold_cost,
  (SELECT COALESCE(SUM((r.qty - COALESCE((SELECT SUM(sl.qty) FROM sale_lots sl WHERE sl.receipt_id = r.id), 0)) * r.unit_cost), 0)
     FROM receipts r) AS stock_value,
  (SELECT COALESCE(SUM(qty), 0) FROM sales) - (SELECT COALESCE(SUM(qty), 0) FROM sale_lots) AS units_without_cost;
