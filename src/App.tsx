import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import {
  AdminUser,
  CategoryItem,
  GoogleSheetsSyncConfig,
  PaymentMethodItem,
  SheetTab,
  SpreadsheetCellSelection,
  Transaction,
  TransactionType,
} from './types';
import { SpreadsheetHeader } from './components/SpreadsheetHeader';
import { SheetTabs } from './components/SheetTabs';
import { DashboardView } from './components/DashboardView';
import { SpreadsheetTableView } from './components/SpreadsheetTableView';
import { CategoriesView } from './components/CategoriesView';
import { FormulaGuideView } from './components/FormulaGuideView';
import { TransactionModal } from './components/TransactionModal';
import { LoginForm } from './components/LoginForm';
import { AdminProfileModal } from './components/AdminProfileModal';
import { GoogleSheetsModal } from './components/GoogleSheetsModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import {
  exportTransactionsToCsv,
  getMonthYearKey,
  getMonthYearLabel,
} from './utils/formatters';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logout as firebaseLogout,
} from './lib/firebase';
import {
  apiBootstrap,
  apiBulkImportTransactions,
  apiCreateCategory,
  apiCreatePaymentMethod,
  apiCreateTransaction,
  apiDeleteCategory,
  apiDeletePaymentMethod,
  apiDeleteTransaction,
  apiResetData,
  apiUpdateGoogleSync,
  apiUpdateProfile,
  apiUpdateTransaction,
} from './services/api';

const DEFAULT_ADMIN: AdminUser = {
  uid: '',
  username: 'admin',
  email: '',
  name: 'Administrator Keuangan',
  role: 'Super Admin',
};

const DEFAULT_GOOGLE_SYNC: GoogleSheetsSyncConfig = {
  spreadsheetId: null,
  spreadsheetTitle: null,
  spreadsheetUrl: null,
  lastSyncTime: null,
};

