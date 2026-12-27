'use client';

import { createContext, useContext, useState } from 'react';

interface AdminFilter {
  search: string;
  page: number;
}

const AdminFilterContext = createContext<{
  filter: AdminFilter;
  setFilter: (filter: AdminFilter) => void;
} | null>(null);

/**
 * Lives in the admin layout, so going back from a user returns to the same search and page.
 * Not in the URL: a search is usually somebody's name or email, and URLs reach analytics.
 */
export function AdminFilterProvider({ children }: { children: React.ReactNode }) {
  const [filter, setFilter] = useState<AdminFilter>({ search: '', page: 1 });
  return <AdminFilterContext value={{ filter, setFilter }}>{children}</AdminFilterContext>;
}

export function useAdminFilter() {
  const value = useContext(AdminFilterContext);
  if (!value) throw new Error('useAdminFilter outside AdminFilterProvider');
  return value;
}
