
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import ProductForm from "@/components/products/product-form";

const SIGNED_URL_EXPIRATION = 60 * 60;

type EditProductPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export type ExistingProductImage = {
  id: string;
  storagePath: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
};

function EditProductFallback() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-stone-200" />
      <div className="h-64 animate-pulse rounded-2xl bg-stone-200" />
    </div>
  );
}

async function EditProductContent({
  params,
}: EditProductPageProps) {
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

  // 2. Verificar que el usuario sea administrador.
  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        No fue posible verificar tus permisos.
      </div>
    );
  }

  if (profile.role !== "admin") {
    redirect("/products");
  }

  // 3. Consultar el producto.
  const {
    data: product,
    error: productError,
  } = await supabase
    .from("products")
    .select(
      "id, reference, description, unit, purchase_price, sale_price, is_active"
    )
    .eq("id", id)
    .maybeSingle();

  if (productError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        No fue posible consultar el producto.
      </div>
    );
  }

  if (!product) {
    notFound();
  }

  // 4. Consultar las fotografías existentes.
  const {
    data: imageRows,
    error: imagesError,
  } = await supabase
    .from("product_images")
    .select(
      "id, storage_path, alt_text, is_primary, sort_order"
    )
    .eq("product_id", product.id)
    .order("sort_order", { ascending: true });

  const existingImages: ExistingProductImage[] = [];

  if (imagesError) {
    console.error(
      "Error consultando fotografías:",
      imagesError.message
    );
  } else if (imageRows) {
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
          storagePath: image.storage_path,
          imageUrl: data.signedUrl,
          altText: image.alt_text,
          isPrimary: image.is_primary,
          sortOrder: image.sort_order,
        };
      })
    );

    existingImages.push(
      ...signedImages.filter(
        (image): image is ExistingProductImage =>
          image !== null
      )
    );
  }

  // 5. Renderizar formulario con los datos existentes.
  return (
    <section className="space-y-8">
      <div>
        <Link
          href={`/products/${product.id}`}
          className="text-sm font-medium text-emerald-800 hover:underline"
        >
          ← Volver al detalle del producto
        </Link>

        <h1 className="mt-3 text-2xl font-bold text-emerald-950">
          Editar producto
        </h1>

        <p className="mt-1 text-sm text-stone-500">
          Modifica la información comercial y administra las fotografías.
        </p>
      </div>

      <ProductForm
        mode="edit"
        initialProduct={{
          id: product.id,
          reference: product.reference,
          description: product.description,
          unit: product.unit,
          purchasePrice: product.purchase_price,
          salePrice: product.sale_price,
          isActive: product.is_active,
        }}
        existingImages={existingImages}
      />
    </section>
  );
}

export default function EditProductPage({
  params,
}: EditProductPageProps) {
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

      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <Suspense fallback={<EditProductFallback />}>
          <EditProductContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}
