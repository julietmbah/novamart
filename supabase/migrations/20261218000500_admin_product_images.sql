-- Phase 7.4.4: private Storage-backed product photos. Store immutable relative
-- delivery URLs in the existing product_images table. No storefront RLS changes.
BEGIN;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('novamart-product-images','novamart-product-images',false,3145728,
  ARRAY['image/jpeg','image/png','image/webp']::text[])
ON CONFLICT (id) DO NOTHING;
-- Fail closed if a similarly named bucket was previously configured differently.
DO $bucket$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='novamart-product-images'
    AND public=false AND file_size_limit=3145728
    AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]
    AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp']::text[]) THEN
    RAISE EXCEPTION 'NovaMart image bucket must be private, with a 3145728 byte limit and JPEG/PNG/WebP only.';
  END IF;
END;
$bucket$;

-- Reservations make each generated object name one-use. Retired objects can
-- never be reattached; a failed cleanup is safe to retry through Storage API.
CREATE TABLE novamart_admin.product_image_objects (
  path text PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('pending','attached','retired')),
  expected_version text NOT NULL,
  replace_id uuid,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE novamart_admin.product_image_objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE novamart_admin.product_image_objects FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX product_image_objects_product_idx ON novamart_admin.product_image_objects(product_id,state);

-- This helper is required by Storage policies, not by the browser. It limits
-- writes to reserved unique paths and deletes to unreferenced retired paths.
CREATE OR REPLACE FUNCTION public.admin_image_object_allowed(p_path text,p_operation text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT public.admin_has_permission('dashboard.read') AND public.admin_has_permission('products.manage')
    AND EXISTS (SELECT 1 FROM novamart_admin.product_image_objects o WHERE o.path=p_path AND
      CASE p_operation
        WHEN 'read' THEN true
        WHEN 'insert' THEN o.state='pending' AND o.actor_id=auth.uid() AND o.expires_at>statement_timestamp()
        WHEN 'delete' THEN o.state='retired' AND NOT EXISTS (
          SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||o.path)
        ELSE false
      END);
$fn$;
REVOKE ALL ON FUNCTION public.admin_image_object_allowed(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_image_object_allowed(text,text) TO authenticated;

-- Restrictive policies also prevent an unrelated permissive Storage policy
-- from granting wider access to this bucket. Existing other buckets are unchanged.
CREATE POLICY novamart_images_admin_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='novamart-product-images' AND public.admin_image_object_allowed(name,'insert'));
CREATE POLICY novamart_images_admin_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='novamart-product-images' AND public.admin_image_object_allowed(name,'read'));
CREATE POLICY novamart_images_admin_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='novamart-product-images' AND public.admin_image_object_allowed(name,'delete'));
CREATE POLICY novamart_images_published_read ON storage.objects FOR SELECT TO anon,authenticated
  USING (bucket_id='novamart-product-images' AND EXISTS (
    SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||storage.objects.name));

-- The published predicate uses the existing public.product_images and products
-- RLS: status=active and active category/subcategory. Private images are not exposed.
CREATE POLICY novamart_images_anon_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon
  USING (bucket_id<>'novamart-product-images' OR EXISTS (
    SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||storage.objects.name));
CREATE POLICY novamart_images_auth_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id<>'novamart-product-images' OR public.admin_image_object_allowed(name,'read') OR EXISTS (
    SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||storage.objects.name));
CREATE POLICY novamart_images_auth_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (bucket_id<>'novamart-product-images' OR public.admin_image_object_allowed(name,'insert'));
CREATE POLICY novamart_images_auth_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (bucket_id<>'novamart-product-images' OR public.admin_image_object_allowed(name,'delete'));
CREATE POLICY novamart_images_anon_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO anon
  WITH CHECK (bucket_id<>'novamart-product-images');
CREATE POLICY novamart_images_anon_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO anon
  USING (bucket_id<>'novamart-product-images');
CREATE POLICY novamart_images_immutable_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
  USING (bucket_id<>'novamart-product-images') WITH CHECK (bucket_id<>'novamart-product-images');

