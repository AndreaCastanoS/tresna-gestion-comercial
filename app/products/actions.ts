
"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { createClient } from "@/lib/supabase/server";
import { productSchema } from "@/lib/validations/product.schema";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const supportedImageTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const extensionByType = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type ProductField =
  | "reference"
  | "description"
  | "unit"
  | "purchasePrice"
  | "salePrice"
  | "isActive";

export type ProductActionState = {
  success: boolean;
  message: string;
  productId?: string;
  fieldErrors?: Partial<Record<ProductField, string>>;
};

export type ProductImageMetadataInput = {
  id?: string | null;
  storagePath: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
  contentType?: (typeof supportedImageTypes)[number];
  fileSize?: number;
};

/**
 * Validación de los metadatos de fotografías.
 * Las fotografías existentes no necesitan volver a enviar
 * contentType ni fileSize, porque esos datos no se almacenan
 * en la tabla product_images.
 */
const productImageMetadataSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  storagePath: z.string().min(1).max(500),
  altText: z.string().max(255),
  isPrimary: z.boolean(),
  sortOrder: z.number().int().min(0).max(4),
  contentType: z.enum(supportedImageTypes).optional(),
  fileSize: z.number().int().positive().max(MAX_IMAGE_SIZE).optional(),
});

const updateProductSchema = productSchema.extend({
  id: z.string().uuid("Identificador de producto inválido"),
  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true"),
});

const saveImagesSchema = z
  .object({
    productId: z.string().uuid(),
    images: z
      .array(productImageMetadataSchema)
      .min(1, "Debes adjuntar al menos una fotografía.")
      .max(5, "Puedes cargar máximo cinco fotografías."),
  })
  .superRefine(({ productId, images }, ctx) => {
    const primaryCount = images.filter(
      (image) => image.isPrimary
    ).length;

    if (primaryCount !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["images"],
        message: "Debe existir exactamente una fotografía principal.",
      });
    }

    const paths = new Set<string>();
    const ids = new Set<string>();

    images.forEach((image, index) => {
      if (!image.storagePath.startsWith(`${productId}/`)) {
        ctx.addIssue({
          code: "custom",
          path: ["images", index, "storagePath"],
          message: "La fotografía no pertenece al producto indicado.",
        });
      }

      if (paths.has(image.storagePath)) {
        ctx.addIssue({
          code: "custom",
          path: ["images", index, "storagePath"],
          message: "Se encontraron rutas de fotografías duplicadas.",
        });
      }

      paths.add(image.storagePath);

      if (image.id) {
        if (ids.has(image.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["images", index, "id"],
            message: "Se encontraron identificadores duplicados.",
          });
        }

        ids.add(image.id);
      } else {
        // Las fotografías nuevas deben incluir su información
        // para validar el archivo que se acaba de subir.
        if (!image.contentType || !image.fileSize) {
          ctx.addIssue({
            code: "custom",
            path: ["images", index],
            message: "Faltan datos de una fotografía nueva.",
          });
          return;
        }

        const extension = extensionByType[image.contentType];

        if (
          !image.storagePath
            .toLowerCase()
            .endsWith(`.${extension}`)
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["images", index, "storagePath"],
            message: "La extensión no coincide con el formato de imagen.",
          });
        }
      }

      if (image.sortOrder !== index) {
        ctx.addIssue({
          code: "custom",
          path: ["images", index, "sortOrder"],
          message: "El orden de las fotografías no es válido.",
        });
      }
    });
  });

/**
 * Verifica la sesión y los permisos del administrador.
 */
async function getAdminClient() {
  const supabase = await createClient();

  const {
    data,
    error: authError,
  } = await supabase.auth.getClaims();

  const userId = data?.claims?.sub;

  if (authError || !userId) {
    return {
      client: null,
      error: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || profile?.role !== "admin") {
    return {
      client: null,
      error: "No tienes permisos para realizar esta operación.",
    };
  }

  return {
    client: supabase,
    error: null,
  };
}

/**
 * Convierte errores de Zod en errores por campo.
 */
function getFieldErrors(
  error: z.ZodError
): ProductActionState["fieldErrors"] {
  const fieldErrors: NonNullable<
    ProductActionState["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    switch (issue.path[0]) {
      case "reference":
        fieldErrors.reference ??= issue.message;
        break;
      case "description":
        fieldErrors.description ??= issue.message;
        break;
      case "unit":
        fieldErrors.unit ??= issue.message;
        break;
      case "purchasePrice":
        fieldErrors.purchasePrice ??= issue.message;
        break;
      case "salePrice":
        fieldErrors.salePrice ??= issue.message;
        break;
      case "isActive":
        fieldErrors.isActive ??= issue.message;
        break;
    }
  }

  return fieldErrors;
}

/**
 * Crea un producto y devuelve su ID.
 */
