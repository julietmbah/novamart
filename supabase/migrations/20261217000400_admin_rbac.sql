begin;
create schema if not exists novamart_admin;
revoke all on schema novamart_admin from public, anon, authenticated;
create table novamart_admin.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('super_admin','store_admin','product_manager','order_manager','finance_manager','customer_support','analyst')),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table novamart_admin.role_permissions (role text not null, permission text not null, primary key(role,permission));
create table novamart_admin.audit_log (id bigint generated always as identity primary key, actor_id uuid, event text not null, created_at timestamptz not null default now());
alter table novamart_admin.members enable row level security;
alter table novamart_admin.role_permissions enable row level security;
alter table novamart_admin.audit_log enable row level security;
revoke all on all tables in schema novamart_admin from public, anon, authenticated;
insert into novamart_admin.role_permissions values
 ('super_admin','*'),('store_admin','dashboard.read'),('store_admin','products.manage'),('store_admin','orders.manage'),('store_admin','inventory.manage'),('store_admin','customers.read'),('store_admin','reports.read'),
 ('product_manager','dashboard.read'),('product_manager','products.manage'),('product_manager','inventory.manage'),
 ('order_manager','dashboard.read'),('order_manager','orders.manage'),('finance_manager','dashboard.read'),('finance_manager','payments.manage'),('finance_manager','reports.read'),
 ('customer_support','dashboard.read'),('customer_support','customers.read'),('customer_support','orders.read'),('analyst','dashboard.read'),('analyst','reports.read');
create function public.admin_session() returns jsonb language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('role',m.role,'permissions',coalesce((select jsonb_agg(p.permission order by p.permission) from novamart_admin.role_permissions p where p.role=m.role),'[]'::jsonb))
 from novamart_admin.members m join auth.users u on u.id=m.user_id
 where m.user_id=auth.uid() and m.active and u.email_confirmed_at is not null;
$$;
create function public.admin_has_permission(p_permission text) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from novamart_admin.members m join auth.users u on u.id=m.user_id join novamart_admin.role_permissions p on p.role=m.role where m.user_id=auth.uid() and m.active and u.email_confirmed_at is not null and (p.permission=p_permission or p.permission='*') and p_permission is not null and p_permission <> '');
$$;
create function public.admin_record_signin() returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if not public.admin_has_permission('dashboard.read') then return false; end if;
 insert into novamart_admin.audit_log(actor_id,event) values(auth.uid(),'admin_signin'); return true;
end; $$;
revoke all on function public.admin_session(), public.admin_has_permission(text), public.admin_record_signin() from public, anon, authenticated;
grant execute on function public.admin_session(), public.admin_has_permission(text), public.admin_record_signin() to authenticated;
commit;
