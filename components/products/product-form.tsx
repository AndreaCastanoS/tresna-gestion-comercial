
"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  createProduct,
  updateProduct,
  saveProductImages,
  type ProductActionState,
  type ProductImageMetadataInput,
} from "@/app/products/actions";

import { createClient } from "@/lib/supabase/client";

const MAX_IMAGES = 5;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const initialState: ProductActionState = {
  success: false,
  message: "",
};

type SelectedProductImage = {
  id: string;
  file: File;
  previewUrl: string;
  isPrimary: boolean;
};

type ExistingProductImage = {
  id: string;
  storagePath: string;
  imageUrl: string;
  altText: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

type EditableProductImage = {
  clientId: string;
  id?: string;
  storagePath?: string;
  imageUrl: string;
  altText: string | null;
  file?: File;
  isPrimary: boolean;
};

type ProductFormProps = {
  mode?: "create" | "edit";
  initialProduct?: {
    id: string;
    reference: string;
    description: string;
    unit: string;
    purchasePrice: number;
    salePrice: number;
    isActive: boolean;
  };
  existingImages?: ExistingProductImage[];
};

type SupportedImageType = ProductImageMetadataInput["contentType"];

function getImageInfo(
  mimeType: string
): { extension: string; contentType: SupportedImageType } | null {
  switch (mimeType) {
    case "image/jpeg":
      return { extension: "jpg", contentType: "image/jpeg" };
    case "image/png":
      return { extension: "png", contentType: "image/png" };
    case "image/webp":
      return { extension: "webp", contentType: "image/webp" };
    default:
      return null;
  }
}

const inputClassName =
  "w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-800 outline-none transition placeholder:text-stone-400 focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;

  return (
    <p className="mt-1 text-xs text-red-600" role="alert">
      {message}
    </p>
  );
}

