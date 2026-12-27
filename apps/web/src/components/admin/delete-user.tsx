'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import type { AdminDeleteUserBody, AdminUserDetail } from '@expense/shared';
import { FormError } from '@/components/auth/fields';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';

/** Permanent deletion of a user's account, confirmed by typing their email. */
export function DeleteUser({ user }: { user: AdminUserDetail }) {
  const t = useT();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const matches = email.trim().toLowerCase() === user.email;

  const remove = useMutation({
    mutationFn: (body: AdminDeleteUserBody) =>
      api(`/admin/users/${user.id}`, { method: 'DELETE', body }),
    onSuccess: () => {
      toast.success(t.admin.userDeleted);
      router.replace('/admin');
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  const onOpenChange = (next: boolean) => {
    if (remove.isPending) return;
    setOpen(next);
    setEmail('');
    remove.reset();
  };

  return (
    <section className="rounded-2xl border border-destructive/40 p-4">
      <p className="text-muted-foreground">{t.admin.deleteUserHint}</p>
      <Button variant="destructive" className="mt-3 min-h-11" onClick={() => onOpenChange(true)}>
        <Trash2 className="size-4" aria-hidden />
        {t.admin.deleteUser}
      </Button>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        {/* Rendered outside <main>, so it needs its own ph-no-capture (see app/admin/layout.tsx). */}
        <AlertDialogContent className="ph-no-capture">
          <form
            className="grid min-w-0 gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches && !remove.isPending) remove.mutate({ email });
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{t.admin.deleteUserTitle}</AlertDialogTitle>
              <AlertDialogDescription className="min-w-0 [overflow-wrap:anywhere]">
                {t.admin.deleteUserText(user.name, user.email)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-2">
              <Label htmlFor="delete-user-email">{t.admin.deleteUserEmail}</Label>
              <Input
                id="delete-user-email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <FormError message={remove.isError ? errorMessage(remove.error) : null} />
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-11" disabled={remove.isPending}>
                {t.common.cancel}
              </AlertDialogCancel>
              <Button
                type="submit"
                variant="destructive"
                className="min-h-11"
                disabled={!matches || remove.isPending}
              >
                {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {t.admin.deleteUserConfirm}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
