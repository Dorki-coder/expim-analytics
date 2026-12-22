-- Продажи за период с готовой экономикой по каждой.
SELECT *,
       commission + logistics + ads AS expenses,
       revenue - cogs - commission - logistics - ads AS profit
FROM sale_economics
WHERE (:from IS NULL OR sold_on >= :from)
  AND (:to   IS NULL OR sold_on <= :to)
ORDER BY sold_on DESC, sale_id DESC;
