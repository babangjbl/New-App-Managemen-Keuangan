import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getOrCreateUser,
  updateUserGoogleSync,
  updateUserProfile,
} from './src/db/users.ts';
import {
  createCategoryRecord,
  createPaymentMethodRecord,
  createTransactionRecord,
  createTransactionRecordsBulk,
  deleteCategoryRecord,
  deletePaymentMethodRecord,
  deleteTransactionRecord,
  ensureUserSeeded,
  getUserFinanceData,
  resetUserFinanceData,
  updateTransactionRecord,
} from './src/db/finance.ts';
import type { CategoryItem, PaymentMethodItem, Transaction } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '5mb' }));

async function resolveDbUser(req: AuthRequest) {
  const decoded = req.user;
  if (!decoded?.uid) {
    throw new Error('Missing authenticated user identity.');
  }
  return await getOrCreateUser(
    decoded.uid,
    decoded.email || `${decoded.uid}@user.local`,
    decoded.name,
    decoded.picture
  );
}

app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    await ensureUserSeeded(dbUser.id, dbUser.isSeeded);
    const financeData = await getUserFinanceData(dbUser.id);

    res.json({
      user: {
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        avatarUrl: dbUser.avatarUrl,
      },
      googleSync: {
        spreadsheetId: dbUser.spreadsheetId || null,
        spreadsheetTitle: dbUser.spreadsheetTitle || null,
        spreadsheetUrl: dbUser.spreadsheetUrl || null,
        lastSyncTime: dbUser.lastSyncTime || null,
      },
      ...financeData,
    });
  } catch (error: any) {
    console.error('Failed to bootstrap app data:', error);
    res.status(500).json({ error: error.message || 'Failed to load data' });
  }
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
    const role = typeof req.body?.role === 'string' ? req.body.role.trim() : undefined;

    if (name !== undefined && name.length === 0) {
      return res.status(400).json({ error: 'Name cannot be empty.' });
    }

    const updated = await updateUserProfile(dbUser.id, { name, role });
    res.json({
      name: updated.name,
      role: updated.role,
      email: updated.email,
      avatarUrl: updated.avatarUrl,
    });
  } catch (error: any) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: error.message || 'Failed to update profile' });
  }
});

app.patch('/api/google-sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const updated = await updateUserGoogleSync(dbUser.id, {
      spreadsheetId: req.body?.spreadsheetId,
      spreadsheetTitle: req.body?.spreadsheetTitle,
      spreadsheetUrl: req.body?.spreadsheetUrl,
      lastSyncTime: req.body?.lastSyncTime,
    });
    res.json({
      spreadsheetId: updated.spreadsheetId || null,
      spreadsheetTitle: updated.spreadsheetTitle || null,
      spreadsheetUrl: updated.spreadsheetUrl || null,
      lastSyncTime: updated.lastSyncTime || null,
    });
  } catch (error: any) {
    console.error('Failed to update google sync metadata:', error);
    res.status(500).json({ error: error.message || 'Failed to update sync status' });
  }
});

app.post('/api/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const body = req.body as Partial<Transaction>;
    if (
      !body ||
      (body.type !== 'income' && body.type !== 'expense') ||
      typeof body.date !== 'string' ||
      typeof body.category !== 'string' ||
      typeof body.description !== 'string' ||
      typeof body.paymentMethod !== 'string' ||
      typeof body.amount !== 'number' ||
      isNaN(body.amount) ||
      body.amount <= 0
    ) {
      return res.status(400).json({ error: 'Invalid transaction payload.' });
    }

    const newTx: Transaction = {
      id:
        typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: body.type,
      date: body.date.trim(),
      category: body.category.trim(),
      description: body.description.trim(),
      paymentMethod: body.paymentMethod.trim(),
      amount: body.amount,
      notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
    };

    const created = await createTransactionRecord(dbUser.id, newTx);
    res.status(201).json(created);
  } catch (error: any) {
    console.error('Failed to create transaction:', error);
    res.status(500).json({ error: error.message || 'Failed to create transaction' });
  }
});

