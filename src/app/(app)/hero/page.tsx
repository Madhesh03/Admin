"use client";

import * as React from "react";
import {
  Plus,
  Pencil,
  Upload,
  Trash2,
  ArrowUp,
  ArrowDown,
  HelpCircle,
} from "lucide-react";
import {
  createHeroSlide,
  listHeroSlides,
  updateHeroSlide,
  deleteHeroSlide,
  reorderHeroSlides,
  type HeroSlideInput,
} from "@/lib/admin-api";
import type { HeroSlide } from "@/lib/types";
import { uploadHeroImage } from "@/lib/media-upload";
import { preferStableSrc } from "@/lib/utils";
import { useAsync } from "@/lib/use-async";
import { useAuth } from "@/components/auth-provider";
import { RequirePermission } from "@/components/permission-gate";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ToggleField } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Thumb } from "@/components/ui/thumb";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";

/* ──────────────────────────────────────────────────────────────────────────
 * Hero image sizing.
 *
 * The storefront renders slides full-bleed in a fixed ~2.17:1 box (100vw ×
 * 46vw) with `object-fit: cover`, so every image is centre-cropped to that
 * ratio. These rules keep staff uploads from looking broken:
 *   • recommended 2560×1180 (crisp on large screens, matches the box)
 *   • key content inside the centre ~80% "safe zone" (edges get trimmed)
 * Validation is client-side (below) — the backend stores whatever it's given.
 * ────────────────────────────────────────────────────────────────────────── */
const HERO = {
  recommendedWidth: 2560,
  recommendedHeight: 1180,
  recommendedRatio: 2560 / 1180, // ≈ 2.17 — the storefront box ratio
  // The brand's standard hero exports are 1536×762 (~2.02) and 1672×941 (~1.78),
  // so the floor and ratio band must accept those — don't set them stricter than
  // the images staff actually produce.
  minWidth: 1400,
  minHeight: 600,
  // cover handles mild deviation fine; flag anything outside this band.
  ratioWarnLow: 1.7,
  ratioWarnHigh: 2.4,
  // below this an image is too tall/square — cover would crop it savagely.
  ratioHardLow: 1.5,
};

type SizeCheck = { level: "ok" | "warn" | "error"; message: string };

function checkHeroImage(width: number, height: number): SizeCheck {
  const ratio = width / height;
  if (width < HERO.minWidth || height < HERO.minHeight) {
    return {
      level: "error",
      message: `Image is too small (${width}×${height}). Upload at least ${HERO.minWidth}×${HERO.minHeight} — recommended ${HERO.recommendedWidth}×${HERO.recommendedHeight}.`,
    };
  }
  if (ratio < HERO.ratioHardLow) {
    return {
      level: "error",
      message: `This image is too tall (${width}×${height}). The hero is a wide banner — use a landscape image near ${HERO.recommendedWidth}×${HERO.recommendedHeight}.`,
    };
  }
  if (ratio < HERO.ratioWarnLow || ratio > HERO.ratioWarnHigh) {
    return {
      level: "warn",
      message: `This image (${width}×${height}) isn't the ideal shape — the storefront will crop it to a wide banner. For best results use ${HERO.recommendedWidth}×${HERO.recommendedHeight}.`,
    };
  }
  return { level: "ok", message: "" };
}

/** Load an image file and resolve its natural pixel dimensions. */
function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image."));
    };
    img.src = url;
  });
}

function SizingHelp() {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="Hero image sizing tips"
        className="inline-flex items-center text-muted hover:text-ink"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      >
        <HelpCircle className="size-4" />
      </button>
      {open && (
        <div className="absolute left-0 top-6 z-20 w-72 rounded-md border border-line bg-white p-3 text-xs leading-relaxed text-muted shadow-lg">
          <p className="mb-1 font-semibold text-ink">Recommended hero image</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Size: <strong>{HERO.recommendedWidth}×{HERO.recommendedHeight}px</strong> (wide banner, ~2.17:1).
            </li>
            <li>Minimum {HERO.minWidth}px wide, or it looks blurry on large screens.</li>
            <li>
              Keep the logo / text / subject in the centre — the storefront crops the top &amp; bottom edges.
            </li>
            <li>JPG, PNG or WebP.</li>
          </ul>
        </div>
      )}
    </span>
  );
}

