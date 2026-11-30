import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default('Administrator Keuangan'),
  role: text('role').notNull().default('Super Admin'),
  avatarUrl: text('avatar_url'),
  spreadsheetId: text('spreadsheet_id'),
  spreadsheetTitle: text('spreadsheet_title'),
  spreadsheetUrl: text('spreadsheet_url'),
  lastSyncTime: text('last_sync_time'),
  isSeeded: boolean('is_seeded').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  clientId: text('client_id').notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'income' | 'expense'
  color: text('color').notNull(),
  iconName: text('icon_name'),
  budgetMonthly: doublePrecision('budget_monthly'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const paymentMethods = pgTable('payment_methods', {
  id: serial('id').primaryKey(),
  clientId: text('client_id').notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'bank' | 'cash' | 'ewallet' | 'credit'
  color: text('color'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  clientId: text('client_id').notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'income' | 'expense'
  date: text('date').notNull(), // YYYY-MM-DD
  category: text('category').notNull(),
  description: text('description').notNull(),
  paymentMethod: text('payment_method').notNull(),
  amount: doublePrecision('amount').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  categories: many(categories),
  paymentMethods: many(paymentMethods),
  transactions: many(transactions),
}));

export const categoriesRelations = relations(categories, ({ one }) => ({
  user: one(users, {
    fields: [categories.userId],
    references: [users.id],
  }),
}));

export const paymentMethodsRelations = relations(paymentMethods, ({ one }) => ({
  user: one(users, {
    fields: [paymentMethods.userId],
    references: [users.id],
  }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
}));