export default function ProductForm({
  mode = "create",
  initialProduct,
  existingImages = [],
}: ProductFormProps) {
  const isEditing = mode === "edit";
  const router = useRouter();

  const action = isEditing ? updateProduct : createProduct;

  const [state, formAction, pending] = useActionState(
    action,
    initialState
  );

  const [selectedImages, setSelectedImages] = useState<
    SelectedProductImage[]
  >([]);

  const [galleryImages, setGalleryImages] = useState<EditableProductImage[]>(
    () =>
      existingImages.map((image) => ({
        clientId: image.id,
        id: image.id,
        storagePath: image.storagePath,
        imageUrl: image.imageUrl,
        altText: image.altText,
        isPrimary: image.isPrimary,
      }))
  );

  const [imageError, setImageError] = useState<string | null>(null);

  const [uploadMessage, setUploadMessage] = useState<string | null>(
    null
  );

  const [isUploading, setIsUploading] = useState(false);
  const [isSavingGallery, setIsSavingGallery] = useState(false);

  const [hasUploadedPhotos, setHasUploadedPhotos] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedImagesRef = useRef<SelectedProductImage[]>([]);
  const galleryImagesRef = useRef<EditableProductImage[]>([]);

  const productCreated =
    !isEditing && state.success && Boolean(state.productId);

  useEffect(() => {
    selectedImagesRef.current = selectedImages;
  }, [selectedImages]);

  useEffect(() => {
    galleryImagesRef.current = galleryImages;
  }, [galleryImages]);

  /* useEffect(() => {
    if (!isEditing) return;

    setGalleryImages(
      existingImages.map((image) => ({
        clientId: image.id,
        id: image.id,
        storagePath: image.storagePath,
        imageUrl: image.imageUrl,
        altText: image.altText,
        isPrimary: image.isPrimary,
      }))
    );
  }, [existingImages, isEditing]); */

  useEffect(() => {
    return () => {
      selectedImagesRef.current.forEach((image) => {
        URL.revokeObjectURL(image.previewUrl);
      });
      galleryImagesRef.current.forEach((image) => {
        if (image.file) URL.revokeObjectURL(image.imageUrl);
      });
    };
  }, []);

  function handleFiles(fileList: FileList | null) {
    if (!fileList) return;

    setImageError(null);

    if (hasUploadedPhotos) {
      setImageError(
        "Este producto ya tiene fotografías cargadas."
      );
      return;
    }

    const availableSlots = MAX_IMAGES - selectedImages.length;

    if (availableSlots <= 0) {
      setImageError("Puedes seleccionar máximo cinco fotografías.");
      return;
    }

    const candidates = Array.from(fileList);
    const validFiles: File[] = [];
    const errors: string[] = [];

    if (candidates.length > availableSlots) {
      errors.push(
        `Solo puedes agregar ${availableSlots} fotografía(s) más.`
      );
    }

    for (const file of candidates.slice(0, availableSlots)) {
      if (!getImageInfo(file.type)) {
        errors.push(`${file.name}: formato no permitido.`);
        continue;
      }

      if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
        errors.push(`${file.name}: debe pesar máximo 5 MB.`);
        continue;
      }

      validFiles.push(file);
    }

    if (errors.length > 0) {
      setImageError(errors.join(" "));
    }

    const additions: SelectedProductImage[] = validFiles.map(
      (file, index) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        isPrimary: selectedImages.length === 0 && index === 0,
      })
    );

    setSelectedImages((current) => [...current, ...additions]);
  }

  function handleEditFiles(fileList: FileList | null) {
    if (!fileList) return;

    setImageError(null);

    const availableSlots = MAX_IMAGES - galleryImages.length;

    if (availableSlots <= 0) {
      setImageError("Puedes seleccionar máximo cinco fotografías.");
      return;
    }

    const candidates = Array.from(fileList);
    const validFiles: File[] = [];
    const errors: string[] = [];

    if (candidates.length > availableSlots) {
      errors.push(
        `Solo puedes agregar ${availableSlots} fotografía(s) más.`
      );
    }

    for (const file of candidates.slice(0, availableSlots)) {
      if (!getImageInfo(file.type)) {
        errors.push(`${file.name}: formato no permitido.`);
        continue;
      }

      if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
        errors.push(`${file.name}: debe pesar máximo 5 MB.`);
        continue;
      }

      validFiles.push(file);
    }

    if (errors.length > 0) setImageError(errors.join(" "));

    const additions: EditableProductImage[] = validFiles.map(
      (file, index) => ({
        clientId: crypto.randomUUID(),
        imageUrl: URL.createObjectURL(file),
        altText: file.name.slice(0, 255),
        file,
        isPrimary: galleryImages.length === 0 && index === 0,
      })
    );

    setGalleryImages((current) => [...current, ...additions]);
  }

  function removeGalleryImage(clientId: string) {
    setGalleryImages((current) => {
      if (current.length <= 1) {
        setImageError(
          "El producto debe conservar al menos una fotografía."
        );
        return current;
      }

      const imageToRemove = current.find(
        (image) => image.clientId === clientId
      );

      if (!imageToRemove) return current;
      if (imageToRemove.file) URL.revokeObjectURL(imageToRemove.imageUrl);

      const remaining = current.filter(
        (image) => image.clientId !== clientId
      );

      if (!remaining.some((image) => image.isPrimary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }

      return remaining;
    });
  }

  function setGalleryPrimary(clientId: string) {
    setGalleryImages((current) =>
      current.map((image) => ({
        ...image,
        isPrimary: image.clientId === clientId,
      }))
    );
  }

  function moveGalleryImage(clientId: string, direction: -1 | 1) {
    setGalleryImages((current) => {
      const currentIndex = current.findIndex(
        (image) => image.clientId === clientId
      );
      const newIndex = currentIndex + direction;

      if (
        currentIndex < 0 ||
        newIndex < 0 ||
        newIndex >= current.length
      ) {
        return current;
      }

      const reordered = [...current];
      [reordered[currentIndex], reordered[newIndex]] = [
        reordered[newIndex],
        reordered[currentIndex],
      ];

      return reordered;
    });
  }

  async function saveEditedGallery() {
    if (!initialProduct?.id || isSavingGallery || isUploading) return;

    if (galleryImages.length === 0) {
      setImageError("El producto debe tener al menos una fotografía.");
      return;
    }

    if (!galleryImages.some((image) => image.isPrimary)) {
      setImageError("Selecciona una fotografía principal.");
      return;
    }

    setIsSavingGallery(true);
    setIsUploading(true);
    setImageError(null);
    setUploadMessage("Guardando fotografías...");

    const supabase = createClient();
    const uploadedPaths: string[] = [];

    try {
      const imageMetadata: ProductImageMetadataInput[] = [];

      for (const [index, image] of galleryImages.entries()) {
        let storagePath = image.storagePath;

        if (image.file) {
          const imageInfo = getImageInfo(image.file.type);

          if (!imageInfo) {
            throw new Error(
              `El formato de ${image.file.name} no está permitido.`
            );
          }

          storagePath =
            `${initialProduct.id}/${crypto.randomUUID()}.${imageInfo.extension}`;

          const { error: uploadError } = await supabase.storage
            .from("product-images")
            .upload(storagePath, image.file, {
              cacheControl: "3600",
              contentType: imageInfo.contentType,
              upsert: false,
            });

          if (uploadError) {
            throw new Error(
              `No se pudo subir ${image.file.name}: ${uploadError.message}`
            );
          }

          uploadedPaths.push(storagePath);
        }

        if (!storagePath) {
          throw new Error("No se encontró la ruta de una fotografía.");
        }

        imageMetadata.push({
          ...(image.id ? { id: image.id } : {}),
          storagePath,
          altText: image.altText ?? "",
          isPrimary: image.isPrimary,
          sortOrder: index,
          ...(image.file
            ? {
                contentType: getImageInfo(image.file.type)!.contentType,
                fileSize: image.file.size,
              }
            : {}),
        });
      }

      const result = await saveProductImages(
        initialProduct.id,
        imageMetadata
      );

      if (!result.success) throw new Error(result.message);

      setUploadMessage("Fotografías actualizadas correctamente.");
      setImageError(null);
      router.refresh();
    } catch (error) {
      if (uploadedPaths.length > 0) {
        const { error: cleanupError } = await supabase.storage
          .from("product-images")
          .remove(uploadedPaths);

        if (cleanupError) {
          console.error(
            "No fue posible limpiar algunos archivos temporales:",
            cleanupError.message
          );
        }
      }

      setUploadMessage(
        error instanceof Error
          ? error.message
          : "No fue posible guardar las fotografías."
      );
    } finally {
      setIsUploading(false);
      setIsSavingGallery(false);
    }
  }

  function removeImage(imageId: string) {
    const imageToRemove = selectedImages.find(
      (image) => image.id === imageId
    );

    if (!imageToRemove) return;

    URL.revokeObjectURL(imageToRemove.previewUrl);

    setSelectedImages((current) => {
      const remaining = current.filter(
        (image) => image.id !== imageId
      );

      if (
        remaining.length > 0 &&
        !remaining.some((image) => image.isPrimary)
      ) {
        remaining[0] = {
          ...remaining[0],
          isPrimary: true,
        };
      }

      return remaining;
    });
  }

  function setPrimaryImage(imageId: string) {
    setSelectedImages((current) =>
      current.map((image) => ({
        ...image,
        isPrimary: image.id === imageId,
      }))
    );
  }

  function moveImage(imageId: string, direction: -1 | 1) {
    setSelectedImages((current) => {
      const currentIndex = current.findIndex(
        (image) => image.id === imageId
      );

      const newIndex = currentIndex + direction;

      if (
        currentIndex < 0 ||
        newIndex < 0 ||
        newIndex >= current.length
      ) {
        return current;
      }

      const reordered = [...current];

      [reordered[currentIndex], reordered[newIndex]] = [
        reordered[newIndex],
        reordered[currentIndex],
      ];

      return reordered;
    });
  }

  const uploadSelectedImages = useCallback(
    async (
      productId: string,
      imagesToUpload: SelectedProductImage[]
    ) => {
      if (imagesToUpload.length === 0 || isUploading) return;

      setIsUploading(true);
      setImageError(null);
      setUploadMessage("Subiendo fotografías...");

      const supabase = createClient();
      const uploadedPaths: string[] = [];
      const imageMetadata: ProductImageMetadataInput[] = [];

      try {
        for (const [index, image] of imagesToUpload.entries()) {
          const imageInfo = getImageInfo(image.file.type);

          if (!imageInfo) {
            throw new Error(
              `El formato de ${image.file.name} no está permitido.`
            );
          }

          const storagePath =
            `${productId}/${crypto.randomUUID()}.${imageInfo.extension}`;

          const { error: uploadError } = await supabase.storage
            .from("product-images")
            .upload(storagePath, image.file, {
              cacheControl: "3600",
              contentType: imageInfo.contentType,
              upsert: false,
            });

          if (uploadError) {
            throw new Error(
              `No se pudo subir ${image.file.name}: ${uploadError.message}`
            );
          }

          uploadedPaths.push(storagePath);

          imageMetadata.push({
            storagePath,
            altText: image.file.name.slice(0, 255),
            isPrimary: image.isPrimary,
            sortOrder: index,
            contentType: imageInfo.contentType,
            fileSize: image.file.size,
          });
        }

        const result = await saveProductImages(
          productId,
          imageMetadata
        );

        if (!result.success) {
          throw new Error(result.message);
        }

        setUploadMessage(
          "Producto y fotografías guardados correctamente."
        );

        setHasUploadedPhotos(true);

        imagesToUpload.forEach((image) => {
          URL.revokeObjectURL(image.previewUrl);
        });

        setSelectedImages([]);
      } catch (error) {
        if (uploadedPaths.length > 0) {
          const { error: cleanupError } = await supabase.storage
            .from("product-images")
            .remove(uploadedPaths);

          if (cleanupError) {
            console.error(
              "No fue posible limpiar algunos archivos temporales:",
              cleanupError.message
            );
          }
        }

        setUploadMessage(
          error instanceof Error
            ? error.message
            : "No fue posible cargar las fotografías."
        );
      } finally {
        setIsUploading(false);
      }
    },
    [isUploading]
  );

  const fileInputDisabled = isUploading || hasUploadedPhotos;

  return (
    <div className="space-y-6">
      {state.message && (
        <div
          role={state.success ? "status" : "alert"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            state.success
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {state.message}
        </div>
      )}

      <form
        action={formAction}
        onSubmit={() => {
          setUploadMessage(null);
          setImageError(null);
        }}
        className="space-y-6"
      >
        {isEditing && initialProduct && (
          <input
            type="hidden"
            name="id"
            value={initialProduct.id}
          />
        )}

        {/* INFORMACIÓN GENERAL */}

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-stone-900">
              Información general
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Datos de identificación del producto.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reference"
                className="mb-2 block text-sm font-medium text-stone-700"
              >
                Referencia <span className="text-red-500">*</span>
              </label>

              <input
                id="reference"
                name="reference"
                type="text"
                placeholder="Ej. CAM-001"
                defaultValue={initialProduct?.reference ?? ""}
                maxLength={60}
                required
                disabled={productCreated}
                autoCapitalize="characters"
                aria-invalid={Boolean(state.fieldErrors?.reference)}
                className={inputClassName}
              />

              <FieldError message={state.fieldErrors?.reference} />
            </div>

            <div>
              <label
                htmlFor="unit"
                className="mb-2 block text-sm font-medium text-stone-700"
              >
                Unidad de medida <span className="text-red-500">*</span>
              </label>

              <input
                id="unit"
                name="unit"
                type="text"
                list="product-units"
                defaultValue={initialProduct?.unit ?? "unidad"}
                maxLength={30}
                required
                disabled={productCreated}
                className={inputClassName}
              />

              <datalist id="product-units">
                <option value="unidad" />
                <option value="par" />
                <option value="caja" />
                <option value="paquete" />
                <option value="docena" />
                <option value="kilogramo" />
                <option value="metro" />
              </datalist>

              <FieldError message={state.fieldErrors?.unit} />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="description"
                className="mb-2 block text-sm font-medium text-stone-700"
              >
                Descripción del producto{" "}
                <span className="text-red-500">*</span>
              </label>

              <textarea
                id="description"
                name="description"
                rows={3}
                maxLength={250}
                required
                disabled={productCreated}
                defaultValue={initialProduct?.description ?? ""}
                placeholder="Describe las características del producto..."
                aria-invalid={Boolean(
                  state.fieldErrors?.description
                )}
                className={inputClassName}
              />

              <FieldError message={state.fieldErrors?.description} />
            </div>

            {isEditing && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="isActive"
                  className="mb-2 block text-sm font-medium text-stone-700"
                >
                  Estado del producto
                </label>

                <select
                  id="isActive"
                  name="isActive"
                  defaultValue={
                    initialProduct?.isActive ? "true" : "false"
                  }
                  className={inputClassName}
                >
                  <option value="true">Activo</option>
                  <option value="false">Inactivo</option>
                </select>

                <FieldError message={state.fieldErrors?.isActive} />
              </div>
            )}
          </div>
        </section>

        {/* INFORMACIÓN COMERCIAL */}

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-stone-900">
              Información comercial
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Define los precios de referencia del producto.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label
                htmlFor="purchasePrice"
                className="mb-2 block text-sm font-medium text-stone-700"
              >
                Precio de compra (COP){" "}
                <span className="text-red-500">*</span>
              </label>

              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-stone-400">
                  $
                </span>

                <input
                  id="purchasePrice"
                  name="purchasePrice"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  disabled={productCreated}
                  defaultValue={initialProduct?.purchasePrice ?? ""}
                  placeholder="25000"
                  className={`${inputClassName} pl-9`}
                />
              </div>

              <FieldError
                message={state.fieldErrors?.purchasePrice}
              />
            </div>

            <div>
              <label
                htmlFor="salePrice"
                className="mb-2 block text-sm font-medium text-stone-700"
              >
                Precio de venta (COP){" "}
                <span className="text-red-500">*</span>
              </label>

              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-stone-400">
                  $
                </span>

                <input
                  id="salePrice"
                  name="salePrice"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  disabled={productCreated}
                  defaultValue={initialProduct?.salePrice ?? ""}
                  placeholder="42000"
                  className={`${inputClassName} pl-9`}
                />
              </div>

              <FieldError message={state.fieldErrors?.salePrice} />
            </div>
          </div>
        </section>

        {/* FOTOGRAFÍAS */}

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-stone-900">
              Fotografías del producto
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Puedes agregar hasta cinco imágenes. La fotografía
              principal será la que utilizaremos en el catálogo de Tresna.
            </p>
          </div>

          {isEditing ? (
            <>
              <div className="rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 p-8 text-center transition hover:border-emerald-700">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={isUploading || galleryImages.length >= MAX_IMAGES}
                  className="hidden"
                  onChange={(event) => {
                    handleEditFiles(event.currentTarget.files);
                    event.currentTarget.value = "";
                  }}
                />

                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white">
                  <span className="text-2xl">📷</span>
                </div>

                <p className="mt-4 text-sm font-semibold text-stone-800">
                  Agrega o reemplaza fotografías
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  JPG, PNG o WEBP · Máximo 5 MB por imagen
                </p>

                <button
                  type="button"
                  disabled={isUploading || galleryImages.length >= MAX_IMAGES}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-5 rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                >
                  Seleccionar fotografías
                </button>

                <p className="mt-3 text-xs text-stone-400">
                  {galleryImages.length} de {MAX_IMAGES} fotografías
                </p>
              </div>

              {galleryImages.length > 0 ? (
                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
                  {galleryImages.map((image, index) => (
                    <div key={image.clientId} className="min-w-0 space-y-2">
                      <div className="relative aspect-square overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                        <Image
                          src={image.imageUrl}
                          alt={image.altText ?? "Fotografía del producto"}
                          fill
                          unoptimized
                          sizes="(max-width: 640px) 50vw, 20vw"
                          className="object-cover"
                        />

                        <button
                          type="button"
                          aria-label="Eliminar fotografía"
                          disabled={isUploading || galleryImages.length <= 1}
                          onClick={() => removeGalleryImage(image.clientId)}
                          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-sm text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ×
                        </button>

                        {image.isPrimary && (
                          <span className="absolute bottom-2 left-2 rounded-md bg-emerald-800 px-2 py-1 text-xs font-medium text-white">
                            Principal
                          </span>
                        )}
                      </div>

                      <p className="truncate text-xs text-stone-600">
                        {image.file?.name ?? image.altText ?? "Fotografía guardada"}
                      </p>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveGalleryImage(image.clientId, -1)}
                          disabled={index === 0 || isUploading}
                          aria-label="Mover fotografía a la izquierda"
                          className="rounded border px-2 py-1 text-xs disabled:opacity-30"
                        >
                          ←
                        </button>

                        <button
                          type="button"
                          onClick={() => moveGalleryImage(image.clientId, 1)}
                          disabled={
                            index === galleryImages.length - 1 || isUploading
                          }
                          aria-label="Mover fotografía a la derecha"
                          className="rounded border px-2 py-1 text-xs disabled:opacity-30"
                        >
                          →
                        </button>

                        <button
                          type="button"
                          onClick={() => setGalleryPrimary(image.clientId)}
                          disabled={isUploading}
                          className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-xs font-medium ${
                            image.isPrimary
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                          }`}
                        >
                          {image.isPrimary ? "Principal" : "Elegir"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-stone-500">
                  Este producto todavía no tiene fotografías. Agrega al menos una.
                </p>
              )}

              {imageError && (
                <p className="mt-4 text-sm text-red-600" role="alert">
                  {imageError}
                </p>
              )}

              {uploadMessage && (
                <div
                  role="status"
                  className={`mt-5 rounded-xl border p-4 text-sm ${
                    uploadMessage.includes("correctamente")
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : isUploading
                        ? "border-blue-200 bg-blue-50 text-blue-800"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {isUploading && (
                    <span className="mr-2 inline-block animate-spin">↻</span>
                  )}
                  {uploadMessage}
                </div>
              )}

              <button
                type="button"
                disabled={isUploading || galleryImages.length === 0}
                onClick={() => void saveEditedGallery()}
                className="mt-5 rounded-xl bg-emerald-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingGallery ? "Guardando fotografías..." : "Guardar fotografías"}
              </button>
            </>
          ) : (
            <>
              {!hasUploadedPhotos && (
                <div
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    handleFiles(event.dataTransfer.files);
                  }}
                  className="rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 p-8 text-center transition hover:border-emerald-700"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={fileInputDisabled}
                    className="hidden"
                    onChange={(event) => {
                      handleFiles(event.currentTarget.files);
                      event.currentTarget.value = "";
                    }}
                  />

                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white">
                    <span className="text-2xl">📷</span>
                  </div>

                  <p className="mt-4 text-sm font-semibold text-stone-800">
                    Arrastra las fotografías aquí
                  </p>

                  <p className="mt-1 text-xs text-stone-500">
                    JPG, PNG o WEBP · Máximo 5 MB por imagen
                  </p>

                  <button
                    type="button"
                    disabled={fileInputDisabled}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-5 rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                  >
                    Seleccionar fotografías
                  </button>

                  <p className="mt-3 text-xs text-stone-400">
                    {selectedImages.length} de {MAX_IMAGES} fotografías seleccionadas
                  </p>
                </div>
              )}

              {selectedImages.length > 0 && (
                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
                  {selectedImages.map((image, index) => (
                    <div key={image.id} className="min-w-0 space-y-2">
                      <div className="relative aspect-square overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                        <Image
                          src={image.previewUrl}
                          alt={image.file.name}
                          fill
                          unoptimized
                          sizes="(max-width: 640px) 50vw, 20vw"
                          className="object-cover"
                        />

                        <button
                          type="button"
                          aria-label={`Eliminar ${image.file.name}`}
                          onClick={() => removeImage(image.id)}
                          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-sm text-white hover:bg-red-700"
                        >
                          ×
                        </button>
                      </div>

                      <p className="truncate text-xs text-stone-600">
                        {image.file.name}
                      </p>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveImage(image.id, -1)}
                          disabled={index === 0 || isUploading}
                          aria-label="Mover fotografía a la izquierda"
                          className="rounded border px-2 py-1 text-xs disabled:opacity-30"
                        >
                          ←
                        </button>

                        <button
                          type="button"
                          onClick={() => moveImage(image.id, 1)}
                          disabled={index === selectedImages.length - 1 || isUploading}
                          aria-label="Mover fotografía a la derecha"
                          className="rounded border px-2 py-1 text-xs disabled:opacity-30"
                        >
                          →
                        </button>

                        <button
                          type="button"
                          onClick={() => setPrimaryImage(image.id)}
                          disabled={isUploading}
                          className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-xs font-medium ${
                            image.isPrimary
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                          }`}
                        >
                          {image.isPrimary ? "Principal" : "Elegir"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {imageError && (
                <p className="mt-4 text-sm text-red-600" role="alert">
                  {imageError}
                </p>
              )}

              {uploadMessage && (
                <div
                  role="status"
                  className={`mt-5 rounded-xl border p-4 text-sm ${
                    hasUploadedPhotos
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : isUploading
                        ? "border-blue-200 bg-blue-50 text-blue-800"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {isUploading && (
                    <span className="mr-2 inline-block animate-spin">↻</span>
                  )}
                  {uploadMessage}
                </div>
              )}

              {productCreated &&
                selectedImages.length > 0 &&
                !hasUploadedPhotos && (
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      if (state.productId) {
                        void uploadSelectedImages(state.productId, selectedImages);
                      }
                    }}
                    className="mt-5 rounded-xl bg-emerald-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {isUploading
                      ? "Subiendo fotografías..."
                      : uploadMessage
                        ? "Reintentar carga de fotografías"
                        : "Subir fotografías"}
                  </button>
                )}

              {hasUploadedPhotos && (
                <p className="mt-4 text-sm text-emerald-700">
                  <span className="mr-2">✓</span>
                  Las fotografías quedaron asociadas al producto.
                </p>
              )}
            </>
          )}</section>

        {/* INFORMACIÓN DE EXISTENCIAS */}

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-900">
            Información sobre existencias
          </p>

          <p className="mt-1 text-sm text-amber-800">
            {isEditing
              ? "Modificar los datos del producto no altera las existencias de bodega."
              : "Crear el producto no registra mercancía en bodega. Las cantidades y fechas de ingreso se registrarán posteriormente desde el módulo de inventario."}
          </p>
        </div>

        {/* BOTONES */}

        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <Link
            href={
              isEditing && initialProduct
                ? `/products/${initialProduct.id}`
                : "/products"
            }
            className="rounded-xl border border-stone-300 bg-white px-6 py-3 text-center text-sm font-medium text-stone-700 transition hover:bg-stone-50"
          >
            Cancelar
          </Link>

          {!productCreated && (
            <button
              type="submit"
              disabled={pending || isUploading}
              className="rounded-xl bg-emerald-950 px-7 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending
                ? isEditing
                  ? "Actualizando producto..."
                  : "Guardando producto..."
                : isEditing
                  ? "Guardar cambios"
                  : "Guardar producto"}
            </button>
          )}

          {productCreated &&
            !hasUploadedPhotos &&
            selectedImages.length > 0 && (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  if (state.productId) {
                    void uploadSelectedImages(
                      state.productId,
                      selectedImages
                    );
                  }
                }}
                className="rounded-xl bg-emerald-950 px-7 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50"
              >
                {isUploading
                  ? "Procesando..."
                  : "Guardar fotografías"}
              </button>
            )}
        </div>
      </form>
    </div>
  );
}
