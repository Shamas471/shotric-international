-- =====================================================================
-- SHOTRIC DESIGN STUDIO — Supabase setup
-- Run this ONCE in: Supabase Dashboard → SQL Editor → New query → Run.
-- It is safe to re-run. It does NOT touch your existing tables
-- (products, catalog_leads, inquiries …).
--
-- Security model
--   • Customers (anonymous) can: read products, create a design, submit a quote,
--     re-open a design by its reference number. They can NOT list or read other
--     customers' designs / quotes / artwork.
--   • Only users listed in public.studio_admins can read designs, quotes,
--     artwork & previews, edit products and upload 3D models.
-- After running, create your admin login — see STEP 2 at the bottom.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Admin allow-list
-- ---------------------------------------------------------------------
create table if not exists public.studio_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.studio_admins enable row level security;

drop policy if exists "studio admins read own row" on public.studio_admins;
create policy "studio admins read own row" on public.studio_admins
  for select to authenticated using (user_id = auth.uid());

create or replace function public.is_studio_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.studio_admins where user_id = auth.uid());
$$;
revoke all on function public.is_studio_admin() from public;
grant execute on function public.is_studio_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Products (colours / materials / sections / sizes / 3D model)
-- ---------------------------------------------------------------------
create table if not exists public.studio_products (
  id          text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name        text not null,
  category    text,
  description text,
  model_url   text,          -- public URL of the GLB (Storage or site path)
  model_path  text,          -- storage path inside bucket studio-models
  sections    jsonb not null default '[]'::jsonb,   -- [{mesh,label,useMaterial,color}]
  colors      jsonb not null default '[]'::jsonb,   -- [{name,hex}]
  materials   jsonb not null default '[]'::jsonb,   -- [{id,label,description,roughness,...}]
  sizes       jsonb not null default '[]'::jsonb,   -- ["S","M",...]
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.studio_products enable row level security;

create or replace function public.studio_touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists studio_products_touch on public.studio_products;
create trigger studio_products_touch before update on public.studio_products
  for each row execute function public.studio_touch_updated_at();

drop policy if exists "studio products public read" on public.studio_products;
create policy "studio products public read" on public.studio_products
  for select to anon, authenticated using (true);
drop policy if exists "studio products admin write" on public.studio_products;
create policy "studio products admin write" on public.studio_products
  for all to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());

-- ---------------------------------------------------------------------
-- 3. Designs (created ONLY through studio_create_design())
-- ---------------------------------------------------------------------
create table if not exists public.studio_designs (
  id           uuid primary key,
  ref_code     text not null unique,
  product_id   text not null,
  product_name text,
  material     text,
  config       jsonb not null,
  preview_path text,
  artwork      jsonb not null default '[]'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists studio_designs_created_idx on public.studio_designs (created_at desc);
alter table public.studio_designs enable row level security;

drop policy if exists "studio designs admin read" on public.studio_designs;
create policy "studio designs admin read" on public.studio_designs
  for select to authenticated using (public.is_studio_admin());
drop policy if exists "studio designs admin delete" on public.studio_designs;
create policy "studio designs admin delete" on public.studio_designs
  for delete to authenticated using (public.is_studio_admin());
-- (no insert/update policy for clients: inserts go through the RPC below)

create or replace function public.studio_gen_ref()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text; i int;
begin
  loop
    code := 'SHO-' || to_char(now(), 'YYMM') || '-';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.studio_designs where ref_code = code);
  end loop;
  return code;
end $$;

create or replace function public.studio_create_design(
  p_id uuid, p_product_id text, p_config jsonb, p_preview_path text, p_artwork jsonb
) returns text
language plpgsql security definer set search_path = public as $$
declare v_ref text;
begin
  if p_id is null then raise exception 'Missing design id'; end if;
  if p_product_id is null or p_product_id !~ '^[a-z0-9-]{2,60}$' then raise exception 'Invalid product'; end if;
  if p_config is null or jsonb_typeof(p_config) <> 'object' then raise exception 'Invalid design data'; end if;
  if octet_length(p_config::text) > 4000000 then raise exception 'Design is too large'; end if;
  if p_preview_path is not null and left(p_preview_path, 37) <> p_id::text || '/' then raise exception 'Invalid preview path'; end if;
  if p_artwork is null or jsonb_typeof(p_artwork) <> 'array' or jsonb_array_length(p_artwork) > 12 then raise exception 'Invalid artwork list'; end if;

  v_ref := public.studio_gen_ref();
  insert into public.studio_designs (id, ref_code, product_id, product_name, material, config, preview_path, artwork)
  values (p_id, v_ref, p_product_id, left(p_config->>'productName', 100), left(coalesce(p_config->>'materialLabel', p_config->>'material'), 100),
          p_config, p_preview_path, p_artwork);
  return v_ref;
end $$;
revoke all on function public.studio_create_design(uuid, text, jsonb, text, jsonb) from public;
grant execute on function public.studio_create_design(uuid, text, jsonb, text, jsonb) to anon, authenticated;

