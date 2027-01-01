'use client'

import { useState } from 'react'
import { Pencil, FolderOpen } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ColorSwatches } from '@/components/ui/color-swatches'
import { AREA_META } from '@/lib/area-colors'
import { PROJECT_COLORS, PROJECT_CATEGORIES } from './task-constants'
import {
  isProjectCategory,
  isProjectStatus,
  type Project,
  type ProjectCategory,
  type ProjectStatus,
} from '@/lib/types/database'

interface ProjectFormProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  project: Project | null
  /** Throws when it could not be saved: the form then stays open. */
  onSave: (name: string, color: string, description: string | null, status: ProjectStatus, category: ProjectCategory) => Promise<void>
}

/** Edits a project. */
export function ProjectForm({ open, onOpenChange, project, onSave }: ProjectFormProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-sm">
        <DialogHeader icon={FolderOpen} tone="tasks">
          <DialogTitle>Edit Project</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        {project && <ProjectFields project={project} onSave={onSave} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ProjectFields({
  project,
  onSave,
  onClose,
}: {
  project: Project
  onSave: ProjectFormProps['onSave']
  onClose: () => void
}) {
  const [name, setName] = useState(project.name)
  const [color, setColor] = useState(project.color)
  const [description, setDescription] = useState(project.description ?? '')
  const [status, setStatus] = useState<ProjectStatus>(project.status)
  const [category, setCategory] = useState<ProjectCategory>(project.category ?? 'default')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await onSave(name.trim(), color, description.trim() || null, status, category)
      onClose()
    } catch (error) {
      console.error('[projects] update failed:', error)
      toast.error('Could not save the project. Please try again.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="pf-name">Name</Label>
        <Input
          id="pf-name"
          placeholder="Project name"
          icon={<Pencil aria-hidden="true" />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
        />
      </div>

      <div className="space-y-2">
        <Label>Category</Label>
        <Select
          value={category}
          onValueChange={(value) => {
            if (isProjectCategory(value)) setCategory(value)
          }}
        >
          <SelectTrigger>
            <SelectValue>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: AREA_META[category].color }} />
              {AREA_META[category].label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PROJECT_CATEGORIES.map((cat) => (
              <SelectItem key={cat.value} value={cat.value}>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  {cat.label}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Color</Label>
        <ColorSwatches colors={PROJECT_COLORS} value={color} onChange={setColor} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="pf-desc">Description</Label>
        <Textarea
          id="pf-desc"
          placeholder="Optional description…"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label>Status</Label>
        <Select
          value={status}
          onValueChange={(value) => {
            if (isProjectStatus(value)) setStatus(value)
          }}
        >
          <SelectTrigger>
            <SelectValue className="capitalize" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Update'}
        </Button>
      </DialogFooter>
    </form>
  )
}
