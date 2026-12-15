import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Category, CreateCategoryBody } from '@expense/shared';
import { api, errorMessage } from './api';
import { useT } from './i18n';
import { qk } from './queries';

/** Creates a category (Kateqoriyalar screen and the add sheet's "+ Yeni" button). */
export function useCreateCategory() {
  const t = useT().categories;
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCategoryBody) =>
      api<Category>('/categories', { method: 'POST', body }),
    onSuccess: (created) => {
      // Available in the pickers right away, before the refetch completes.
      qc.setQueryData<Category[]>(qk.categories, (list) => (list ? [...list, created] : list));
      toast.success(t.created);
    },
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.categories }),
  });
}
