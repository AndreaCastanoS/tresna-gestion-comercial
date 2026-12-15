
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

async function HomeRedirect(): Promise<ReactNode> {
  await connection();

  redirect("/dashboard");
}

function HomeFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F6F2]">
      <p className="text-sm text-stone-500">
        Cargando Tresna...
      </p>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeRedirect />
    </Suspense>
  );
}
