import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  categories,
  paymentMethods,
  transactions,
  users,
} from './schema.ts';
import {
  INITIAL_CATEGORIES,
  INITIAL_PAYMENT_METHODS,
  INITIAL_TRANSACTIONS,
} from '../data/initialData.ts';
import type {
  CategoryItem,
  PaymentMethodItem,
  Transaction,
  TransactionType,
} from '../types.ts';

export async function ensureUserSeeded(userId: number, isSeeded: boolean) {
  if (isSeeded) return;
  try {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ isSeeded: users.isSeeded })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (current?.isSeeded) return;

      await tx.insert(categories).values(
        INITIAL_CATEGORIES.map((c) => ({
          clientId: c.id,
          userId,
          name: c.name,
          type: c.type,
          color: c.color,
          iconName: c.iconName || null,
          budgetMonthly: c.budgetMonthly ?? null,
        }))
      );

      await tx.insert(paymentMethods).values(
        INITIAL_PAYMENT_METHODS.map((p) => ({
          clientId: p.id,
          userId,
          name: p.name,
          type: p.type,
          color: p.color || null,
        }))
      );

      await tx.insert(transactions).values(
        INITIAL_TRANSACTIONS.map((t) => ({
          clientId: t.id,
          userId,
          type: t.type,
          date: t.date,
          category: t.category,
          description: t.description,
          paymentMethod: t.paymentMethod,
          amount: t.amount,
          notes: t.notes || null,
        }))
      );

      await tx
        .update(users)
        .set({ isSeeded: true })
        .where(eq(users.id, userId));
    });
  } catch (error) {
    console.error('Database query failed in ensureUserSeeded:', error);
    throw new Error('Failed to initialize workspace data.', { cause: error });
  }
}

export async function getUserFinanceData(userId: number) {
  try {
    const [txRows, catRows, payRows] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(eq(transactions.userId, userId))
        .orderBy(desc(transactions.date), desc(transactions.id)),
      db
        .select()
        .from(categories)
        .where(eq(categories.userId, userId))
        .orderBy(categories.id),
      db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.userId, userId))
        .orderBy(paymentMethods.id),
    ]);

    const mappedTransactions: Transaction[] = txRows.map((row) => ({
      id: row.clientId,
      type: row.type as TransactionType,
      date: row.date,
      category: row.category,
      description: row.description,
      paymentMethod: row.paymentMethod,
      amount: Number(row.amount),
      notes: row.notes || undefined,
    }));

    const mappedCategories: CategoryItem[] = catRows.map((row) => ({
      id: row.clientId,
      name: row.name,
      type: row.type as TransactionType,
      color: row.color,
      iconName: row.iconName || undefined,
      budgetMonthly:
        row.budgetMonthly !== null && row.budgetMonthly !== undefined
          ? Number(row.budgetMonthly)
          : undefined,
    }));

    const mappedPaymentMethods: PaymentMethodItem[] = payRows.map((row) => ({
      id: row.clientId,
      name: row.name,
      type: row.type as PaymentMethodItem['type'],
      color: row.color || undefined,
    }));

    return {
      transactions: mappedTransactions,
      categories: mappedCategories,
      paymentMethods: mappedPaymentMethods,
    };
  } catch (error) {
    console.error('Database query failed in getUserFinanceData:', error);
    throw new Error('Failed to load financial records.', { cause: error });
  }
}

export async function createTransactionRecord(
  userId: number,
  txData: Transaction
): Promise<Transaction> {
  try {
    const [inserted] = await db
      .insert(transactions)
      .values({
        clientId: txData.id,
        userId,
        type: txData.type,
        date: txData.date,
        category: txData.category,
        description: txData.description,
        paymentMethod: txData.paymentMethod,
        amount: txData.amount,
        notes: txData.notes || null,
      })
      .returning();

    return {
      id: inserted.clientId,
      type: inserted.type as TransactionType,
      date: inserted.date,
      category: inserted.category,
      description: inserted.description,
      paymentMethod: inserted.paymentMethod,
      amount: Number(inserted.amount),
      notes: inserted.notes || undefined,
    };
  } catch (error) {
    console.error('Database query failed in createTransactionRecord:', error);
    throw new Error('Failed to save transaction.', { cause: error });
  }
}

export async function createTransactionRecordsBulk(
  userId: number,
  txList: Transaction[]
): Promise<Transaction[]> {
  if (txList.length === 0) return [];
  try {
    const inserted = await db
      .insert(transactions)
      .values(
        txList.map((txData) => ({
          clientId: txData.id,
          userId,
          type: txData.type,
          date: txData.date,
          category: txData.category,
          description: txData.description,
          paymentMethod: txData.paymentMethod,
          amount: txData.amount,
          notes: txData.notes || null,
        }))
      )
      .returning();

    return inserted.map((row) => ({
      id: row.clientId,
      type: row.type as TransactionType,
      date: row.date,
      category: row.category,
      description: row.description,
      paymentMethod: row.paymentMethod,
      amount: Number(row.amount),
      notes: row.notes || undefined,
    }));
  } catch (error) {
    console.error('Database query failed in createTransactionRecordsBulk:', error);
    throw new Error('Failed to import transactions.', { cause: error });
  }
}