interface ConfirmState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  variant: 'danger' | 'warning' | 'primary';
  onConfirm: () => void;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [appError, setAppError] = useState('');
  const [hasGoogleToken, setHasGoogleToken] = useState(false);

  const [adminUser, setAdminUser] = useState<AdminUser>(DEFAULT_ADMIN);
  const [googleSyncConfig, setGoogleSyncConfig] =
    useState<GoogleSheetsSyncConfig>(DEFAULT_GOOGLE_SYNC);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isGoogleModalOpen, setIsGoogleModalOpen] = useState(false);

  const [activeSheet, setActiveSheet] = useState<SheetTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [cellSelection, setCellSelection] =
    useState<SpreadsheetCellSelection | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalDefaultType, setAddModalDefaultType] =
    useState<TransactionType>('expense');

  const [confirmState, setConfirmState] = useState<ConfirmState>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Konfirmasi',
    variant: 'danger',
    onConfirm: () => {},
  });

  const loadWorkspaceData = useCallback(async () => {
    setIsBootstrapping(true);
    setAppError('');
    try {
      const data = await apiBootstrap();
      setAdminUser({
        uid: data.user.uid,
        username: data.user.email.split('@')[0] || 'admin',
        email: data.user.email,
        name: data.user.name,
        role: data.user.role,
        avatarUrl: data.user.avatarUrl || undefined,
      });
      setGoogleSyncConfig(data.googleSync);
      setTransactions(data.transactions);
      setCategories(data.categories);
      setPaymentMethods(data.paymentMethods);
    } catch (err: any) {
      setAppError(err?.message || 'Gagal memuat data aplikasi.');
    } finally {
      setIsBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      async (_user, accessToken) => {
        setIsAuthenticated(true);
        setAuthReady(true);
        setHasGoogleToken(!!accessToken);
        await loadWorkspaceData();
      },
      () => {
        setIsAuthenticated(false);
        setAuthReady(true);
        setHasGoogleToken(false);
        setTransactions([]);
        setCategories([]);
        setPaymentMethods([]);
        setGoogleSyncConfig(DEFAULT_GOOGLE_SYNC);
      }
    );

    return () => unsubscribe();
  }, [loadWorkspaceData]);

  const handleGoogleSignIn = async () => {
    setAppError('');
    const result = await googleSignIn();
    setHasGoogleToken(!!result.accessToken);
    setIsAuthenticated(true);
    setAuthReady(true);
    await loadWorkspaceData();
  };

  const refreshGoogleTokenFlag = async () => {
    const token = await getAccessToken();
    setHasGoogleToken(!!token);
  };

  const handleUpdateGoogleSyncConfig = async (
    updated: Partial<GoogleSheetsSyncConfig>
  ) => {
    const saved = await apiUpdateGoogleSync(updated);
    setGoogleSyncConfig(saved);
  };

  const handleImportTransactions = async (imported: Transaction[]) => {
    try {
      const res = await apiBulkImportTransactions(imported);
      setTransactions((prev) => [...res.transactions, ...prev]);
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menyimpan data impor.');
      throw err;
    }
  };

  const availableMonths = useMemo(() => {
    const monthsSet = new Set<string>();
    transactions.forEach((tx) => {
      monthsSet.add(getMonthYearKey(tx.date));
    });
    return Array.from(monthsSet)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => ({
        key,
        label: getMonthYearLabel(key),
      }));
  }, [transactions]);

  const totalIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'income')
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions]
  );

  const totalExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'expense')
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions]
  );

  const netBalance = totalIncome - totalExpense;

  const incomeTransactionsCount = useMemo(
    () => transactions.filter((t) => t.type === 'income').length,
    [transactions]
  );

  const expenseTransactionsCount = useMemo(
    () => transactions.filter((t) => t.type === 'expense').length,
    [transactions]
  );

  const handleAddTransaction = async (newTxData: Omit<Transaction, 'id'>) => {
    try {
      setAppError('');
      const created = await apiCreateTransaction(newTxData);
      setTransactions((prev) => [created, ...prev]);
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menambah transaksi.');
    }
  };

  const handleUpdateTransaction = async (
    id: string,
    updated: Partial<Transaction>
  ) => {
    try {
      setAppError('');
      const saved = await apiUpdateTransaction(id, updated);
      setTransactions((prev) => prev.map((t) => (t.id === id ? saved : t)));
    } catch (err: any) {
      setAppError(err?.message || 'Gagal memperbarui transaksi.');
    }
  };

  const handleDeleteTransaction = (id: string) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Baris Transaksi',
      message: 'Apakah Anda yakin ingin menghapus baris transaksi ini?',
      confirmLabel: 'Hapus Transaksi',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          setAppError('');
          await apiDeleteTransaction(id);
          setTransactions((prev) => prev.filter((t) => t.id !== id));
        } catch (err: any) {
          setAppError(err?.message || 'Gagal menghapus transaksi.');
        }
      },
    });
  };

  const handleAddCategory = async (catData: Omit<CategoryItem, 'id'>) => {
    try {
      setAppError('');
      const created = await apiCreateCategory(catData);
      setCategories((prev) => [...prev, created]);
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menambah kategori.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      setAppError('');
      await apiDeleteCategory(id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menghapus kategori.');
    }
  };

  const handleAddPaymentMethod = async (
    methodData: Omit<PaymentMethodItem, 'id'>
  ) => {
    try {
      setAppError('');
      const created = await apiCreatePaymentMethod(methodData);
      setPaymentMethods((prev) => [...prev, created]);
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menambah metode pembayaran.');
    }
  };

  const handleDeletePaymentMethod = async (id: string) => {
    try {
      setAppError('');
      await apiDeletePaymentMethod(id);
      setPaymentMethods((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      setAppError(err?.message || 'Gagal menghapus metode pembayaran.');
    }
  };

  const handleResetData = () => {
    setConfirmState({
      isOpen: true,
      title: 'Kembalikan Data Contoh',
      message:
        'Kembalikan spreadsheet ke data contoh standar? Semua data input kustom Anda akan diganti dengan data demo.',
      confirmLabel: 'Reset Data',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          setAppError('');
          const data = await apiResetData();
          setTransactions(data.transactions);
          setCategories(data.categories);
          setPaymentMethods(data.paymentMethods);
          setSelectedMonth('all');
        } catch (err: any) {
          setAppError(err?.message || 'Gagal mereset data.');
        }
      },
    });
  };

  const handleExportCsv = () => {
    exportTransactionsToCsv(transactions);
  };

  const handleSelectCell = (
    cellRef: string,
    formula: string,
    value: string
  ) => {
    setCellSelection({
      sheet: activeSheet,
      cellRef,
      formula,
      value,
    });
  };

  const openAddModalWithType = (type: TransactionType = 'expense') => {
    setAddModalDefaultType(type);
    setIsAddModalOpen(true);
  };

  const handleLogout = () => {
    setConfirmState({
      isOpen: true,
      title: 'Keluar dari Akun',
      message: 'Apakah Anda yakin ingin keluar dari sesi aplikasi?',
      confirmLabel: 'Keluar',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        await firebaseLogout();
        setIsProfileModalOpen(false);
        setIsGoogleModalOpen(false);
      },
    });
  };

  const handleUpdateAdminProfile = async (updated: {
    name?: string;
    role?: string;
  }) => {
    const saved = await apiUpdateProfile(updated);
    setAdminUser((prev) => ({
      ...prev,
      name: saved.name,
      role: saved.role,
    }));
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Memuat aplikasi...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginForm
        onGoogleSignIn={handleGoogleSignIn}
        isLoading={isBootstrapping}
        errorMsg={appError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900">
      <SpreadsheetHeader
        activeSheet={activeSheet}
        cellSelection={cellSelection}
        selectedMonth={selectedMonth}
        availableMonths={availableMonths}
        onSelectMonth={setSelectedMonth}
        onOpenAddModal={(type) => openAddModalWithType(type || 'expense')}
        onOpenFormulaGuide={() => setActiveSheet('formulas')}
        onExportCsv={handleExportCsv}
        onResetData={handleResetData}
        totalIncome={totalIncome}
        totalExpense={totalExpense}
        netBalance={netBalance}
        adminUser={adminUser}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onLogout={handleLogout}
        onOpenGoogleSheetsModal={() => setIsGoogleModalOpen(true)}
        isGoogleConnected={hasGoogleToken}
      />

      <SheetTabs
        activeSheet={activeSheet}
        onChangeSheet={(sheet) => {
          setActiveSheet(sheet);
          setCellSelection(null);
        }}
        incomeCount={incomeTransactionsCount}
        expenseCount={expenseTransactionsCount}
        categoryCount={categories.length}
      />

      {appError && (
        <div className="max-w-7xl mx-auto w-full px-4 md:px-6 pt-4">
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-semibold">{appError}</span>
            </div>
            <button
              type="button"
              onClick={loadWorkspaceData}
              className="px-3 py-1 rounded-xl bg-white hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Coba Lagi</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 pb-16">
        {isBootstrapping && transactions.length === 0 ? (
          <div className="max-w-7xl mx-auto p-8 text-center space-y-3">
            <div className="w-7 h-7 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500">Menyiapkan lembar kerja keuangan...</p>
          </div>
        ) : (
          <>
            {activeSheet === 'dashboard' && (
              <DashboardView
                transactions={transactions}
                selectedMonth={selectedMonth}
                adminUser={adminUser}
                googleSyncConfig={googleSyncConfig}
                isGoogleConnected={hasGoogleToken}
                onOpenGoogleSheetsModal={() => setIsGoogleModalOpen(true)}
                onOpenProfileModal={() => setIsProfileModalOpen(true)}
                onOpenAddModal={(type) => openAddModalWithType(type)}
                onNavigateSheet={(sheet) => setActiveSheet(sheet)}
                onSelectCell={handleSelectCell}
              />
            )}

            {activeSheet === 'income' && (
              <SpreadsheetTableView
                type="income"
                transactions={transactions}
                categories={categories}
                paymentMethods={paymentMethods}
                selectedMonth={selectedMonth}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onSelectCell={handleSelectCell}
              />
            )}

            {activeSheet === 'expense' && (
              <SpreadsheetTableView
                type="expense"
                transactions={transactions}
                categories={categories}
                paymentMethods={paymentMethods}
                selectedMonth={selectedMonth}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onSelectCell={handleSelectCell}
              />
            )}

            {activeSheet === 'categories' && (
              <CategoriesView
                categories={categories}
                paymentMethods={paymentMethods}
                transactions={transactions}
                onAddCategory={handleAddCategory}
                onDeleteCategory={handleDeleteCategory}
                onAddPaymentMethod={handleAddPaymentMethod}
                onDeletePaymentMethod={handleDeletePaymentMethod}
                onSelectCell={handleSelectCell}
              />
            )}

            {activeSheet === 'formulas' && <FormulaGuideView />}
          </>
        )}
      </main>

      <TransactionModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSubmit={handleAddTransaction}
        categories={categories}
        paymentMethods={paymentMethods}
        defaultType={addModalDefaultType}
      />

      <AdminProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        adminUser={adminUser}
        onUpdateProfile={handleUpdateAdminProfile}
        onLogout={handleLogout}
      />

      <GoogleSheetsModal
        isOpen={isGoogleModalOpen}
        onClose={() => setIsGoogleModalOpen(false)}
        adminUser={adminUser}
        transactions={transactions}
        categories={categories}
        syncConfig={googleSyncConfig}
        hasGoogleToken={hasGoogleToken}
        onGoogleTokenAcquired={refreshGoogleTokenFlag}
        onUpdateSyncConfig={handleUpdateGoogleSyncConfig}
        onImportTransactions={handleImportTransactions}
      />

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />

      <footer className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-1.5 text-xs text-slate-600 flex items-center justify-between z-20 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
            READY
          </span>
          <span className="hidden sm:inline text-slate-500">
            {transactions.length} baris transaksi tersimpan
          </span>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px]">
          <span>
            Pemasukan:{' '}
            <strong className="text-emerald-700">{incomeTransactionsCount}</strong>
          </span>
          <span>
            Pengeluaran:{' '}
            <strong className="text-rose-700">{expenseTransactionsCount}</strong>
          </span>
          <span className="hidden md:inline text-slate-400">|</span>
          <span className="hidden md:inline text-slate-600">
            Struktur Spreadsheet Manajemen Keuangan v2.4
          </span>
        </div>
      </footer>
    </div>
  );
}
