
-- =========================================================
-- TRESNA
-- Migration: sync_product_images
-- Purpose: Safely synchronize product image metadata
-- =========================================================

create or replace function public.sync_product_images(
    p_product_id uuid,
    p_images jsonb
)
returns text[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_removed_paths text[] := array[]::text[];
    v_image record;
    v_image_count integer;
    v_primary_count integer;
    v_existing_count integer;
    v_matched_count integer;
begin
    -- 1. Verify administrator permissions.
    if auth.uid() is null or not public.is_admin() then
        raise exception 'No tienes permisos para administrar fotografías.'
            using errcode = '42501';
    end if;

    -- 2. Validate the input.
    if p_images is null or jsonb_typeof(p_images) <> 'array' then
        raise exception 'La lista de fotografías no es válida.';
    end if;

    v_image_count := jsonb_array_length(p_images);

    if v_image_count > 5 then
        raise exception 'Puedes registrar máximo cinco fotografías.';
    end if;

    -- 3. Lock the product to prevent concurrent image changes.
    perform 1
    from public.products
    where id = p_product_id
    for update;

    if not found then
        raise exception 'No encontramos el producto indicado.';
    end if;

    -- 4. Every non-empty gallery must have exactly one primary image.
    select count(*)
    into v_primary_count
    from jsonb_to_recordset(p_images) as x(
        is_primary boolean
    )
    where x.is_primary is true;

    if v_image_count > 0 and v_primary_count <> 1 then
        raise exception 'Debe existir exactamente una fotografía principal.';
    end if;

    -- 5. Validate paths and ordering.
    if exists (
        select 1
        from jsonb_to_recordset(p_images) as x(
            storage_path text,
            sort_order integer
        )
        where x.storage_path is null
           or x.storage_path not like p_product_id::text || '/%'
           or x.sort_order is null
    ) then
        raise exception 'Hay fotografías con rutas u órdenes inválidos.';
    end if;

    if exists (
        select 1
        from jsonb_array_elements(p_images)
            with ordinality as e(value, position)
        where (e.value ->> 'sort_order')::integer
              <> e.position - 1
    ) then
        raise exception 'El orden de las fotografías no es válido.';
    end if;

    -- 6. Prevent duplicate paths.
    if exists (
        select 1
        from jsonb_to_recordset(p_images) as x(
            storage_path text
        )
        group by x.storage_path
        having count(*) > 1
    ) then
        raise exception 'Hay rutas de fotografías duplicadas.';
    end if;

    -- 7. Prevent duplicate existing image IDs.
    if exists (
        select 1
        from jsonb_to_recordset(p_images) as x(
            id uuid
        )
        where x.id is not null
        group by x.id
        having count(*) > 1
    ) then
        raise exception 'Hay identificadores de fotografías duplicados.';
    end if;

    -- 8. Verify existing images belong to this product
    -- and their storage paths have not changed.
    select count(*)
    into v_existing_count
    from jsonb_to_recordset(p_images) as x(
        id uuid
    )
    where x.id is not null;

    select count(*)
    into v_matched_count
    from jsonb_to_recordset(p_images) as x(
        id uuid,
        storage_path text
    )
    join public.product_images pi
      on pi.id = x.id
     and pi.product_id = p_product_id
     and pi.storage_path = x.storage_path
    where x.id is not null;

    if v_existing_count <> v_matched_count then
        raise exception 'Una fotografía no pertenece al producto o fue modificada.';
    end if;

    -- 9. New images must already exist in Storage.
    if exists (
        select 1
        from jsonb_to_recordset(p_images) as x(
            id uuid,
            storage_path text
        )
        left join storage.objects so
          on so.bucket_id = 'product-images'
         and so.name = x.storage_path
        where x.id is null
          and so.id is null
    ) then
        raise exception 'No encontramos uno de los archivos nuevos en Storage.';
    end if;

    -- 10. Prevent new images from reusing existing paths.
    if exists (
        select 1
        from jsonb_to_recordset(p_images) as x(
            id uuid,
            storage_path text
        )
        join public.product_images pi
          on pi.product_id = p_product_id
         and pi.storage_path = x.storage_path
        where x.id is null
    ) then
        raise exception 'Una fotografía nueva ya está registrada.';
    end if;

    -- 11. Collect paths that will be removed.
    select coalesce(
        array_agg(pi.storage_path),
        array[]::text[]
    )
    into v_removed_paths
    from public.product_images pi
    where pi.product_id = p_product_id
      and not exists (
          select 1
          from jsonb_to_recordset(p_images) as x(
              id uuid
          )
          where x.id = pi.id
      );

    -- 12. Temporarily clear the primary flag to avoid
    -- conflicts with the unique partial index.
    update public.product_images
    set is_primary = false
    where product_id = p_product_id;

    -- 13. Delete metadata for removed images.
    delete from public.product_images pi
    where pi.product_id = p_product_id
      and not exists (
          select 1
          from jsonb_to_recordset(p_images) as x(
              id uuid
          )
          where x.id = pi.id
      );

    -- 14. Update existing images and insert new ones.
    for v_image in
        select *
        from jsonb_to_recordset(p_images) as x(
            id uuid,
            storage_path text,
            alt_text text,
            is_primary boolean,
            sort_order integer
        )
    loop
        if v_image.id is null then
            insert into public.product_images (
                product_id,
                storage_path,
                alt_text,
                is_primary,
                sort_order
            )
            values (
                p_product_id,
                v_image.storage_path,
                v_image.alt_text,
                v_image.is_primary,
                v_image.sort_order
            );
        else
            update public.product_images
            set
                alt_text = v_image.alt_text,
                is_primary = v_image.is_primary,
                sort_order = v_image.sort_order
            where id = v_image.id
              and product_id = p_product_id;
        end if;
    end loop;

    -- 15. Return removed Storage paths.
    return v_removed_paths;
end;
$$;

revoke all on function public.sync_product_images(uuid, jsonb)
from public;

grant execute on function public.sync_product_images(uuid, jsonb)
to authenticated;