-- Re-open a design by its reference number (customers need the exact code).
create or replace function public.studio_get_design(p_ref text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ref_code', ref_code, 'product_id', product_id, 'config', config)
  from public.studio_designs where ref_code = upper(trim(p_ref)) limit 1;
$$;
revoke all on function public.studio_get_design(text) from public;
grant execute on function public.studio_get_design(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Quotation requests (created ONLY through studio_submit_quote())
-- ---------------------------------------------------------------------
create table if not exists public.studio_quotes (
  id          uuid primary key default gen_random_uuid(),
  ref_code    text,
  name        text not null,
  company     text not null,
  email       text not null,
  whatsapp    text not null,
  country     text not null,
  product     text not null,
  material    text,
  quantity    int  not null check (quantity > 0),
  sizes       jsonb not null default '{}'::jsonb,
  notes       text,
  status      text not null default 'new' check (status in ('new','contacted','quoted','won','lost')),
  admin_notes text,
  created_at  timestamptz not null default now()
);
create index if not exists studio_quotes_created_idx on public.studio_quotes (created_at desc);
alter table public.studio_quotes enable row level security;

drop policy if exists "studio quotes admin read" on public.studio_quotes;
create policy "studio quotes admin read" on public.studio_quotes for select to authenticated using (public.is_studio_admin());
drop policy if exists "studio quotes admin update" on public.studio_quotes;
create policy "studio quotes admin update" on public.studio_quotes for update to authenticated using (public.is_studio_admin()) with check (public.is_studio_admin());
drop policy if exists "studio quotes admin delete" on public.studio_quotes;
create policy "studio quotes admin delete" on public.studio_quotes for delete to authenticated using (public.is_studio_admin());

create or replace function public.studio_submit_quote(
  p_ref text, p_name text, p_company text, p_email text, p_whatsapp text, p_country text,
  p_product text, p_material text, p_quantity int, p_sizes jsonb, p_notes text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ref text;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(p_name) > 120 then raise exception 'Invalid name'; end if;
  if length(trim(coalesce(p_company,''))) < 2 or length(p_company) > 160 then raise exception 'Invalid company'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(p_email) > 200 then raise exception 'Invalid email'; end if;
  if length(regexp_replace(coalesce(p_whatsapp,''), '[^0-9]', '', 'g')) < 7 or length(p_whatsapp) > 40 then raise exception 'Invalid WhatsApp number'; end if;
  if length(trim(coalesce(p_country,''))) < 2 or length(p_country) > 80 then raise exception 'Invalid country'; end if;
  if length(trim(coalesce(p_product,''))) < 2 or length(p_product) > 120 then raise exception 'Invalid product'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10000000 then raise exception 'Invalid quantity'; end if;
  if p_sizes is null or jsonb_typeof(p_sizes) <> 'object' or octet_length(p_sizes::text) > 2000 then raise exception 'Invalid sizes'; end if;
  if length(coalesce(p_notes,'')) > 2000 then raise exception 'Notes are too long'; end if;

  if p_ref is not null and length(trim(p_ref)) > 0 then
    select ref_code into v_ref from public.studio_designs where ref_code = upper(trim(p_ref));
    if v_ref is null then raise exception 'Unknown design reference'; end if;
  end if;

  insert into public.studio_quotes (ref_code, name, company, email, whatsapp, country, product, material, quantity, sizes, notes)
  values (v_ref, trim(p_name), trim(p_company), lower(trim(p_email)), trim(p_whatsapp), trim(p_country), trim(p_product), left(p_material, 120), p_quantity, p_sizes, nullif(trim(p_notes), ''))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.studio_submit_quote(text,text,text,text,text,text,text,text,int,jsonb,text) from public;
grant execute on function public.studio_submit_quote(text,text,text,text,text,text,text,text,int,jsonb,text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Storage buckets + policies
--    studio-models   PUBLIC read (3D models are not sensitive), admin write
--    studio-artwork  PRIVATE — customers can upload only; admin reads
--    studio-previews PRIVATE — customers can upload only; admin reads
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('studio-models',   'studio-models',   true,  26214400, array['model/gltf-binary','application/octet-stream','model/gltf+json']),
  ('studio-artwork',  'studio-artwork',  false, 10485760, array['image/png','image/jpeg','image/webp','image/svg+xml','application/pdf']),
  ('studio-previews', 'studio-previews', false,  8388608, array['image/png','image/jpeg'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "studio models public read" on storage.objects;
create policy "studio models public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'studio-models');

drop policy if exists "studio models admin write" on storage.objects;
create policy "studio models admin write" on storage.objects
  for all to authenticated
  using (bucket_id = 'studio-models' and public.is_studio_admin())
  with check (bucket_id = 'studio-models' and public.is_studio_admin());

drop policy if exists "studio customer uploads" on storage.objects;
create policy "studio customer uploads" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id in ('studio-artwork','studio-previews'));

drop policy if exists "studio admin read customer files" on storage.objects;
create policy "studio admin read customer files" on storage.objects
  for select to authenticated
  using (bucket_id in ('studio-artwork','studio-previews') and public.is_studio_admin());

drop policy if exists "studio admin delete customer files" on storage.objects;
create policy "studio admin delete customer files" on storage.objects
  for delete to authenticated
  using (bucket_id in ('studio-artwork','studio-previews') and public.is_studio_admin());

-- =====================================================================
-- STEP 2 — create your administrator (do this after running the script above)
--   1. Supabase Dashboard → Authentication → Users → "Add user" → create an
--      email + password (tick "Auto Confirm User").
--   2. Run this, replacing the email with the one you just created:
--
--      insert into public.studio_admins (user_id, email)
--      select id, email from auth.users where email = 'YOUR-ADMIN-EMAIL@example.com'
--      on conflict (user_id) do nothing;
--
--   3. Open  /studio-admin  on your website and sign in.
--
--   Also recommended: Authentication → Providers → Email → disable "Allow new
--   users to sign up" so nobody else can create accounts.
-- =====================================================================