export async function updateTransactionRecord(
  userId: number,
  clientId: string,
  updates: Partial<Transaction>
): Promise<Transaction | null> {
  try {
    const [updated] = await db
      .update(transactions)
      .set({
        ...(updates.type !== undefined ? { type: updates.type } : {}),
        ...(updates.date !== undefined ? { date: updates.date } : {}),
        ...(updates.category !== undefined ? { category: updates.category } : {}),
        ...(updates.description !== undefined
          ? { description: updates.description }
          : {}),
        ...(updates.paymentMethod !== undefined
          ? { paymentMethod: updates.paymentMethod }
          : {}),
        ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
        ...(updates.notes !== undefined ? { notes: updates.notes || null } : {}),
      })
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.clientId, clientId)
        )
      )
      .returning();

    if (!updated) return null;

    return {
      id: updated.clientId,
      type: updated.type as TransactionType,
      date: updated.date,
      category: updated.category,
      description: updated.description,
      paymentMethod: updated.paymentMethod,
      amount: Number(updated.amount),
      notes: updated.notes || undefined,
    };
  } catch (error) {
    console.error('Database query failed in updateTransactionRecord:', error);
    throw new Error('Failed to update transaction.', { cause: error });
  }
}

export async function deleteTransactionRecord(
  userId: number,
  clientId: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.clientId, clientId)
        )
      )
      .returning({ id: transactions.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteTransactionRecord:', error);
    throw new Error('Failed to delete transaction.', { cause: error });
  }
}

export async function createCategoryRecord(
  userId: number,
  catData: CategoryItem
): Promise<CategoryItem> {
  try {
    const [inserted] = await db
      .insert(categories)
      .values({
        clientId: catData.id,
        userId,
        name: catData.name,
        type: catData.type,
        color: catData.color,
        iconName: catData.iconName || null,
        budgetMonthly: catData.budgetMonthly ?? null,
      })
      .returning();

    return {
      id: inserted.clientId,
      name: inserted.name,
      type: inserted.type as TransactionType,
      color: inserted.color,
      iconName: inserted.iconName || undefined,
      budgetMonthly:
        inserted.budgetMonthly !== null && inserted.budgetMonthly !== undefined
          ? Number(inserted.budgetMonthly)
          : undefined,
    };
  } catch (error) {
    console.error('Database query failed in createCategoryRecord:', error);
    throw new Error('Failed to save category.', { cause: error });
  }
}

export async function deleteCategoryRecord(
  userId: number,
  clientId: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(categories)
      .where(
        and(eq(categories.userId, userId), eq(categories.clientId, clientId))
      )
      .returning({ id: categories.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteCategoryRecord:', error);
    throw new Error('Failed to delete category.', { cause: error });
  }
}

export async function createPaymentMethodRecord(
  userId: number,
  methodData: PaymentMethodItem
): Promise<PaymentMethodItem> {
  try {
    const [inserted] = await db
      .insert(paymentMethods)
      .values({
        clientId: methodData.id,
        userId,
        name: methodData.name,
        type: methodData.type,
        color: methodData.color || null,
      })
      .returning();

    return {
      id: inserted.clientId,
      name: inserted.name,
      type: inserted.type as PaymentMethodItem['type'],
      color: inserted.color || undefined,
    };
  } catch (error) {
    console.error('Database query failed in createPaymentMethodRecord:', error);
    throw new Error('Failed to save payment method.', { cause: error });
  }
}

export async function deletePaymentMethodRecord(
  userId: number,
  clientId: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(paymentMethods)
      .where(
        and(
          eq(paymentMethods.userId, userId),
          eq(paymentMethods.clientId, clientId)
        )
      )
      .returning({ id: paymentMethods.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deletePaymentMethodRecord:', error);
    throw new Error('Failed to delete payment method.', { cause: error });
  }
}

export async function resetUserFinanceData(userId: number) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(transactions).where(eq(transactions.userId, userId));
      await tx.delete(categories).where(eq(categories.userId, userId));
      await tx.delete(paymentMethods).where(eq(paymentMethods.userId, userId));

      await tx.insert(categories).values(
        INITIAL_CATEGORIES.map((c) => ({
          clientId: c.id,
          userId,
          name: c.name,
          type: c.type,
          color: c.color,
          iconName: c.iconName || null,
          budgetMonthly: c.budgetMonthly ?? null,
        }))
      );

      await tx.insert(paymentMethods).values(
        INITIAL_PAYMENT_METHODS.map((p) => ({
          clientId: p.id,
          userId,
          name: p.name,
          type: p.type,
          color: p.color || null,
        }))
      );

      await tx.insert(transactions).values(
        INITIAL_TRANSACTIONS.map((t) => ({
          clientId: t.id,
          userId,
          type: t.type,
          date: t.date,
          category: t.category,
          description: t.description,
          paymentMethod: t.paymentMethod,
          amount: t.amount,
          notes: t.notes || null,
        }))
      );

      await tx
        .update(users)
        .set({ isSeeded: true })
        .where(eq(users.id, userId));
    });

    return await getUserFinanceData(userId);
  } catch (error) {
    console.error('Database query failed in resetUserFinanceData:', error);
    throw new Error('Failed to reset financial records.', { cause: error });
  }
}
