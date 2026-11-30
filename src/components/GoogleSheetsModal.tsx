import React, { useEffect, useState } from 'react';
import {
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  UploadCloud,
  DownloadCloud,
  RefreshCw,
  Link2,
  ShieldCheck,
  Info,
  Sparkles,
  FolderSearch,
  AlertTriangle,
} from 'lucide-react';
import {
  AdminUser,
  CategoryItem,
  GoogleSheetsSyncConfig,
  Transaction,
} from '../types';
import {
  createFinanceGoogleSpreadsheet,
  DriveSpreadsheetFile,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  importTransactionsFromGoogleSheet,
  listDriveSpreadsheets,
  pushDataToExistingSpreadsheet,
} from '../services/googleSheets';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  adminUser: AdminUser;
  transactions: Transaction[];
  categories: CategoryItem[];
  syncConfig: GoogleSheetsSyncConfig;
  hasGoogleToken: boolean;
  onGoogleTokenAcquired: () => void;
  onUpdateSyncConfig: (updated: Partial<GoogleSheetsSyncConfig>) => Promise<void>;
  onImportTransactions: (imported: Transaction[]) => Promise<void>;
}

interface PendingOverwriteAction {
  spreadsheetId: string;
  spreadsheetTitle: string;
}

export const GoogleSheetsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  adminUser,
  transactions,
  categories,
  syncConfig,
  hasGoogleToken,
  onGoogleTokenAcquired,
  onUpdateSyncConfig,
  onImportTransactions,
}) => {
  const [activeTab, setActiveTab] = useState<'sync' | 'import' | 'drive'>('sync');

  const [targetSpreadsheetInput, setTargetSpreadsheetInput] = useState(
    syncConfig.spreadsheetUrl || syncConfig.spreadsheetId || ''
  );
  const [spreadsheetTitleInput, setSpreadsheetTitleInput] = useState(
    syncConfig.spreadsheetTitle ||
      `FinanzFlow Keuangan - ${new Date().toLocaleDateString('id-ID')}`
  );

  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);

  const [availableSheetTabs, setAvailableSheetTabs] = useState<string[]>([]);
  const [selectedImportTab, setSelectedImportTab] = useState<string>('');

  const [pendingOverwrite, setPendingOverwrite] =
    useState<PendingOverwriteAction | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (syncConfig.spreadsheetUrl || syncConfig.spreadsheetId) {
      setTargetSpreadsheetInput(
        syncConfig.spreadsheetUrl || syncConfig.spreadsheetId || ''
      );
    }
    if (syncConfig.spreadsheetTitle) {
      setSpreadsheetTitleInput(syncConfig.spreadsheetTitle);
    }
  }, [syncConfig.spreadsheetId, syncConfig.spreadsheetTitle, syncConfig.spreadsheetUrl]);

  if (!isOpen) return null;

  const ensureGoogleToken = async (): Promise<string | null> => {
    const existing = await getAccessToken();
    if (existing) return existing;

    setIsLoading(true);
    setLoadingText('Menghubungkan akun Google & izin Google Sheets...');
    try {
      const result = await googleSignIn();
      onGoogleTokenAcquired();
      if (!result.accessToken) {
        setErrorMsg(
          'Izin akses Google Sheets belum diberikan. Silakan pilih akun Google dan setujui akses Drive & Sheets.'
        );
        return null;
      }
      return result.accessToken;
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Gagal menghubungkan akun Google. Pastikan popup tidak diblokir browser.'
      );
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const handleAuthorizeGoogle = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const token = await ensureGoogleToken();
    if (token) {
      setSuccessMsg('Akses Google Sheets & Drive aktif.');
    }
  };

  const handleLoadDriveFiles = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoadingDrive(true);
    try {
      const files = await listDriveSpreadsheets(token);
      setDriveFiles(files);
      if (files.length === 0) {
        setSuccessMsg('Tidak ditemukan file Google Spreadsheet di Google Drive Anda.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat file dari Google Drive.');
    } finally {
      setIsLoadingDrive(false);
    }
  };

  const handleCreateNewSpreadsheet = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setLoadingText('Membuat Google Spreadsheet baru & menyiapkan 4 sheet finansial...');

    try {
      const result = await createFinanceGoogleSpreadsheet(
        token,
        spreadsheetTitleInput.trim(),
        transactions,
        categories
      );

      const syncTime = new Date().toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      await onUpdateSyncConfig({
        spreadsheetId: result.spreadsheetId,
        spreadsheetUrl: result.spreadsheetUrl,
        spreadsheetTitle: result.title,
        lastSyncTime: syncTime,
      });

      setTargetSpreadsheetInput(result.spreadsheetUrl);
      setSuccessMsg(
        'Google Spreadsheet baru berhasil dibuat dan seluruh data telah disinkronkan.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membuat Google Spreadsheet.');
    } finally {
      setIsLoading(false);
    }
  };

  // Request explicit user confirmation before overwriting an existing Google Sheet
  const requestOverwriteConfirmation = async (rawTarget?: string) => {
    setErrorMsg('');
    setSuccessMsg('');

    const cleanId = extractSpreadsheetId(rawTarget ?? targetSpreadsheetInput);
    if (!cleanId) {
      setErrorMsg('Masukkan URL atau ID Google Spreadsheet yang valid.');
      return;
    }

    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setLoadingText('Memeriksa metadata spreadsheet tujuan...');
    try {
      const meta = await getSpreadsheetMetadata(token, cleanId);
      setPendingOverwrite({
        spreadsheetId: cleanId,
        spreadsheetTitle: meta.title,
      });
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'Spreadsheet tidak ditemukan atau tidak dapat diakses.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const executeConfirmedOverwrite = async () => {
    if (!pendingOverwrite) return;
    const { spreadsheetId } = pendingOverwrite;
    setPendingOverwrite(null);

    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    setLoadingText(
      `Memperbarui ${transactions.length} transaksi & ${categories.length} kategori ke Google Sheets...`
    );

    try {
      const result = await pushDataToExistingSpreadsheet(
        token,
        spreadsheetId,
        transactions,
        categories
      );

      const syncTime = new Date().toLocaleDateString('id-ID', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const sheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
      await onUpdateSyncConfig({
        spreadsheetId,
        spreadsheetTitle: result.title,
        spreadsheetUrl: sheetUrl,
        lastSyncTime: syncTime,
      });

      setTargetSpreadsheetInput(sheetUrl);
      setSuccessMsg(
        `Spreadsheet "${result.title}" berhasil diperbarui dengan data terbaru.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memperbarui data di Google Sheets.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleInspectSheetForImport = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const cleanId = extractSpreadsheetId(targetSpreadsheetInput);
    if (!cleanId) {
      setErrorMsg('Masukkan URL atau ID Google Spreadsheet yang valid.');
      return;
    }

    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setLoadingText('Membaca daftar tab lembar kerja spreadsheet...');
    try {
      const meta = await getSpreadsheetMetadata(token, cleanId);
      setAvailableSheetTabs(meta.sheetNames);
      if (meta.sheetNames.length > 0) {
        setSelectedImportTab(meta.sheetNames[0]);
      }
      setSuccessMsg(
        `Ditemukan ${meta.sheetNames.length} tab pada "${meta.title}".`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca tab spreadsheet.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportSheet = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const cleanId = extractSpreadsheetId(targetSpreadsheetInput);
    if (!cleanId) {
      setErrorMsg('Masukkan URL atau ID Google Spreadsheet yang ingin diimpor.');
      return;
    }

    const token = await ensureGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setLoadingText('Mengimpor data transaksi dari Google Sheets...');

    try {
      const result = await importTransactionsFromGoogleSheet(
        token,
        cleanId,
        selectedImportTab || undefined
      );

      setAvailableSheetTabs(result.sheetNames);

      if (result.count === 0) {
        setErrorMsg(
          'Tidak ada baris transaksi valid yang ditemukan. Pastikan kolom berisi Tanggal, Deskripsi, dan Nominal.'
        );
      } else {
        await onImportTransactions(result.transactions);
        setSuccessMsg(
          `Berhasil mengimpor ${result.count} transaksi dari "${result.title}".`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca data dari Google Sheets.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold text-base shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Integrasi Google Sheets &amp; Drive
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Google Workspace
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Ekspor, impor, dan perbarui pembukuan keuangan langsung ke Google Sheets Anda
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Google Account Connection Status Bar */}
        <div className="px-6 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            {adminUser.avatarUrl ? (
              <img
                src={adminUser.avatarUrl}
                alt={adminUser.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full border border-emerald-400"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-emerald-600 text-slate-950 font-bold flex items-center justify-center text-xs">
                {adminUser.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">
                  {adminUser.name}
                </span>
                {hasGoogleToken ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Izin Sheets Aktif
                  </span>
                ) : (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Perlu Otorisasi Sesi
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {adminUser.email}
              </p>
            </div>
          </div>

          {!hasGoogleToken && (
            <GoogleSignInButton
              onClick={handleAuthorizeGoogle}
              disabled={isLoading}
              label="Hubungkan Google Sheets"
            />
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('sync');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`pb-2.5 px-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'sync'
                ? 'border-emerald-600 text-emerald-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Ekspor &amp; Sinkronisasi</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('import');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`pb-2.5 px-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'import'
                ? 'border-emerald-600 text-emerald-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>Impor dari Sheets</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('drive');
              setErrorMsg('');
              setSuccessMsg('');
              if (driveFiles.length === 0 && hasGoogleToken) {
                handleLoadDriveFiles();
              }
            }}
            className={`pb-2.5 px-3 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'drive'
                ? 'border-emerald-600 text-emerald-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FolderSearch className="w-3.5 h-3.5" />
            <span>Pilih dari Google Drive</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* Mandatory Explicit Confirmation Dialog for Overwriting Existing Sheet */}
          {pendingOverwrite && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-3 animate-in fade-in">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-amber-950">
                    Konfirmasi Pembaruan Data Google Sheets
                  </h4>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Anda akan memperbarui dan menimpa isi tab{' '}
                    <strong>Ringkasan</strong>, <strong>Pemasukan</strong>,{' '}
                    <strong>Pengeluaran</strong>, dan <strong>Kategori</strong> pada
                    spreadsheet{' '}
                    <strong>&ldquo;{pendingOverwrite.spreadsheetTitle}&rdquo;</strong>{' '}
                    dengan <strong>{transactions.length} transaksi</strong> dan{' '}
                    <strong>{categories.length} kategori</strong>.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingOverwrite(null)}
                  className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={executeConfirmedOverwrite}
                  className="px-4 py-1.5 text-xs font-bold rounded-xl bg-amber-600 hover:bg-amber-700 text-white transition cursor-pointer shadow-xs"
                >
                  Konfirmasi &amp; Perbarui Sheet
                </button>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-800 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-semibold">{errorMsg}</span>
            </div>
          )}

          {isLoading && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center space-y-2">
              <div className="inline-block w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-700 font-medium">{loadingText}</p>
            </div>
          )}

          {/* TAB 1: SYNC & EXPORT */}
          {activeTab === 'sync' && (
            <div className="space-y-4">
              {/* Create New Spreadsheet */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <h4 className="text-xs font-bold text-slate-800">
                      Buat Google Spreadsheet Baru Otomatis
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    Rekomendasi
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Membuat file Google Spreadsheet baru di Google Drive dengan 4 lembar kerja terstruktur (Ringkasan, Pemasukan, Pengeluaran, Kategori) lengkap dengan rumus otomatis.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    Judul Spreadsheet di Google Drive
                  </label>
                  <input
                    type="text"
                    value={spreadsheetTitleInput}
                    onChange={(e) => setSpreadsheetTitleInput(e.target.value)}
                    placeholder="Nama file spreadsheet"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <button
                  type="button"
                  id="btn-create-google-sheet"
                  disabled={isLoading}
                  onClick={handleCreateNewSpreadsheet}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Buat &amp; Ekspor ke Google Spreadsheet Baru</span>
                </button>
              </div>

              {/* Active Connected Spreadsheet */}
              {syncConfig.spreadsheetId && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <h4 className="text-xs font-bold text-emerald-900">
                        Spreadsheet Google Aktif
                      </h4>
                    </div>
                    {syncConfig.lastSyncTime && (
                      <span className="text-[10px] text-emerald-700 font-mono">
                        Sinkron terakhir: {syncConfig.lastSyncTime}
                      </span>
                    )}
                  </div>

                  <div className="bg-white border border-emerald-100 rounded-xl p-3 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 truncate">
                      <span className="text-xs font-bold text-slate-800 block truncate">
                        {syncConfig.spreadsheetTitle || 'Spreadsheet Keuangan'}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono block truncate">
                        ID: {syncConfig.spreadsheetId}
                      </span>
                    </div>

                    <a
                      href={
                        syncConfig.spreadsheetUrl ||
                        `https://docs.google.com/spreadsheets/d/${syncConfig.spreadsheetId}/edit`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 hover:bg-emerald-700 transition shrink-0"
                    >
                      <span>Buka Sheet</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <button
                    type="button"
                    id="btn-push-google-sheet"
                    disabled={isLoading}
                    onClick={() =>
                      requestOverwriteConfirmation(syncConfig.spreadsheetId || undefined)
                    }
                    className="w-full py-2 px-3 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Perbarui Data ke Spreadsheet Ini ({transactions.length} Transaksi)
                    </span>
                  </button>
                </div>
              )}

              {/* Update Existing Spreadsheet by ID / URL */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-slate-600" />
                  <h4 className="text-xs font-bold text-slate-800">
                    Hubungkan ke Google Sheet yang Sudah Ada
                  </h4>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    URL atau ID Google Spreadsheet
                  </label>
                  <input
                    type="text"
                    value={targetSpreadsheetInput}
                    onChange={(e) => setTargetSpreadsheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => requestOverwriteConfirmation()}
                  className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Sinkronkan Data ke Spreadsheet Ini</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: IMPORT FROM GOOGLE SHEETS */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <DownloadCloud className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-xs font-bold text-slate-800">
                    Impor Transaksi dari Google Sheets
                  </h4>
                </div>
                <p className="text-xs text-slate-500">
                  Masukkan URL atau ID Google Spreadsheet, atau pilih file dari tab{' '}
                  <strong>Pilih dari Google Drive</strong>.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    URL atau ID Spreadsheet Sumber
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={targetSpreadsheetInput}
                      onChange={(e) => setTargetSpreadsheetInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit"
                      className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={handleInspectSheetForImport}
                      className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                    >
                      Cek Tab
                    </button>
                  </div>
                </div>

                {availableSheetTabs.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 block">
                      Pilih Tab Lembar Kerja (Opsional)
                    </label>
                    <select
                      value={selectedImportTab}
                      onChange={(e) => setSelectedImportTab(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">
                        Otomatis (Pemasukan &amp; Pengeluaran / Tab Pertama)
                      </option>
                      {availableSheetTabs.map((tabName) => (
                        <option key={tabName} value={tabName}>
                          {tabName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-800 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Format kolom: No (A), Tanggal YYYY-MM-DD (B), Deskripsi (C),
                    Nominal (D), Kategori (E), Metode (F).
                  </span>
                </div>

                <button
                  type="button"
                  id="btn-import-google-sheet"
                  disabled={isLoading}
                  onClick={handleImportSheet}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <DownloadCloud className="w-4 h-4" />
                  <span>Mulai Impor Data dari Google Sheets</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: BROWSE GOOGLE DRIVE */}
          {activeTab === 'drive' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">
                    Spreadsheet di Google Drive Anda
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Pilih spreadsheet untuk dijadikan target sinkronisasi atau sumber impor.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadDriveFiles}
                  disabled={isLoadingDrive || isLoading}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`}
                  />
                  <span>Muat Ulang Drive</span>
                </button>
              </div>

              {driveFiles.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-2">
                  <FolderSearch className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    {isLoadingDrive
                      ? 'Mengambil daftar spreadsheet dari Google Drive...'
                      : 'Klik "Muat Ulang Drive" untuk menampilkan daftar Google Spreadsheet Anda.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="bg-white border border-slate-200 hover:border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {file.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono block truncate mt-0.5">
                          {file.modifiedTime
                            ? `Diubah: ${new Date(file.modifiedTime).toLocaleDateString('id-ID')}`
                            : file.id}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setTargetSpreadsheetInput(
                              file.webViewLink ||
                                `https://docs.google.com/spreadsheets/d/${file.id}/edit`
                            );
                            setActiveTab('sync');
                          }}
                          className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer"
                        >
                          Sinkronkan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetSpreadsheetInput(
                              file.webViewLink ||
                                `https://docs.google.com/spreadsheets/d/${file.id}/edit`
                            );
                            setActiveTab('import');
                          }}
                          className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          Impor
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2 text-[11px] text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Akses Google Drive &amp; Sheets hanya digunakan atas izin Anda saat sesi berlangsung dan token tidak disimpan di penyimpanan lokal browser.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
