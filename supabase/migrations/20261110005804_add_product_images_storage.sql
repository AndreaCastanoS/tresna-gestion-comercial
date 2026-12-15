
-- =========================================================
-- TRESNA
-- Migration: add_product_images_storage
-- Purpose: Secure product image storage
-- =========================================================


-- 1. CREATE PRIVATE STORAGE BUCKET
-- ---------------------------------------------------------

insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'product-images',
    'product-images',
    false,
    5242880,
    array[
        'image/jpeg',
        'image/png',
        'image/webp'
    ]
)
on conflict (id)
do update set
    name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;


-- 2. AUTHENTICATED USERS CAN VIEW PRODUCT IMAGES
-- ---------------------------------------------------------

create policy "product_images_storage_select"
on storage.objects
for select
to authenticated
using (
    bucket_id = 'product-images'
);


-- 3. ONLY ADMINS CAN UPLOAD PRODUCT IMAGES
-- ---------------------------------------------------------

create policy "product_images_storage_insert"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'product-images'
    and (select public.is_admin())
    and exists (
        select 1
        from public.products p
        where p.id::text = (storage.foldername(name))[1]
    )
);


-- 4. ONLY ADMINS CAN UPDATE PRODUCT IMAGES
-- ---------------------------------------------------------

create policy "product_images_storage_update"
on storage.objects
for update
to authenticated
using (
    bucket_id = 'product-images'
    and (select public.is_admin())
)
with check (
    bucket_id = 'product-images'
    and (select public.is_admin())
);


-- 5. ONLY ADMINS CAN DELETE PRODUCT IMAGES
-- ---------------------------------------------------------

create policy "product_images_storage_delete"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'product-images'
    and (select public.is_admin())
);