export default function HeroPage() {
  return (
    <RequirePermission perm="catalog.view_product">
      <HeroInner />
    </RequirePermission>
  );
}

function HeroInner() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useAsync<HeroSlide[]>(() => listHeroSlides(), []);
  const [editing, setEditing] = React.useState<HeroSlide | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<HeroSlide | null>(null);
  const [reordering, setReordering] = React.useState(false);

  const canEdit = can("catalog.edit_product");
  const slides = data ?? [];

  async function move(index: number, dir: -1 | 1) {
    const next = slides.slice();
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setReordering(true);
    try {
      await reorderHeroSlides(next.map((s) => s.id));
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder");
    } finally {
      setReordering(false);
    }
  }

  async function toggleActive(slide: HeroSlide) {
    try {
      await updateHeroSlide(slide.id, { is_active: !slide.is_active });
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  return (
    <div>
      <PageHeader
        title="Hero Banner"
        description="Slides shown in the homepage hero carousel, in display order. The storefront crops each to a wide banner."
        actions={
          can("catalog.add_product") && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              Add slide
            </Button>
          )
        }
      />
      <Card>
        {loading ? (
          <TableSkeleton rows={4} cols={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : slides.length === 0 ? (
          <EmptyState title="No hero slides yet" description="Add a slide to control the homepage banner." />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th className="w-[45%]">Slide</Th>
                <Th>Links to</Th>
                <Th>Status</Th>
                <Th className="text-right">Order</Th>
                {canEdit && <Th />}
              </tr>
            </THead>
            <TBody>
              {slides.map((s, i) => (
                <Tr key={s.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Thumb
                        src={preferStableSrc(s.image_key, s.image_url)}
                        alt={s.alt_text || "Hero slide"}
                        version={s.updated_at}
                        className="h-10 w-[72px] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{s.caption || s.alt_text || "Untitled slide"}</p>
                        {s.width && s.height ? (
                          <p className="truncate text-xs text-faint">{s.width}×{s.height}</p>
                        ) : null}
                      </div>
                    </div>
                  </Td>
                  <Td className="text-faint">{s.link_url || "/shop"}</Td>
                  <Td>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => canEdit && toggleActive(s)}
                      className={canEdit ? "cursor-pointer" : "cursor-default"}
                    >
                      <Badge className={s.is_active ? "bg-green-100 text-green-700" : "bg-surface text-muted"}>
                        {s.is_active ? "Active" : "Hidden"}
                      </Badge>
                    </button>
                  </Td>
                  <Td className="text-right text-muted">
                    {canEdit ? (
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" disabled={reordering || i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button variant="ghost" size="sm" disabled={reordering || i === slides.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                          <ArrowDown className="size-4" />
                        </Button>
                      </div>
                    ) : (
                      s.sort_order
                    )}
                  </Td>
                  {canEdit && (
                    <Td className="text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                          <Pencil className="size-4" />
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleting(s)} aria-label="Delete slide">
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </Td>
                  )}
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {editing && (
        <HeroSlideDialog
          slide={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      {deleting && (
        <DeleteSlideDialog
          slide={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function HeroSlideDialog({ slide, onClose, onSaved }: { slide: HeroSlide | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<HeroSlideInput>({
    image_key: slide?.image_key ?? "",
    link_url: slide?.link_url ?? "",
    alt_text: slide?.alt_text ?? "",
    caption: slide?.caption ?? "",
    is_active: slide?.is_active ?? true,
  });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // A file chosen but not yet uploaded — held locally with an object-URL preview
  // and its measured dimensions, uploaded only when the slide is saved.
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [pendingSize, setPendingSize] = React.useState<{ width: number; height: number } | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const previewRef = React.useRef<string | null>(null);
  previewRef.current = preview;
  React.useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  function clearPending() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setPendingFile(null);
    setPendingSize(null);
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      return;
    }
    let size: { width: number; height: number };
    try {
      size = await readImageSize(file);
    } catch {
      toast.error("Could not read that image.");
      return;
    }
    const check = checkHeroImage(size.width, size.height);
    if (check.level === "error") {
      // Hard block — a wrong-shaped/low-res slide would render broken.
      toast.error(check.message);
      return;
    }
    if (check.level === "warn") {
      toast.info(check.message);
    }
    if (preview) URL.revokeObjectURL(preview);
    setPendingFile(file);
    setPendingSize(size);
    setPreview(URL.createObjectURL(file));
  }

  async function submit() {
    if (!slide && !pendingFile) {
      setError("Please choose an image for the slide.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data: HeroSlideInput = { ...form };
      if (pendingFile) {
        const image_key = await uploadHeroImage({
          blob: pendingFile,
          fileName: pendingFile.name,
          mime: pendingFile.type,
        });
        data.image_key = image_key;
        if (pendingSize) {
          data.width = pendingSize.width;
          data.height = pendingSize.height;
        }
      }
      if (slide) await updateHeroSlide(slide.id, data);
      else await createHeroSlide(data);
      clearPending();
      toast.success(slide ? "Slide updated" : "Slide added");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const previewSrc = preview
    ? preview
    : preferStableSrc(slide?.image_key, slide?.image_url);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={slide ? "Edit slide" : "New hero slide"}>
        <div className="space-y-4">
          <Field
            label={
              <span className="inline-flex items-center gap-1.5">
                Image <SizingHelp />
              </span>
            }
            hint={`Recommended ${HERO.recommendedWidth}×${HERO.recommendedHeight} — uploaded on save`}
            error={error ?? undefined}
          >
            <div className="flex items-start gap-3">
              <Thumb src={previewSrc} alt={form.alt_text || "Hero slide"} className="h-16 w-[116px] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
                  <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                    <Upload className="size-4" />
                    {pendingFile || slide?.image_key ? "Change image" : "Upload image"}
                  </Button>
                  {pendingFile && (
                    <Button type="button" variant="ghost" size="sm" onClick={clearPending}>
                      Remove
                    </Button>
                  )}
                </div>
                {pendingFile && pendingSize && (
                  <p className="text-xs text-muted">
                    {pendingFile.name} — {pendingSize.width}×{pendingSize.height}, uploads when you {slide ? "save" : "create"}.
                  </p>
                )}
              </div>
            </div>
          </Field>
          <Field label="Caption" hint="Optional — shown as the slide label in this list only">
            <Input value={form.caption ?? ""} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
          </Field>
          <Field label="Alt text" hint="Describes the image for screen readers">
            <Input value={form.alt_text ?? ""} onChange={(e) => setForm({ ...form, alt_text: e.target.value })} />
          </Field>
          <Field label="Links to" hint="Where clicking the slide goes — defaults to /shop">
            <Input placeholder="/shop" value={form.link_url ?? ""} onChange={(e) => setForm({ ...form, link_url: e.target.value })} />
          </Field>
          <ToggleField label="Active" checked={form.is_active ?? true} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={submit}>
              {slide ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DeleteSlideDialog({ slide, onClose, onDeleted }: { slide: HeroSlide; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = React.useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await deleteHeroSlide(slide.id);
      toast.success("Slide deleted");
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Delete slide?">
        <div className="space-y-4">
          <p className="text-sm text-muted">
            This removes the slide from the homepage hero carousel. This can&apos;t be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" loading={busy} onClick={confirm}>
              Delete
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
