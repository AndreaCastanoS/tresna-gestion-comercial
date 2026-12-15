"use client";

import { useState } from "react";
import Image from "next/image";

type ProductImage = {
  id: string;
  imageUrl: string;
  altText: string | null;
  isPrimary: boolean;
};

type ProductGalleryProps = {
  images: ProductImage[];
  productName: string;
};

export default function ProductGallery({
  images,
  productName,
}: ProductGalleryProps) {
  const [activeImage, setActiveImage] = useState(0);

  if (images.length === 0) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-2xl border border-stone-200 bg-stone-100">
        <div className="text-center">
          <span className="text-5xl">📦</span>
          <p className="mt-3 text-sm text-stone-500">
            Este producto no tiene fotografías.
          </p>
        </div>
      </div>
    );
  }

  const selectedImage = images[activeImage];

  return (
    <div className="space-y-4">
      <div className="relative aspect-square overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <Image
          src={selectedImage.imageUrl}
          alt={selectedImage.altText || productName}
          fill
          unoptimized
          priority
          sizes="(max-width: 768px) 100vw, 50vw"
          className="object-contain p-3"
        />

        {selectedImage.isPrimary && (
          <span className="absolute left-4 top-4 rounded-full bg-emerald-950 px-3 py-1 text-xs font-semibold text-white">
            Fotografía principal
          </span>
        )}
      </div>

      {images.length > 1 && (
        <div className="grid grid-cols-5 gap-3">
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              onClick={() => setActiveImage(index)}
              aria-label={`Ver fotografía ${index + 1}`}
              aria-pressed={activeImage === index}
              className={`relative aspect-square overflow-hidden rounded-xl border-2 bg-white transition ${
                activeImage === index
                  ? "border-emerald-800"
                  : "border-stone-200 hover:border-stone-400"
              }`}
            >
              <Image
                src={image.imageUrl}
                alt={image.altText || productName}
                fill
                unoptimized
                sizes="100px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}