export async function createProduct(
  _previousState: ProductActionState,
  formData: FormData
): Promise<ProductActionState> {
  const { client, error: permissionError } =
    await getAdminClient();

  if (!client) {
    return {
      success: false,
      message: permissionError ?? "Acceso denegado.",
    };
  }

  const validation = productSchema.safeParse({
    reference: formData.get("reference"),
    description: formData.get("description"),
    unit: formData.get("unit") || undefined,
    purchasePrice: formData.get("purchasePrice"),
    salePrice: formData.get("salePrice"),
  });

  if (!validation.success) {
    return {
      success: false,
      message: "Revisa los campos del formulario.",
      fieldErrors: getFieldErrors(validation.error),
    };
  }

  const { data: product, error: databaseError } = await client
    .from("products")
    .insert({
      reference: validation.data.reference,
      description: validation.data.description,
      unit: validation.data.unit,
      purchase_price: validation.data.purchasePrice,
      sale_price: validation.data.salePrice,
    })
    .select("id")
    .single();

  if (databaseError || !product) {
    if (databaseError?.code === "23505") {
      return {
        success: false,
        message: "Ya existe un producto con esta referencia.",
        fieldErrors: {
          reference: "Esta referencia ya está registrada.",
        },
      };
    }

    console.error("Error al crear producto:", databaseError);

    return {
      success: false,
      message: "No fue posible registrar el producto.",
    };
  }

  revalidatePath("/products");

  return {
    success: true,
    message: "Producto creado correctamente.",
    productId: product.id,
  };
}

/**
 * Actualiza los datos generales de un producto.
 */
export async function updateProduct(
  _previousState: ProductActionState,
  formData: FormData
): Promise<ProductActionState> {
  const { client, error: permissionError } =
    await getAdminClient();

  if (!client) {
    return {
      success: false,
      message:
        permissionError ??
        "No tienes permisos para actualizar productos.",
    };
  }

  const rawData = {
    id: formData.get("id"),
    reference: formData.get("reference"),
    description: formData.get("description"),
    unit: formData.get("unit") || undefined,
    purchasePrice: formData.get("purchasePrice"),
    salePrice: formData.get("salePrice"),
    isActive: formData.get("isActive"),
  };

  const validation = updateProductSchema.safeParse(rawData);

  if (!validation.success) {
    return {
      success: false,
      message: "Por favor, revisa los campos del formulario.",
      fieldErrors: getFieldErrors(validation.error),
    };
  }

  const {
    id,
    reference,
    description,
    unit,
    purchasePrice,
    salePrice,
    isActive,
  } = validation.data;

  const { error } = await client
    .from("products")
    .update({
      reference,
      description,
      unit,
      purchase_price: purchasePrice,
      sale_price: salePrice,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        message: "Ya existe un producto con esa referencia.",
        fieldErrors: {
          reference: "Esta referencia ya está registrada.",
        },
      };
    }

    console.error("Error al actualizar producto:", error);

    return {
      success: false,
      message:
        "No fue posible actualizar el producto. Inténtalo nuevamente.",
    };
  }

  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  revalidatePath(`/products/${id}/edit`);

  return {
    success: true,
    message: "Producto actualizado correctamente.",
    productId: id,
  };
}

/**
 * Sincroniza las fotografías de un producto.
 *
 * La función SQL realiza la actualización de los metadatos
 * en una única transacción. Después eliminamos de Storage
 * los archivos que ya no forman parte de la galería.
 */
export async function saveProductImages(
  productId: string,
  images: ProductImageMetadataInput[]
): Promise<{ success: boolean; message: string }> {
  const validation = saveImagesSchema.safeParse({
    productId,
    images,
  });

  if (!validation.success) {
    return {
      success: false,
      message:
        validation.error.issues[0]?.message ??
        "Los datos de las fotografías no son válidos.",
    };
  }

  const { client, error: permissionError } =
    await getAdminClient();

  if (!client) {
    return {
      success: false,
      message: permissionError ?? "Acceso denegado.",
    };
  }

  // Verificar que el producto existe.
  const { data: product, error: productError } = await client
    .from("products")
    .select("id")
    .eq("id", productId)
    .maybeSingle();

  if (productError || !product) {
    return {
      success: false,
      message:
        "No encontramos el producto asociado a las fotografías.",
    };
  }

  // Preparar los datos para la función SQL.
  // Las fotografías nuevas envían id: null.
  const rpcImages = validation.data.images.map((image) => ({
    id: image.id ?? null,
    storage_path: image.storagePath,
    alt_text: image.altText,
    is_primary: image.isPrimary,
    sort_order: image.sortOrder,
  }));

  /*
   * Se declara el tipo del RPC localmente para evitar depender
   * de que los tipos generados de Supabase ya incluyan la función.
   */
  const rpcClient = client as unknown as {
    rpc: (
      functionName: "sync_product_images",
      args: {
        p_product_id: string;
        p_images: typeof rpcImages;
      }
    ) => Promise<{
      data: string[] | null;
      error: { message: string; code?: string } | null;
    }>;
  };

  // Sincronizar los metadatos en la base de datos.
  const {
    data: removedPaths,
    error: syncError,
  } = await rpcClient.rpc("sync_product_images", {
    p_product_id: productId,
    p_images: rpcImages,
  });

  if (syncError) {
    console.error(
      "Error al sincronizar fotografías:",
      syncError
    );

    return {
      success: false,
      message:
        "No fue posible actualizar la galería. Tus fotografías anteriores se conservaron.",
    };
  }

  // Eliminar de Storage únicamente después de sincronizar
  // correctamente los metadatos.
  if (removedPaths && removedPaths.length > 0) {
    const { error: storageError } = await client.storage
      .from("product-images")
      .remove(removedPaths);

    if (storageError) {
      console.error(
        "Error al eliminar fotografías de Storage:",
        storageError
      );

      revalidatePath("/products");
      revalidatePath(`/products/${productId}`);
      revalidatePath(`/products/${productId}/edit`);

      return {
        success: true,
        message:
          "La galería se actualizó, pero algunos archivos retirados no pudieron eliminarse de Storage.",
      };
    }
  }

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath(`/products/${productId}/edit`);

  return {
    success: true,
    message: "Galería de fotografías actualizada correctamente.",
  };
}
