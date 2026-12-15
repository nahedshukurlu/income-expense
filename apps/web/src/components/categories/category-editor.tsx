'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  AVATAR_EMOJIS,
  CATEGORY_COLORS,
  CATEGORY_NAME_MAX_LENGTH,
  type Category,
  type TransactionType,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { getT, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Validation messages are looked up when shown, in the current language. */
const vt = () => getT().categories.validation;
const editorSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: () => vt().nameRequired })
    .max(CATEGORY_NAME_MAX_LENGTH, { error: () => vt().nameTooLong }),
  avatar: z.string().min(1, { error: () => vt().avatarRequired }),
  color: z.string().regex(/^#[0-9A-F]{6}$/i, { error: () => vt().colorRequired }),
  isEssential: z.boolean(),
});
export type CategoryEditorValues = z.infer<typeof editorSchema>;

/** Name, essential flag (expense), avatar and color of a category; used by the
 * Kateqoriyalar screen and by the add sheet ("+ Yeni" in the category picker). */
export function CategoryEditor({
  category,
  type,
  saving,
  onSubmit,
}: {
  category: Category | null;
  type: TransactionType;
  saving: boolean;
  onSubmit: (body: CategoryEditorValues) => void;
}) {
  const i18n = useT();
  const t = i18n.categories;
  const form = useForm<CategoryEditorValues>({
    resolver: zodResolver(editorSchema),
    defaultValues: {
      name: category?.name ?? '',
      avatar: category?.avatar ?? AVATAR_EMOJIS[0],
      color: category?.color ?? CATEGORY_COLORS[0],
      isEssential: category?.isEssential ?? false,
    },
  });
  const { errors } = form.formState;
  const [name, avatar, color] = useWatch({
    control: form.control,
    name: ['name', 'avatar', 'color'],
  });

  return (
    <form
      onSubmit={(event) => {
        // In the add sheet this form sits (via a portal) inside the expense form; React
        // would pass the submit on to it, so it stops here.
        event.stopPropagation();
        void form.handleSubmit((values) =>
          onSubmit(type === 'INCOME' ? { ...values, isEssential: false } : values),
        )(event);
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-3" aria-label={t.preview}>
          <CategoryAvatar avatar={avatar} color={color} size="lg" />
          <span className="truncate text-lg font-semibold">
            {name || (type === 'INCOME' ? t.incomeNamePlaceholder : t.namePlaceholder)}
          </span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="category-name">{t.name}</Label>
          <Input
            id="category-name"
            maxLength={CATEGORY_NAME_MAX_LENGTH}
            placeholder={type === 'INCOME' ? t.incomeNamePlaceholder : t.namePlaceholder}
            className="h-11"
            aria-invalid={!!errors.name}
            {...form.register('name')}
          />
          {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
        </div>

        {type === 'EXPENSE' && (
          <Controller
            control={form.control}
            name="isEssential"
            render={({ field }) => (
              <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="category-essential" className="text-sm font-medium">
                    {t.essential}
                  </Label>
                  <p id="category-essential-hint" className="text-xs text-muted-foreground">
                    {t.essentialHint}
                  </p>
                </div>
                <Switch
                  id="category-essential"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-describedby="category-essential-hint"
                  className="mt-1"
                />
              </div>
            )}
          />
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.avatar}</legend>
          <Controller
            control={form.control}
            name="avatar"
            render={({ field }) => (
              <div className="grid grid-cols-7 gap-1 sm:grid-cols-9">
                {AVATAR_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={field.value === emoji}
                    aria-label={emoji}
                    onClick={() => field.onChange(emoji)}
                    className={cn(
                      'flex aspect-square min-h-11 items-center justify-center rounded-lg text-2xl transition-colors',
                      field.value === emoji ? 'bg-accent ring-2 ring-primary' : 'hover:bg-muted',
                    )}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          />
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.color}</legend>
          <Controller
            control={form.control}
            name="color"
            render={({ field }) => (
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={field.value.toUpperCase() === c}
                    aria-label={t.colorNames[c] ?? c}
                    onClick={() => field.onChange(c)}
                    className={cn(
                      'flex aspect-square min-h-11 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition',
                      field.value.toUpperCase() === c && 'ring-2 ring-foreground',
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            )}
          />
        </fieldset>
      </div>
      <div className="pb-safe border-t bg-popover p-4">
        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={saving}>
          {saving ? i18n.common.saving : i18n.common.save}
        </Button>
      </div>
    </form>
  );
}
