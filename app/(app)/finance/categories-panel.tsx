"use client";

import { useState } from "react";
import { ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import type { Category } from "@/lib/types/database";

const MAX_CATEGORIES = 10;

type CategoryType = "income" | "expense";

/** Budget tab → Categories: add, rename and delete income and expense categories. */
export function CategoriesPanel({
  categories,
  onCreate,
  onRename,
  onDelete,
  onBack,
}: {
  categories: readonly Category[];
  onCreate: (name: string, type: CategoryType) => Promise<Category | null>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onBack: () => void;
}) {
  const [adding, setAdding] = useState<CategoryType | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  // Each call reports its own failure, so success is only said when it is true.
  async function add(type: CategoryType) {
    if (!newName.trim()) return;
    if (!(await onCreate(newName.trim(), type))) return;
    setAdding(null);
    setNewName("");
    toast.success("Category added");
  }

  async function rename() {
    if (!editing?.name.trim()) return;
    if (!(await onRename(editing.id, editing.name.trim()))) return;
    setEditing(null);
    toast.success("Category renamed");
  }

  async function remove(category: Category) {
    if (await onDelete(category.id)) toast.success("Category moved to the recycle bin");
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" className="-ml-3 gap-1" onClick={onBack}>
        <ChevronLeft aria-hidden="true" /> Budgets
      </Button>
      <h2 className="text-h2 font-semibold">Categories</h2>
      {(["expense", "income"] as const).map((type) => {
        const ofType = categories.filter((category) => category.type === type);
        const atLimit = ofType.length >= MAX_CATEGORIES;
        return (
          <Card key={type}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm capitalize">{type} categories</CardTitle>
                {!atLimit && adding !== type && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-xs"
                    onClick={() => {
                      setAdding(type);
                      setNewName("");
                      setEditing(null);
                    }}
                  >
                    <Plus aria-hidden="true" /> Add
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {ofType.length === 0 && adding !== type && (
                <p className="text-sm text-muted-foreground">No categories yet.</p>
              )}
              {ofType.map((category) =>
                editing?.id === category.id ? (
                  <NameRow
                    key={category.id}
                    label={`New name for ${category.name}`}
                    value={editing.name}
                    onChange={(name) => setEditing({ id: category.id, name })}
                    submitLabel="Save"
                    onSubmit={() => void rename()}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <div key={category.id} className="flex items-center gap-2 py-0.5">
                    <span className="flex-1 text-sm">{category.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Rename ${category.name}`}
                      onClick={() => {
                        setEditing({ id: category.id, name: category.name });
                        setAdding(null);
                      }}
                    >
                      <Pencil className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${category.name}`}
                      onClick={() => setDeleting(category)}
                    >
                      <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                    </Button>
                  </div>
                ),
              )}
              {adding === type && (
                <NameRow
                  label="Category name"
                  value={newName}
                  onChange={setNewName}
                  submitLabel="Add"
                  onSubmit={() => void add(type)}
                  onCancel={() => setAdding(null)}
                />
              )}
              {atLimit && (
                <p className="pt-1 text-xs text-muted-foreground">
                  Limit of {MAX_CATEGORIES} reached.
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete category?"
        description={`"${deleting?.name ?? ""}" will move to the recycle bin and can be restored. Existing transactions keep their label.`}
        onConfirm={() => {
          if (deleting) void remove(deleting);
        }}
      />
    </div>
  );
}

function NameRow({
  label,
  value,
  onChange,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  submitLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Input
        className="h-11 flex-1 text-sm"
        aria-label={label}
        placeholder="Category name"
        maxLength={100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        autoFocus
      />
      <Button type="submit" size="sm" className="shrink-0 text-xs" disabled={!value.trim()}>
        {submitLabel}
      </Button>
      <Button type="button" size="sm" variant="ghost" className="shrink-0 text-xs" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
