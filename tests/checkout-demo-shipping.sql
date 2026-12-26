-- DEVELOPMENT ONLY. Illustrative fee, not a real delivery quote or production rate.
-- Optional: run once to exercise the checkout UI for Lagos.
INSERT INTO public.shipping_methods (code,name,description,fee_kobo,destination_state,min_delivery_days,max_delivery_days,is_active)
VALUES ('phase52-test-lagos','Test standard delivery','Development-only delivery option',150000,'Lagos',2,4,true)
ON CONFLICT (code) DO NOTHING;
-- Once testing is complete, deactivate this sample using a separate query:
-- UPDATE public.shipping_methods SET is_active=false WHERE code='phase52-test-lagos';