CREATE OR REPLACE FUNCTION novamart_admin.product_image_rows(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = ''
AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'url',i.image_url,'alt',i.alt_text,
    'primary',i.is_primary,'sortOrder',i.sort_order) ORDER BY i.is_primary DESC,i.sort_order,i.id),'[]'::jsonb)
  FROM public.product_images i WHERE i.product_id=p_id;
$fn$;
REVOKE ALL ON FUNCTION novamart_admin.product_image_rows(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_get_product_images(p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_product public.products%ROWTYPE;
  v_rows jsonb;
  v_cleanup bigint;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT p.* INTO v_product FROM public.products p WHERE p.id=p_product_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_rows:=novamart_admin.product_image_rows(p_product_id);
  SELECT count(*) INTO v_cleanup FROM novamart_admin.product_image_objects o
  WHERE o.product_id=p_product_id AND (o.state='retired' OR (o.state='pending' AND o.expires_at<=statement_timestamp()))
    AND EXISTS(SELECT 1 FROM storage.objects s WHERE s.bucket_id='novamart-product-images' AND s.name=o.path)
    AND NOT EXISTS(SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||o.path);
  RETURN jsonb_build_object('id',v_product.id,'name',v_product.name,'status',v_product.status,
    'version',md5(v_rows::text),'images',v_rows,'cleanupCount',v_cleanup);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_reserve_product_image(
  p_product_id uuid,p_expected_version text,p_extension text,p_replace_id uuid
)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_path text;
  v_rows jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version !~ '^[a-f0-9]{32}$'
     OR p_extension IS NULL OR p_extension NOT IN ('jpg','png','webp') THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.products p WHERE p.id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  v_rows:=novamart_admin.product_image_rows(p_product_id);
  IF md5(v_rows::text) IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_CONFLICT' USING ERRCODE='P0001';
  END IF;
  IF p_replace_id IS NOT NULL THEN
    PERFORM 1 FROM public.product_images i WHERE i.id=p_replace_id AND i.product_id=p_product_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_IMAGE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  ELSIF jsonb_array_length(v_rows)>=8 THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_LIMIT' USING ERRCODE='22023';
  END IF;
  UPDATE novamart_admin.product_image_objects SET state='retired'
    WHERE product_id=p_product_id AND state='pending' AND expires_at<=statement_timestamp();
  IF (SELECT count(*) FROM novamart_admin.product_image_objects WHERE product_id=p_product_id AND state='pending')>=4 THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_UPLOAD_BUSY' USING ERRCODE='P0001';
  END IF;
  v_path:=p_product_id::text||'/'||gen_random_uuid()::text||'.'||p_extension;
  INSERT INTO novamart_admin.product_image_objects(path,product_id,actor_id,state,expected_version,replace_id,expires_at)
    VALUES(v_path,p_product_id,auth.uid(),'pending',p_expected_version,p_replace_id,statement_timestamp()+interval '20 minutes');
  RETURN v_path;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_attach_product_image(p_product_id uuid,p_path text,p_alt text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_upload novamart_admin.product_image_objects%ROWTYPE;
  v_old_url text;
  v_cleanup text;
  v_rows jsonb;
  v_alt text:=btrim(p_alt);
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF v_alt IS NULL OR char_length(v_alt) NOT BETWEEN 1 AND 200 OR v_alt !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.products p WHERE p.id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  SELECT o.* INTO v_upload FROM novamart_admin.product_image_objects o
    WHERE o.path=p_path AND o.product_id=p_product_id AND o.actor_id=auth.uid() FOR UPDATE;
  IF NOT FOUND OR v_upload.state<>'pending' OR v_upload.expires_at<=statement_timestamp() THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_RESERVATION_INVALID' USING ERRCODE='22023';
  END IF;
  v_rows:=novamart_admin.product_image_rows(p_product_id);
  IF md5(v_rows::text) IS DISTINCT FROM v_upload.expected_version THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_CONFLICT' USING ERRCODE='P0001';
  END IF;
  -- Storage metadata is only read; objects are created and removed via Storage API.
  IF NOT EXISTS(SELECT 1 FROM storage.objects s WHERE s.bucket_id='novamart-product-images' AND s.name=p_path) THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_UPLOAD_MISSING' USING ERRCODE='22023';
  END IF;
  IF v_upload.replace_id IS NULL THEN
    IF jsonb_array_length(v_rows)>=8 THEN RAISE EXCEPTION 'ADMIN_IMAGE_LIMIT' USING ERRCODE='22023'; END IF;
    INSERT INTO public.product_images(product_id,image_url,alt_text,is_primary,sort_order)
      SELECT p_product_id,'/api/catalogue/images/'||p_path,v_alt,
        NOT EXISTS(SELECT 1 FROM public.product_images i WHERE i.product_id=p_product_id AND i.is_primary),
        coalesce((SELECT max(i.sort_order) FROM public.product_images i WHERE i.product_id=p_product_id),-1)+1;
  ELSE
    SELECT i.image_url INTO v_old_url FROM public.product_images i WHERE i.id=v_upload.replace_id AND i.product_id=p_product_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_IMAGE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
    UPDATE public.product_images SET image_url='/api/catalogue/images/'||p_path,alt_text=v_alt
      WHERE id=v_upload.replace_id AND product_id=p_product_id;
    UPDATE novamart_admin.product_image_objects o SET state='retired'
      WHERE o.product_id=p_product_id AND '/api/catalogue/images/'||o.path=v_old_url AND o.state='attached'
      RETURNING o.path INTO v_cleanup;
  END IF;
  UPDATE novamart_admin.product_image_objects SET state='attached' WHERE path=p_path;
  UPDATE public.products SET updated_at=now() WHERE id=p_product_id;
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),CASE WHEN v_upload.replace_id IS NULL THEN 'product_image_added:' ELSE 'product_image_replaced:' END||p_product_id::text);
  RETURN v_cleanup;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_cancel_product_image(p_path text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  -- An ambiguous attach response must never cause deletion of an attached photo.
  UPDATE novamart_admin.product_image_objects SET state='retired'
    WHERE path=p_path AND actor_id=auth.uid() AND state='pending';
  RETURN EXISTS(SELECT 1 FROM novamart_admin.product_image_objects o
    WHERE o.path=p_path AND o.actor_id=auth.uid() AND o.state='retired');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_change_product_image(
  p_product_id uuid,p_expected_version text,p_image_id uuid,p_action text,p_alt text
)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_image public.product_images%ROWTYPE;
  v_neighbor public.product_images%ROWTYPE;
  v_rows jsonb;
  v_cleanup text;
  v_temp integer;
  v_alt text:=btrim(p_alt);
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('primary','up','down','remove','alt')
    OR p_expected_version IS NULL OR p_expected_version !~ '^[a-f0-9]{32}$' THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.products p WHERE p.id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  v_rows:=novamart_admin.product_image_rows(p_product_id);
  IF md5(v_rows::text) IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'ADMIN_IMAGE_CONFLICT' USING ERRCODE='P0001';
  END IF;
  SELECT i.* INTO v_image FROM public.product_images i WHERE i.product_id=p_product_id AND i.id=p_image_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_IMAGE_NOT_FOUND' USING ERRCODE='P0002'; END IF;

  IF p_action='primary' THEN
    IF v_image.is_primary THEN RETURN NULL; END IF;
    UPDATE public.product_images SET is_primary=false WHERE product_id=p_product_id AND is_primary;
    UPDATE public.product_images SET is_primary=true WHERE id=p_image_id AND product_id=p_product_id;
  ELSIF p_action='alt' THEN
    IF v_alt IS NULL OR char_length(v_alt) NOT BETWEEN 1 AND 200 OR v_alt !~ '[^[:space:]]' THEN
      RAISE EXCEPTION 'ADMIN_IMAGE_INVALID_INPUT' USING ERRCODE='22023';
    END IF;
    IF v_image.alt_text=v_alt THEN RETURN NULL; END IF;
    UPDATE public.product_images SET alt_text=v_alt WHERE id=p_image_id AND product_id=p_product_id;
  ELSIF p_action='remove' THEN
    DELETE FROM public.product_images WHERE id=p_image_id AND product_id=p_product_id;
    IF NOT EXISTS(SELECT 1 FROM public.product_images WHERE product_id=p_product_id AND is_primary) THEN
      UPDATE public.product_images SET is_primary=true WHERE id=(
        SELECT i.id FROM public.product_images i WHERE i.product_id=p_product_id ORDER BY i.sort_order,i.id LIMIT 1);
    END IF;
    UPDATE novamart_admin.product_image_objects o SET state='retired'
      WHERE o.product_id=p_product_id AND '/api/catalogue/images/'||o.path=v_image.image_url AND o.state='attached'
      RETURNING o.path INTO v_cleanup;
  ELSE
    -- Primary always displays first. Swap the nearest non-primary gallery image
    -- via a temporary unused sort position to respect the immediate UNIQUE key.
    IF v_image.is_primary THEN RETURN NULL; END IF;
    IF p_action='up' THEN
      SELECT i.* INTO v_neighbor FROM public.product_images i WHERE i.product_id=p_product_id AND NOT i.is_primary
        AND i.sort_order<v_image.sort_order ORDER BY i.sort_order DESC LIMIT 1;
    ELSE
      SELECT i.* INTO v_neighbor FROM public.product_images i WHERE i.product_id=p_product_id AND NOT i.is_primary
        AND i.sort_order>v_image.sort_order ORDER BY i.sort_order ASC LIMIT 1;
    END IF;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT max(i.sort_order)+1 INTO v_temp FROM public.product_images i WHERE i.product_id=p_product_id;
    UPDATE public.product_images SET sort_order=v_temp WHERE id=v_image.id;
    UPDATE public.product_images SET sort_order=v_image.sort_order WHERE id=v_neighbor.id;
    UPDATE public.product_images SET sort_order=v_neighbor.sort_order WHERE id=v_image.id;
  END IF;
  UPDATE public.products SET updated_at=now() WHERE id=p_product_id;
  INSERT INTO novamart_admin.audit_log(actor_id,event)
    VALUES(auth.uid(),'product_image_'||p_action||':'||p_product_id::text);
  RETURN v_cleanup;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_retired_product_images(p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE v_paths jsonb;
BEGIN
  IF NOT public.admin_has_permission('dashboard.read') OR NOT public.admin_has_permission('products.manage') THEN
    RAISE EXCEPTION 'ADMIN_PRODUCTS_ACCESS_REQUIRED' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.products p WHERE p.id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN_PRODUCT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  UPDATE novamart_admin.product_image_objects SET state='retired'
    WHERE product_id=p_product_id AND state='pending' AND expires_at<=statement_timestamp();
  SELECT coalesce(jsonb_agg(x.path),'[]'::jsonb) INTO v_paths FROM (
    SELECT o.path FROM novamart_admin.product_image_objects o WHERE o.product_id=p_product_id AND o.state='retired'
      AND EXISTS(SELECT 1 FROM storage.objects s WHERE s.bucket_id='novamart-product-images' AND s.name=o.path)
      AND NOT EXISTS(SELECT 1 FROM public.product_images i WHERE i.image_url='/api/catalogue/images/'||o.path)
      ORDER BY o.created_at,o.path LIMIT 50
  ) x;
  RETURN v_paths;
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_get_product_images(uuid),
  public.admin_reserve_product_image(uuid,text,text,uuid),
  public.admin_attach_product_image(uuid,text,text),
  public.admin_cancel_product_image(text),
  public.admin_change_product_image(uuid,text,uuid,text,text),
  public.admin_retired_product_images(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_product_images(uuid),
  public.admin_reserve_product_image(uuid,text,text,uuid),
  public.admin_attach_product_image(uuid,text,text),
  public.admin_cancel_product_image(text),
  public.admin_change_product_image(uuid,text,uuid,text,text),
  public.admin_retired_product_images(uuid)
  TO authenticated;
COMMIT;
