"use client";

// Small pieces the materials screens (and the price list) share.
import { Package } from "lucide-react";
import { cn } from "@grid/ui";

/** A material as the browser gets it (MaterialRow from the service). */
export interface MaterialJson {
  id: string;
  name: string;
  itemType: string | null;
  brandId: string | null;
  brand: string | null;
  familyId: string | null;
  family: string | null;
  model: string | null;
  finish: string | null;
  size: string | null;
  link: string | null;
  trade: string;
  photoFileId: string | null;
  swatch: string | null;
  notes: string | null;
  categoryId: string | null;
  /** "Cable › TPS". */
  category: string | null;
  /** Per unit, ex tax. Null when there's none or it isn't shown to this person. */
  cost: number | null;
  unit: string;
  supplierId: string | null;
  supplier: string | null;
  barcode: string | null;
  removed: boolean;
  /** One of the signed-in person's own Favourites (lists and the material page). */
  favourite?: boolean;
}

/** A category as the browser gets it (CategoryRow). */
export interface CategoryJson {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
  materials: number;
}

export { formatCost } from "../words";

/** A brand as the browser gets it (BrandRow from the service). */
export interface BrandJson {
  id: string;
  name: string;
  logoUrl: string | null;
  website: string | null;
  supportUrl: string | null;
  supportPhone: string | null;
  supportEmail: string | null;
  notes: string | null;
  materials: number;
}

export const photoUrl = (fileId: string, variant: "thumb" | "display" | "original" = "display") => `/api/files/${fileId}?v=${variant}`;

/** Sends a photo to /api/files; returns its id. */
export async function uploadPhoto(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/files", { method: "POST", body: form, credentials: "same-origin" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.id) throw new Error(body?.error?.message ?? "Couldn't upload the photo");
  return body.id as string;
}

/** A brand's logo in the row's square tile, or its initials (Settings › Brands, the brand card). */
export function BrandLogo({ brand, className }: { brand: { name: string; logoUrl: string | null }; className?: string }) {
  const box = cn("flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md", className);
  // A logo sits on white, the way makers draw them.
  if (brand.logoUrl) return <img src={brand.logoUrl} alt="" aria-hidden className={cn(box, "bg-white object-contain p-0.5")} />;
  const initials = brand.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
  return (
    <span aria-hidden className={cn(box, "bg-accent text-sm font-bold text-accent-foreground")}>
      {initials || "?"}
    </span>
  );
}

/** The material's picture: its photo, its colour swatch, or a plain box. */
export function MaterialPicture({ material, className }: { material: Pick<MaterialJson, "photoFileId" | "swatch">; className?: string }) {
  const box = cn("flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted", className);
  if (material.photoFileId) return <img src={photoUrl(material.photoFileId, "thumb")} alt="" className={cn(box, "object-cover")} />;
  // A colour picked by the business: shown as is, not a theme colour.
  if (material.swatch) return <span aria-hidden className={box} style={{ backgroundColor: material.swatch }} />;
  return (
    <span aria-hidden className={box}>
      <Package className="size-5 text-muted-foreground" />
    </span>
  );
}
