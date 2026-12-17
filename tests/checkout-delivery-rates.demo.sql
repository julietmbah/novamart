-- DEVELOPMENT/STAGING ONLY. These are made-up test fees, not actual commercial prices.
-- Keeps existing Lagos test rate and other rows intact. Run only if you need test options.
BEGIN;
INSERT INTO public.shipping_methods(code,name,description,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
VALUES
 ('phase52-test-lagos','Test standard delivery','Development-only delivery option',150000,'Lagos',2,4,true),
 ('phase54-test-lagos-express','Test express delivery','Development-only delivery option',250000,'Lagos',1,1,true),
 ('phase54-test-oyo','Test standard delivery','Development-only delivery option',200000,'Oyo',3,5,true)
ON CONFLICT(code) DO NOTHING;
COMMIT;
SELECT code,name,destination_state,fee_kobo/100.0 AS fee_naira,min_delivery_days,max_delivery_days,is_active
FROM public.shipping_methods ORDER BY destination_state NULLS LAST,fee_kobo,code;
-- Before deploying commercially, run separately:
-- UPDATE public.shipping_methods SET is_active=false WHERE code IN ('phase52-test-lagos','phase54-test-lagos-express','phase54-test-oyo');
