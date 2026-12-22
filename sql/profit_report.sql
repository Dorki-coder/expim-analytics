-- Главный отчёт: выручка, себестоимость, расходы, прибыль и маржа за период.
-- Один запрос отдаёт все разрезы сразу: итог, дни, товары, площадки и товар на площадке.
-- Параметры: :from и :to, даты включительно, NULL означает «без границы».
WITH period_sales AS (
  SELECT *,
         commission + logistics + ads AS expenses
  FROM sale_economics
  WHERE (:from IS NULL OR sold_on >= :from)
    AND (:to   IS NULL OR sold_on <= :to)
),
slices AS (
  SELECT 'total' AS slice, NULL AS day, NULL AS product_id, NULL AS product_name,
         NULL AS marketplace, NULL AS marketplace_name,
         qty, revenue, cogs, commission, logistics, ads, expenses
  FROM period_sales
  UNION ALL
  SELECT 'day', sold_on, NULL, NULL, NULL, NULL,
         qty, revenue, cogs, commission, logistics, ads, expenses
  FROM period_sales
  UNION ALL
  SELECT 'product', NULL, product_id, product_name, NULL, NULL,
         qty, revenue, cogs, commission, logistics, ads, expenses
  FROM period_sales
  UNION ALL
  SELECT 'marketplace', NULL, NULL, NULL, marketplace, marketplace_name,
         qty, revenue, cogs, commission, logistics, ads, expenses
  FROM period_sales
  UNION ALL
  SELECT 'product_marketplace', NULL, product_id, product_name, marketplace, marketplace_name,
         qty, revenue, cogs, commission, logistics, ads, expenses
  FROM period_sales
)
SELECT
  slice, day, product_id, product_name, marketplace, marketplace_name,
  COUNT(*)        AS sales_count,
  SUM(qty)        AS qty,
  SUM(revenue)    AS revenue,
  SUM(cogs)       AS cogs,
  SUM(commission) AS commission,
  SUM(logistics)  AS logistics,
  SUM(ads)        AS ads,
  SUM(expenses)   AS expenses,
  SUM(revenue) - SUM(cogs) - SUM(expenses) AS profit,
  ROUND(100.0 * (SUM(revenue) - SUM(cogs) - SUM(expenses)) / NULLIF(SUM(revenue), 0), 1) AS margin_pct
FROM slices
GROUP BY slice, day, product_id, product_name, marketplace, marketplace_name
ORDER BY slice, profit DESC;
