"use client";
import { useRouter } from "next/navigation";
import Image from "next/image";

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

type ProductTableProps = {
  products: ProductListItem[];
  isAdmin: boolean;
};

const currencyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export default function ProductTable({
  products,
  isAdmin,
}: ProductTableProps) {
  const router = useRouter();
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full min-w-[780px] text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50">
          <tr className="text-xs uppercase tracking-wide text-stone-500">
            <th className="px-5 py-4 font-semibold">
              Foto
            </th>

            <th className="px-5 py-4 font-semibold">
              Referencia
            </th>

            <th className="px-5 py-4 font-semibold">
              Descripción
            </th>

            <th className="px-5 py-4 font-semibold">
              Unidad
            </th>

            {isAdmin && (
              <th className="px-5 py-4 text-right font-semibold">
                Precio compra
              </th>
            )}

            <th className="px-5 py-4 text-right font-semibold">
              Precio venta
            </th>

            <th className="px-5 py-4 text-center font-semibold">
              Estado
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-stone-100">
          {products.map((product) => (
       <tr
  key={product.id}
  onClick={() => router.push(`/products/${product.id}`)}
  onKeyDown={(event) => {
    if (event.key === "Enter") {
      router.push(`/products/${product.id}`);
    }
  }}
  tabIndex={0}
  role="link"
  aria-label={`Ver detalle del producto ${product.reference}`}
  className="cursor-pointer transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
>
              <td className="px-5 py-3">
                <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
                  {product.image_url ? (
                    <Image
                      src={product.image_url}
                      alt={`Fotografía de ${product.reference}`}
                      width={56}
                      height={56}
                      unoptimized
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center text-stone-300"
                      aria-label="Producto sin fotografía"
                      title="Sin fotografía"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="25"
                        height="25"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect
                          x="3"
                          y="3"
                          width="18"
                          height="18"
                          rx="2"
                        />
                        <circle cx="8.5" cy="8.5" r="1.5" />
                        <path d="m21 15-5-5L5 21" />
                      </svg>
                    </div>
                  )}
                </div>
              </td>

              <td className="whitespace-nowrap px-5 py-4 font-semibold text-emerald-950">
                {product.reference}
              </td>

              <td className="max-w-xs px-5 py-4 text-stone-700">
                <span className="block truncate">
                  {product.description}
                </span>
              </td>

              <td className="px-5 py-4 text-stone-500">
                {product.unit}
              </td>

              {isAdmin && (
                <td className="whitespace-nowrap px-5 py-4 text-right text-stone-700">
                  {product.purchase_price !== undefined
                    ? currencyFormatter.format(
                        Number(product.purchase_price)
                      )
                    : "—"}
                </td>
              )}

              <td className="whitespace-nowrap px-5 py-4 text-right font-medium text-stone-800">
                {currencyFormatter.format(
                  Number(product.sale_price)
                )}
              </td>

              <td className="px-5 py-4 text-center">
                <span
                  className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                    product.is_active
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-stone-100 text-stone-500"
                  }`}
                >
                  {product.is_active ? "Activo" : "Inactivo"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
