
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import ProductTable from "@/components/products/product-table";

const PAGE_SIZE = 20;
const SIGNED_URL_EXPIRATION = 60 * 60;

type SearchParams = {
  [key: string]: string | string[] | undefined;
};

type ProductsContentProps = {
  searchParams: Promise<SearchParams>;
};

type ProductListItem = {
  id: string;
  reference: string;
  description: string;
  unit: string;
  purchase_price?: number | string;
  sale_price: number | string;
  is_active: boolean;
  image_url: string | null;
};

function sanitizeSearch(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}_\-\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function ProductsFallback() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-52 animate-pulse rounded bg-stone-200" />
      <div className="h-12 w-full animate-pulse rounded-xl bg-stone-200" />
      <div className="h-64 w-full animate-pulse rounded-xl bg-stone-200" />
    </div>
  );
}

async function ProductsContent({
  searchParams,
}: ProductsContentProps) {
  await connection();

  const params = await searchParams;

  const rawQuery = Array.isArray(params.q)
    ? params.q[0] ?? ""
    : params.q ?? "";

  const searchTerm = sanitizeSearch(rawQuery);

  const rawPage = Array.isArray(params.page)
    ? params.page[0] ?? "1"
    : params.page ?? "1";

  const parsedPage = Number(rawPage);

  const currentPage =
    Number.isSafeInteger(parsedPage) && parsedPage > 0
      ? parsedPage
      : 1;

  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const supabase = await createClient();

  // 1. Verificar autenticación.
  const {
    data: claimsData,
    error: claimsError,
  } = await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;

  if (claimsError || !userId) {
    redirect("/login");
  }

  // 2. Consultar perfil.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        No fue posible consultar tu perfil. Contacta al administrador.
      </div>
    );
  }

  const isAdmin = profile.role === "admin";

  // 3. Consultar productos según el rol.
  let products: ProductListItem[] = [];
  let totalProducts = 0;

  if (isAdmin) {
    let query = supabase
      .from("products")
      .select(
        "id, reference, description, unit, purchase_price, sale_price, is_active",
        { count: "exact" }
      );

    if (searchTerm) {
      query = query.or(
        `reference.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`
      );
    }

    const {
      data,
      error: productsError,
      count,
    } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    if (productsError) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          No fue posible cargar los productos. Inténtalo nuevamente.
        </div>
      );
    }

    products = (data ?? []).map((product) => ({
      id: product.id,
      reference: product.reference,
      description: product.description,
      unit: product.unit,
      purchase_price: product.purchase_price,
      sale_price: product.sale_price,
      is_active: product.is_active,
      image_url: null,
    }));

    totalProducts = count ?? 0;
  } else {
    let query = supabase
      .from("products")
      .select(
        "id, reference, description, unit, sale_price, is_active",
        { count: "exact" }
      );

    if (searchTerm) {
      query = query.or(
        `reference.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`
      );
    }

    const {
      data,
      error: productsError,
      count,
    } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    if (productsError) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          No fue posible cargar los productos. Inténtalo nuevamente.
        </div>
      );
    }

    products = (data ?? []).map((product) => ({
      id: product.id,
      reference: product.reference,
      description: product.description,
      unit: product.unit,
      sale_price: product.sale_price,
      is_active: product.is_active,
      image_url: null,
    }));

    totalProducts = count ?? 0;
  }

  // 4. Consultar fotografías principales.
  let imageLoadError = false;

  const productIds = products.map((product) => product.id);

  if (productIds.length > 0) {
    const {
      data: imageRows,
      error: imagesError,
    } = await supabase
      .from("product_images")
      .select("product_id, storage_path")
      .eq("is_primary", true)
      .in("product_id", productIds);

    if (imagesError) {
      imageLoadError = true;
    } else {
      // 5. Generar URL firmada para cada fotografía.
      const signedImages = await Promise.all(
        (imageRows ?? []).map(async (image) => {
          const { data, error } = await supabase.storage
            .from("product-images")
            .createSignedUrl(
              image.storage_path,
              SIGNED_URL_EXPIRATION
            );

          if (error || !data?.signedUrl) {
            return null;
          }

          return {
            productId: image.product_id,
            imageUrl: data.signedUrl,
          };
        })
      );

      const imageUrlMap = new Map(
        signedImages
          .filter(
            (
              image
            ): image is {
              productId: string;
              imageUrl: string;
            } => image !== null
          )
          .map((image) => [
            image.productId,
            image.imageUrl,
          ])
      );

      if (signedImages.some((image) => image === null)) {
        imageLoadError = true;
      }

      products = products.map((product) => ({
        ...product,
        image_url: imageUrlMap.get(product.id) ?? null,
      }));
    }
  }

  // 6. Calcular paginación.
  const totalPages = Math.ceil(totalProducts / PAGE_SIZE);

  function getPageUrl(page: number): string {
    const urlParams = new URLSearchParams();

    urlParams.set("page", String(page));

    if (searchTerm) {
      urlParams.set("q", searchTerm);
    }

    return `/products?${urlParams.toString()}`;
  }

  const displayName = profile.full_name?.trim() || "Usuario";

  // 7. Renderizar listado.
  return (
    <section className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-emerald-950">
            Productos
          </h1>

          <p className="mt-1 text-sm text-stone-500">
            Administra las referencias y los precios de tu inventario.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg bg-white px-4 py-2 text-sm text-stone-600 ring-1 ring-stone-200">
            {totalProducts} productos registrados
          </div>

          {isAdmin && (
            <Link
              href="/products/new"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900"
            >
              <span className="text-lg">+</span>
              Nuevo producto
            </Link>
          )}
        </div>
      </div>

      <form
        action="/products"
        method="get"
        className="flex flex-col gap-3 sm:flex-row"
      >
        <input
          type="hidden"
          name="page"
          value="1"
        />

        <input
          type="search"
          name="q"
          defaultValue={rawQuery}
          placeholder="Buscar por referencia o descripción..."
          aria-label="Buscar productos"
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10"
        />

        <button
          type="submit"
          className="rounded-xl bg-emerald-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900"
        >
          Buscar
        </button>

        {searchTerm && (
          <Link
            href="/products"
            className="rounded-xl border border-stone-300 px-5 py-3 text-center text-sm font-medium text-stone-600 hover:bg-white"
          >
            Limpiar
          </Link>
        )}
      </form>

      {imageLoadError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Algunos productos no pudieron cargar sus fotografías. Los demás datos siguen disponibles.
        </div>
      )}

      {products.length > 0 ? (
        <ProductTable
          products={products}
          isAdmin={isAdmin}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-stone-100">
            <span className="text-2xl text-stone-500">
              □
            </span>
          </div>

          <h2 className="mt-4 text-lg font-semibold text-stone-800">
            {searchTerm
              ? "No encontramos productos"
              : "Todavía no hay productos"}
          </h2>

          <p className="mx-auto mt-2 max-w-md text-sm text-stone-500">
            {searchTerm
              ? "Prueba con otra referencia o descripción."
              : "Cuando registres tu primer producto, aparecerá aquí."}
          </p>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-stone-200 pt-5">
          <p className="text-sm text-stone-500">
            Página {currentPage} de {totalPages}
          </p>

          <div className="flex gap-2">
            {currentPage > 1 && (
              <Link
                href={getPageUrl(currentPage - 1)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm hover:bg-stone-50"
              >
                Anterior
              </Link>
            )}

            {currentPage < totalPages && (
              <Link
                href={getPageUrl(currentPage + 1)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm hover:bg-stone-50"
              >
                Siguiente
              </Link>
            )}
          </div>
        </div>
      )}

      <p className="text-xs text-stone-400">
        Sesión de {displayName} ·{" "}
        {isAdmin ? "Administrador" : "Empleado"}
      </p>
    </section>
  );
}

export default function ProductsPage({
  searchParams,
}: ProductsContentProps) {
  return (
    <main className="min-h-screen bg-[#F5F6F2]">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard"
            aria-label="Ir al dashboard"
          >
            <Image
              src="/tresna-logo.jpeg"
              alt="Logo Tresna"
              width={1600}
              height={400}
              className="w-32 rounded-md"
            />
          </Link>

          <span className="hidden text-sm text-stone-500 sm:block">
            Gestión comercial
          </span>
        </div>

        <form action={signOut}>
          <button
            type="submit"
            className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Cerrar sesión
          </button>
        </form>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <Suspense fallback={<ProductsFallback />}>
          <ProductsContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
