import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertCircle,
  FileSpreadsheet,
  Lock,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface Props {
  onGoogleSignIn: () => Promise<void>;
  isLoading?: boolean;
  errorMsg?: string;
}

export const LoginForm: React.FC<Props> = ({
  onGoogleSignIn,
  isLoading = false,
  errorMsg: externalError = '',
}) => {
  const [localError, setLocalError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const errorToShow = externalError || localError;

  const handleSignIn = async () => {
    setLocalError('');
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } catch (err: any) {
      setLocalError(
        err?.message || 'Gagal masuk dengan Google. Silakan coba kembali.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 mb-1 shadow-inner">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white">
                FinanzFlow
              </h1>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Spreadsheet
              </span>
            </div>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              Masuk dengan akun Google Anda untuk mengelola pembukuan keuangan dan sinkronisasi Google Sheets.
            </p>
          </div>

          <div className="bg-slate-800/70 border border-slate-700/70 rounded-2xl p-4 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Akses Pembukuan &amp; Google Sheets</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Seluruh catatan pemasukan, pengeluaran, dan kategori tersimpan aman per akun Anda serta dapat diekspor atau diimpor langsung ke Google Sheets.
            </p>
          </div>

          {errorToShow && (
            <div className="bg-rose-950/60 border border-rose-800/80 rounded-2xl p-3 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorToShow}</span>
            </div>
          )}

          <div className="flex flex-col items-center space-y-3 pt-1">
            <GoogleSignInButton
              onClick={handleSignIn}
              disabled={signingIn || isLoading}
              label={
                signingIn || isLoading
                  ? 'Menghubungkan akun...'
                  : 'Sign in with Google'
              }
              className="w-full"
            />
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="w-3 h-3" />
            <span>FinanzFlow Secure Finance Spreadsheet v2.4</span>
          </div>
        </div>
      </div>
    </div>
  );
};
