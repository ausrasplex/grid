-- This week's earnings moved from Quotes (accepted quotes) to Invoices (paid
-- invoices): new widget id and permission. Keep everyone's placed widgets,
-- the Owner's switch and weekly goal, and roles that were given the old
-- permission.
UPDATE "HomeWidgetPlacement" SET "widgetKey" = 'invoices.earnings' WHERE "widgetKey" = 'quotes.earnings';
UPDATE "CompanyHomeDefaultPlacement" SET "widgetKey" = 'invoices.earnings' WHERE "widgetKey" = 'quotes.earnings';
DELETE FROM "CompanyHomeWidgetSetting" WHERE "widgetKey" = 'invoices.earnings'
  AND "companyId" IN (SELECT "companyId" FROM "CompanyHomeWidgetSetting" WHERE "widgetKey" = 'quotes.earnings');
UPDATE "CompanyHomeWidgetSetting" SET "widgetKey" = 'invoices.earnings' WHERE "widgetKey" = 'quotes.earnings';
UPDATE "Role" SET "permissions" = array_replace("permissions", 'quotes.earnings.view', 'invoices.earnings.view')
  WHERE 'quotes.earnings.view' = ANY("permissions");