app.post('/api/transactions/bulk', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const items = Array.isArray(req.body?.transactions)
      ? (req.body.transactions as Partial<Transaction>[])
      : [];

    const validItems: Transaction[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (
        item &&
        (item.type === 'income' || item.type === 'expense') &&
        typeof item.date === 'string' &&
        typeof item.category === 'string' &&
        typeof item.description === 'string' &&
        typeof item.paymentMethod === 'string' &&
        typeof item.amount === 'number' &&
        !isNaN(item.amount) &&
        item.amount > 0
      ) {
        validItems.push({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim()
              : `tx-imp-${Date.now()}-${i}`,
          type: item.type,
          date: item.date.trim(),
          category: item.category.trim(),
          description: item.description.trim(),
          paymentMethod: item.paymentMethod.trim(),
          amount: item.amount,
          notes: typeof item.notes === 'string' ? item.notes.trim() : undefined,
        });
      }
    }

    if (validItems.length === 0) {
      return res.status(400).json({ error: 'No valid transactions provided.' });
    }

    const created = await createTransactionRecordsBulk(dbUser.id, validItems);
    res.status(201).json({ transactions: created });
  } catch (error: any) {
    console.error('Failed to bulk import transactions:', error);
    res.status(500).json({ error: error.message || 'Failed to import transactions' });
  }
});

app.patch('/api/transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const clientId = String(req.params.id);
    const updates = req.body as Partial<Transaction>;

    if (
      updates.amount !== undefined &&
      (typeof updates.amount !== 'number' || isNaN(updates.amount) || updates.amount <= 0)
    ) {
      return res.status(400).json({ error: 'Invalid transaction amount.' });
    }

    const updated = await updateTransactionRecord(dbUser.id, clientId, updates);
    if (!updated) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    res.json(updated);
  } catch (error: any) {
    console.error('Failed to update transaction:', error);
    res.status(500).json({ error: error.message || 'Failed to update transaction' });
  }
});

app.delete('/api/transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const clientId = String(req.params.id);
    const deleted = await deleteTransactionRecord(dbUser.id, clientId);
    if (!deleted) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to delete transaction:', error);
    res.status(500).json({ error: error.message || 'Failed to delete transaction' });
  }
});

app.post('/api/categories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const body = req.body as Partial<CategoryItem>;
    if (
      !body ||
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      (body.type !== 'income' && body.type !== 'expense') ||
      typeof body.color !== 'string'
    ) {
      return res.status(400).json({ error: 'Invalid category payload.' });
    }

    const newCat: CategoryItem = {
      id:
        typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `cat-${Date.now()}`,
      name: body.name.trim(),
      type: body.type,
      color: body.color,
      iconName: typeof body.iconName === 'string' ? body.iconName : undefined,
      budgetMonthly:
        typeof body.budgetMonthly === 'number' ? body.budgetMonthly : undefined,
    };

    const created = await createCategoryRecord(dbUser.id, newCat);
    res.status(201).json(created);
  } catch (error: any) {
    console.error('Failed to create category:', error);
    res.status(500).json({ error: error.message || 'Failed to create category' });
  }
});

app.delete('/api/categories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const clientId = String(req.params.id);
    const deleted = await deleteCategoryRecord(dbUser.id, clientId);
    if (!deleted) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to delete category:', error);
    res.status(500).json({ error: error.message || 'Failed to delete category' });
  }
});

app.post('/api/payment-methods', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const body = req.body as Partial<PaymentMethodItem>;
    if (
      !body ||
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      !['bank', 'cash', 'ewallet', 'credit'].includes(String(body.type))
    ) {
      return res.status(400).json({ error: 'Invalid payment method payload.' });
    }

    const newMethod: PaymentMethodItem = {
      id:
        typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `pay-${Date.now()}`,
      name: body.name.trim(),
      type: body.type as PaymentMethodItem['type'],
      color: typeof body.color === 'string' ? body.color : undefined,
    };

    const created = await createPaymentMethodRecord(dbUser.id, newMethod);
    res.status(201).json(created);
  } catch (error: any) {
    console.error('Failed to create payment method:', error);
    res.status(500).json({ error: error.message || 'Failed to create payment method' });
  }
});

app.delete('/api/payment-methods/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const clientId = String(req.params.id);
    const deleted = await deletePaymentMethodRecord(dbUser.id, clientId);
    if (!deleted) {
      return res.status(404).json({ error: 'Payment method not found.' });
    }
    res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to delete payment method:', error);
    res.status(500).json({ error: error.message || 'Failed to delete payment method' });
  }
});

app.post('/api/reset', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const data = await resetUserFinanceData(dbUser.id);
    res.json(data);
  } catch (error: any) {
    console.error('Failed to reset data:', error);
    res.status(500).json({ error: error.message || 'Failed to reset data' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
