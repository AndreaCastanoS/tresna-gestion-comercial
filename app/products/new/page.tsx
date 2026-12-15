
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import ProductForm from "@/components/products/product-form";

function NewProductFallback() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="h-8 w-64 rounded bg-stone-200" />
      <div className="h-64 rounded-2xl bg-stone-200" />
    </div>
  );
}

async function NewProductContent() {
  await connection();

  const supabase = await createClient();

  // 1. Verificar sesión.
  const {
    data: claimsData,
    error: claimsError,
  } = await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;

  if (claimsError || !userId) {
    redirect("/login");
  }

  // 2. Consultar el perfil y verificar permisos.
  const { data: profile, error: profileError } = await supabase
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

  // 3. Mostrar el formulario.
  return (
    <section className="space-y-8">

      <div>
        <Link
          href="/products"
          className="text-sm font-medium text-stone-500 transition hover:text-emerald-900"
        >
          ← Volver a productos
        </Link>

        <h1 className="mt-4 text-2xl font-bold text-emerald-950">
          Nuevo producto
        </h1>

        <p className="mt-2 text-sm text-stone-500">
          Registra un nuevo producto en el catálogo de Tresna.
        </p>
      </div>

      <ProductForm />

    </section>
  );
}

export default function NewProductPage() {
  return (
    <main className="min-h-screen bg-[#F5F6F2]">

      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4 sm:px-8">

        <Link href="/dashboard" aria-label="Ir al dashboard">
          <Image
            src="/tresna-logo.jpeg"
            alt="Logo Tresna"
            width={1600}
            height={400}
            className="w-32 rounded-md"
          />
        </Link>

        <form action={signOut}>
          <button
            type="submit"
            className="rounded-lg border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
          >
            Cerrar sesión
          </button>
        </form>

      </header>

      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <Suspense fallback={<NewProductFallback />}>
          <NewProductContent />
        </Suspense>
      </div>

    </main>
  );
}
