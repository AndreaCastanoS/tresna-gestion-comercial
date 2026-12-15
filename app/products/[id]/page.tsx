import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import ProductGallery from "@/components/products/product-gallery";

const SIGNED_URL_EXPIRATION = 60 * 60;

type ProductDetailProps = {
  params: Promise<{
    id: string;
  }>;
};

function formatCurrency(value: number | string) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function ProductDetailFallback() {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="aspect-square animate-pulse rounded-2xl bg-stone-200" />
      <div className="space-y-5">
        <div className="h-8 w-2/3 animate-pulse rounded bg-stone-200" />
        <div className="h-5 w-1/2 animate-pulse rounded bg-stone-200" />
        <div className="h-32 animate-pulse rounded-xl bg-stone-200" />
      </div>
    </div>
  );
}

async function ProductDetailContent({
  params,
}: ProductDetailProps) {
  await connection();

  const { id } = await params;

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

  // 2. Consultar perfil y permisos.
  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        No fue posible consultar tu perfil.
      </div>
    );
  }

  const isAdmin = profile.role === "admin";

  // 3. Consultar producto según el rol.
  let product: {
    id: string;
    reference: string;
    description: string;
    unit: string;
    sale_price: number | string;
    purchase_price?: number | string;
    is_active: boolean;
    created_at: string;
  } | null = null;

  if (isAdmin) {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, reference, description, unit, purchase_price, sale_price, is_active, created_at"
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          No fue posible consultar el producto.
        </div>
      );
    }

    product = data;
  } else {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, reference, description, unit, sale_price, is_active, created_at"
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          No fue posible consultar el producto.
        </div>
      );
    }

    product = data;
  }

  if (!product) {
    notFound();
  }

  // 4. Consultar existencias actuales.
  const {
    data: stockData,
    error: stockError,
  } = await supabase
    .from("product_stock")
    .select("current_stock")
    .eq("product_id", product.id)
    .maybeSingle();

  const currentStock = stockData?.current_stock ?? null;

  // 5. Consultar fotografías.
  const {
    data: imageRows,
    error: imagesError,
  } = await supabase
    .from("product_images")
    .select("id, storage_path, alt_text, is_primary, sort_order")
    .eq("product_id", product.id)
    .order("sort_order", { ascending: true });

  const images = [];

  if (!imagesError && imageRows) {
    const signedImages = await Promise.all(
      imageRows.map(async (image) => {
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
          id: image.id,
          imageUrl: data.signedUrl,
          altText: image.alt_text,
          isPrimary: image.is_primary,
          sortOrder: image.sort_order,
        };
      })
    );

    images.push(
      ...signedImages
        .filter((image) => image !== null)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((image) => ({
  id: image.id,
  imageUrl: image.imageUrl,
  altText: image.altText,
  isPrimary: image.isPrimary,
}))
    );
  }

  // 6. Datos para presentación.
  const displayName = profile.full_name?.trim() || "Usuario";

  return (
    <section className="space-y-8">
      {/* Navegación */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/products"
            className="text-sm font-medium text-emerald-800 hover:underline"
          >
            ← Volver a productos
          </Link>

          <h1 className="mt-3 text-2xl font-bold text-emerald-950">
            Detalle del producto
          </h1>

          <p className="mt-1 text-sm text-stone-500">
            Consulta la información comercial y las existencias.
          </p>
        </div>

        {isAdmin && (
          <Link
            href={`/products/${product.id}/edit`}
            className="rounded-xl bg-emerald-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900"
          >
            Editar producto
          </Link>
        )}
      </div>

      {/* Contenido principal */}
      <div className="grid items-start gap-8 lg:grid-cols-2">
        {/* Galería */}
        <ProductGallery
          images={images}
          productName={product.description}
        />

        {/* Información */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-stone-600">
                {product.reference}
              </span>

              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  product.is_active
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {product.is_active ? "Activo" : "Inactivo"}
              </span>
            </div>

            <h2 className="mt-5 text-2xl font-bold leading-tight text-stone-900">
              {product.description}
            </h2>

            <p className="mt-2 text-sm text-stone-500">
              Unidad de medida: {product.unit}
            </p>

            <div className="my-6 border-t border-stone-100" />

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-sm text-stone-500">
                  Precio de venta
                </p>

                <p className="mt-1 text-2xl font-bold text-emerald-950">
                  {formatCurrency(product.sale_price)}
                </p>
              </div>

              {isAdmin && product.purchase_price !== undefined && (
                <div>
                  <p className="text-sm text-stone-500">
                    Precio de compra
                  </p>

                  <p className="mt-1 text-xl font-semibold text-stone-800">
                    {formatCurrency(product.purchase_price)}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Existencias */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-stone-900">
              Existencias en bodega
            </h3>

            {stockError ? (
              <p className="mt-3 text-sm text-red-600">
                No fue posible consultar las existencias.
              </p>
            ) : (
              <>
                <p className="mt-3 text-3xl font-bold text-emerald-950">
                  {currentStock === null
                    ? "No disponible"
                    : Number(currentStock).toLocaleString("es-CO", {
                        maximumFractionDigits: 3,
                      })}
                </p>

                <p className="mt-1 text-sm text-stone-500">
                  {product.unit}
                  {Number(currentStock) === 1 ? "" : "s"} disponibles
                </p>
              </>
            )}

            <p className="mt-4 text-xs text-stone-400">
              Las existencias se calculan a partir de los movimientos
              registrados en el inventario.
            </p>
          </div>

          {/* Información adicional */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-stone-900">
              Información del registro
            </h3>

            <p className="mt-3 text-sm text-stone-500">
              Fecha de creación:{" "}
              {new Date(product.created_at).toLocaleDateString("es-CO", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </p>
          </div>
        </div>
      </div>

      <p className="text-xs text-stone-400">
        Sesión de {displayName} ·{" "}
        {isAdmin ? "Administrador" : "Empleado"}
      </p>
    </section>
  );
}

export default function ProductDetailPage({
  params,
}: ProductDetailProps) {
  return (
    <main className="min-h-screen bg-[#F5F6F2]">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Link href="/dashboard" aria-label="Ir al dashboard">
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
        <Suspense fallback={<ProductDetailFallback />}>
          <ProductDetailContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}