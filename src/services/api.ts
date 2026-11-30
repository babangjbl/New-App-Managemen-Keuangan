import { getFirebaseIdToken } from '../lib/firebase';
import type {
  CategoryItem,
  PaymentMethodItem,
  Transaction,
} from '../types';

async function authFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = await getFirebaseIdToken();
  if (!token) {
    throw new Error('Sesi autentikasi berakhir. Silakan masuk kembali.');
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Permintaan gagal (status ${res.status})`);
  }

  return (await res.json()) as T;
}

export interface BootstrapResponse {
  user: {
    uid: string;
    email: string;
    name: string;
    role: string;
    avatarUrl?: string | null;
  };
  googleSync: {
    spreadsheetId: string | null;
    spreadsheetTitle: string | null;
    spreadsheetUrl: string | null;
    lastSyncTime: string | null;
  };
  transactions: Transaction[];
  categories: CategoryItem[];
  paymentMethods: PaymentMethodItem[];
}

export const apiBootstrap = () => authFetch<BootstrapResponse>('/api/bootstrap');

export const apiUpdateProfile = (updates: { name?: string; role?: string }) =>
  authFetch<{ name: string; role: string; email: string; avatarUrl?: string | null }>(
    '/api/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );

export const apiUpdateGoogleSync = (updates: {
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  spreadsheetUrl?: string | null;
  lastSyncTime?: string | null;
}) =>
  authFetch<{
    spreadsheetId: string | null;
    spreadsheetTitle: string | null;
    spreadsheetUrl: string | null;
    lastSyncTime: string | null;
  }>('/api/google-sync', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });

export const apiCreateTransaction = (tx: Omit<Transaction, 'id'> & { id?: string }) =>
  authFetch<Transaction>('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(tx),
  });

export const apiBulkImportTransactions = (transactions: Transaction[]) =>
  authFetch<{ transactions: Transaction[] }>('/api/transactions/bulk', {
    method: 'POST',
    body: JSON.stringify({ transactions }),
  });

export const apiUpdateTransaction = (id: string, updates: Partial<Transaction>) =>
  authFetch<Transaction>(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });

export const apiDeleteTransaction = (id: string) =>
  authFetch<{ deleted: boolean }>(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const apiCreateCategory = (cat: Omit<CategoryItem, 'id'> & { id?: string }) =>
  authFetch<CategoryItem>('/api/categories', {
    method: 'POST',
    body: JSON.stringify(cat),
  });

export const apiDeleteCategory = (id: string) =>
  authFetch<{ deleted: boolean }>(`/api/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const apiCreatePaymentMethod = (
  method: Omit<PaymentMethodItem, 'id'> & { id?: string }
) =>
  authFetch<PaymentMethodItem>('/api/payment-methods', {
    method: 'POST',
    body: JSON.stringify(method),
  });

export const apiDeletePaymentMethod = (id: string) =>
  authFetch<{ deleted: boolean }>(`/api/payment-methods/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const apiResetData = () =>
  authFetch<{
    transactions: Transaction[];
    categories: CategoryItem[];
    paymentMethods: PaymentMethodItem[];
  }>('/api/reset', {
    method: 'POST',
  });
