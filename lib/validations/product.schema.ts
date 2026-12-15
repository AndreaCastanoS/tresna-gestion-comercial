
import * as z from "zod";

/**
 * Valida precios recibidos desde formularios HTML.
 *
 * Se reciben como strings para evitar conversiones
 * accidentales de campos vacíos a cero.
 *
 * Formato permitido: 25000 o 25000.50
 */
const priceSchema = z
  .string()
  .trim()
  .min(1, "El precio es obligatorio.")
  .regex(
    /^\d{1,12}(?:\.\d{1,2})?$/,
    "Ingresa un precio válido con máximo 2 decimales."
  )
  .transform((value) => Number(value));

/**
 * Esquema principal para crear y actualizar productos.
 */
export const productSchema = z.object({
  reference: z
    .string()
    .trim()
    .min(1, "La referencia es obligatoria.")
    .max(60, "La referencia no puede superar 60 caracteres.")
    .transform((value) => value.toUpperCase()),

  description: z
    .string()
    .trim()
    .min(1, "La descripción es obligatoria.")
    .max(250, "La descripción no puede superar 250 caracteres."),

  unit: z
    .string()
    .trim()
    .min(1, "La unidad de medida es obligatoria.")
    .max(30, "La unidad de medida no puede superar 30 caracteres.")
    .default("unidad"),

  purchasePrice: priceSchema,

  salePrice: priceSchema,
});

/**
 * Tipo de los valores que recibe el formulario.
 */
export type ProductFormInput = z.input<typeof productSchema>;

/**
 * Tipo de los datos después de validarlos y transformarlos.
 */
export type ProductFormData = z.output<typeof productSchema>;
