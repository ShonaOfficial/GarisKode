import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  Crown,
  KeyRound,
  LogOut,
  Mail,
  Server,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type { AuthUser, StorageMode } from '../types/barcode';
import { formatRemainingPlanLabel } from '../utils/featureAccess';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  isAuthLoading?: boolean;
  canClaimAdmin: boolean;
  canResetViaGoogle: boolean;
  googleResetFlowActive: boolean;
  onDismissGoogleReset: () => void;
  storageMode: StorageMode;
  googleOAuthConfigured: boolean;
  emailResetConfigured: boolean;
  googlePending: boolean;
  initialResetEmail?: string | null;
  initialResetCode?: string | null;
  onClearInitialReset?: () => void;
  onLoginEmail: (payload: { email: string; password: string }) => Promise<AuthUser>;
  onRegisterEmail: (payload: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthUser>;
  onStartGoogleLogin: () => void;
  onStartGoogleReset: () => void;
  onClaimAdmin: () => Promise<AuthUser>;
  onOpenAdminPanel: () => void;
  onOpenPricingModal: () => void;
  onUpdateProfileName: (name: string) => Promise<AuthUser>;
  onRequestPasswordReset: (
    email: string
  ) => Promise<{ emailConfigured: boolean; message: string }>;
  onConfirmPasswordReset: (payload: {
    email: string;
    code: string;
    newPassword: string;
  }) => Promise<string>;
  onChangePassword: (payload: {
    currentPassword?: string;
    newPassword: string;
  }) => Promise<AuthUser>;
  onResetPasswordViaGoogle: (newPassword: string) => Promise<AuthUser>;
  onLogout: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type AuthTab = 'login' | 'register' | 'forgot' | 'reset';

export function AccountModal({
  open,
  onClose,
  user,
  isAuthLoading = false,
  canClaimAdmin,
  canResetViaGoogle,
  googleResetFlowActive,
  onDismissGoogleReset,
  storageMode,
  googleOAuthConfigured,
  emailResetConfigured,
  googlePending,
  initialResetEmail,
  initialResetCode,
  onClearInitialReset,
  onLoginEmail,
  onRegisterEmail,
  onStartGoogleLogin,
  onStartGoogleReset,
  onClaimAdmin,
  onOpenAdminPanel,
  onOpenPricingModal,
  onUpdateProfileName,
  onRequestPasswordReset,
  onConfirmPasswordReset,
  onChangePassword,
  onResetPasswordViaGoogle,
  onLogout,
  onNotify,
}: AccountModalProps) {
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [nameDraft, setNameDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [passwordDraft, setPasswordDraft] = useState('');
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState('');
  const [resetCodeDraft, setResetCodeDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showGoogleSetupHint, setShowGoogleSetupHint] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const [profileNameDraft, setProfileNameDraft] = useState(user?.name ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPwDraft, setCurrentPwDraft] = useState('');
  const [newPwDraft, setNewPwDraft] = useState('');
  const [confirmNewPwDraft, setConfirmNewPwDraft] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileNameDraft(user.name);
    }
  }, [user]);

  useEffect(() => {
    if (!open || user) return;
    if (initialResetCode || initialResetEmail) {
      if (initialResetEmail) setEmailDraft(initialResetEmail);
      if (initialResetCode) setResetCodeDraft(initialResetCode.toUpperCase());
      setAuthTab('reset');
      setErrorMsg(null);
      setInfoMsg('Masukkan kata sandi baru untuk menyelesaikan proses reset akun Anda.');
      onClearInitialReset?.();
    }
  }, [initialResetCode, initialResetEmail, onClearInitialReset, open, user]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 1800);
    } catch {
      onNotify('Gagal menyalin URL callback.', 'error');
    }
  };

  const switchAuthTab = (tab: AuthTab) => {
    setAuthTab(tab);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (authTab === 'forgot') {
      if (!emailDraft.trim()) {
        setErrorMsg('Masukkan alamat email akun Anda.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await onRequestPasswordReset(emailDraft.trim());
        setInfoMsg(res.message);
        if (res.emailConfigured) {
          setAuthTab('reset');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal meminta kode reset.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (authTab === 'reset') {
      if (!emailDraft.trim()) {
        setErrorMsg('Masukkan alamat email akun Anda.');
        return;
      }
      if (resetCodeDraft.trim().length < 6) {
        setErrorMsg('Masukkan kode reset yang valid.');
        return;
      }
      if (passwordDraft.length < 8) {
        setErrorMsg('Kata sandi baru minimal 8 karakter.');
        return;
      }
      if (passwordDraft !== confirmPasswordDraft) {
        setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
        return;
      }
      setSubmitting(true);
      try {
        const msg = await onConfirmPasswordReset({
          email: emailDraft.trim(),
          code: resetCodeDraft.trim(),
          newPassword: passwordDraft,
        });
        setPasswordDraft('');
        setConfirmPasswordDraft('');
        setResetCodeDraft('');
        setAuthTab('login');
        setInfoMsg(msg);
        onNotify('Kata sandi berhasil direset. Silakan masuk.', 'success');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset kata sandi.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (authTab === 'register') {
      if (nameDraft.trim().length < 2) {
        setErrorMsg('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (passwordDraft.length < 8) {
        setErrorMsg('Kata sandi minimal 8 karakter.');
        return;
      }
      if (passwordDraft !== confirmPasswordDraft) {
        setErrorMsg('Konfirmasi kata sandi tidak cocok.');
        return;
      }

      setSubmitting(true);
      try {
        await onRegisterEmail({
          name: nameDraft.trim(),
          email: emailDraft.trim(),
          password: passwordDraft,
        });
        onNotify('Akun baru berhasil dibuat dan masuk.', 'success');
        setPasswordDraft('');
        setConfirmPasswordDraft('');
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await onLoginEmail({
        email: emailDraft.trim(),
        password: passwordDraft,
      });
      onNotify('Berhasil masuk ke akun Anda.', 'success');
      setPasswordDraft('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!googleOAuthConfigured) {
      setShowGoogleSetupHint(true);
    }
    onStartGoogleLogin();
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profileNameDraft.trim() || profileNameDraft.trim().length < 2) {
      setErrorMsg('Nama minimal 2 karakter.');
      return;
    }
    setSavingProfile(true);
    setErrorMsg(null);
    try {
      await onUpdateProfileName(profileNameDraft.trim());
      onNotify('Nama profil diperbarui.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const bypassCurrentPw = canResetViaGoogle || user?.hasPassword === false;
    if (!bypassCurrentPw && !currentPwDraft) {
      setErrorMsg('Masukkan kata sandi saat ini.');
      return;
    }
    if (newPwDraft.length < 8) {
      setErrorMsg('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPwDraft !== confirmNewPwDraft) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSavingPassword(true);
    try {
      if (canResetViaGoogle) {
        await onResetPasswordViaGoogle(newPwDraft);
      } else {
        await onChangePassword({
          currentPassword: user?.hasPassword !== false ? currentPwDraft : undefined,
          newPassword: newPwDraft,
        });
      }
      setCurrentPwDraft('');
      setNewPwDraft('');
      setConfirmNewPwDraft('');
      setShowChangePassword(false);
      onDismissGoogleReset();
      onNotify('Kata sandi akun berhasil diperbarui.', 'success');
      if (googleResetFlowActive) {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleGoogleResetClick = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!googleOAuthConfigured) {
      setShowGoogleSetupHint(true);
    }
    onStartGoogleReset();
  };

  const headerTitle = isAuthLoading
    ? 'Memeriksa Sesi Akun'
    : user
      ? googleResetFlowActive && canResetViaGoogle
        ? 'Buat Kata Sandi Baru'
        : 'Akun Pengguna'
      : authTab === 'login'
        ? 'Masuk ke GarisKode'
        : authTab === 'register'
          ? 'Buat Akun Baru'
          : authTab === 'forgot'
            ? 'Lupa Kata Sandi'
            : 'Atur Ulang Kata Sandi';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto ui-dropdown rounded-3xl shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b ui-divider flex items-center justify-between gap-3 sticky top-0 ui-dropdown z-10">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              {headerTitle}
            </h2>
            <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
              {storageMode === 'cloudflare-d1' ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>Sinkronisasi Cloudflare D1 Aktif</span>
                </>
              ) : (
                <>
                  <Server className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>Penyimpanan Server · Siap Cloudflare D1</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog akun"
            className="w-8 h-8 rounded-xl ui-btn ui-btn-ghost flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {isAuthLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Memeriksa sesi akun"
            className="p-5 space-y-4 animate-pulse"
          >
            <div className="ui-well rounded-2xl p-4 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[var(--panel-bg)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-36 rounded bg-[var(--panel-bg)]" />
                <div className="h-3 w-48 rounded bg-[var(--panel-bg)]" />
              </div>
            </div>
            <div className="h-11 rounded-xl bg-[var(--well-bg)]" />
            <div className="h-11 rounded-xl bg-[var(--well-bg)]" />
            <div className="h-11 rounded-xl bg-[var(--well-bg)]" />
          </div>
        ) : user && googleResetFlowActive && canResetViaGoogle ? (
          <div className="p-5 space-y-4">
            <div className="ui-well rounded-2xl p-4 flex items-center gap-3.5 border border-emerald-500/30">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-2xl object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl ui-btn-primary flex items-center justify-center text-sm font-bold text-white shrink-0">
                  {user.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('')}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-emerald-400">
                  Gmail Terverifikasi
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {user.email}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Silakan langsung masukkan kata sandi baru untuk akun ini.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-400"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleChangePasswordSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="google-reset-new-pw"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="google-reset-new-pw"
                    type="password"
                    required
                    minLength={8}
                    autoFocus
                    value={newPwDraft}
                    onChange={(e) => setNewPwDraft(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="google-reset-confirm-pw"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="google-reset-confirm-pw"
                    type="password"
                    required
                    minLength={8}
                    value={confirmNewPwDraft}
                    onChange={(e) => setConfirmNewPwDraft(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="w-full btn h-11 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary mt-1"
              >
                {savingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
              </button>
            </form>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  onDismissGoogleReset();
                  onClose();
                }}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Lewati, langsung masuk ke Studio
              </button>
            </div>
          </div>
        ) : user ? (
          <div className="p-5 space-y-5">
            {/* Signed-in Profile Card */}
            <div className="ui-well rounded-2xl p-4 flex items-center gap-3.5">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-2xl object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl ui-btn-primary flex items-center justify-center text-base font-bold text-white shrink-0">
                  {user.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('')}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {user.name}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">{user.email}</div>
                <div className="mt-1 text-[11px] font-medium text-[var(--accent-readable)]">
                  <span>{user.provider === 'google' ? 'Google OAuth' : 'Email & Kata Sandi'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>Peran: {user.role === 'admin' ? 'Admin Website' : 'Pengguna'}</span>
                </div>
              </div>
            </div>

            {/* Subscription Status Card */}
            <div className="ui-well rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 tabular-nums">
                  <Crown
                    className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">{formatRemainingPlanLabel(user)}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {user.role === 'admin' || user.isPremiumActive
                    ? 'Seluruh fitur Premium & ekspor profesional aktif di akun ini.'
                    : user.isPremiumExpired
                      ? 'Masa aktif Premium telah berakhir. Perpanjang untuk membuka fitur Pro.'
                      : 'Lihat pilihan paket Premium harian, bulanan, atau tahunan.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPricingModal();
                }}
                className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
              >
                {user.isPremiumActive ? 'Detail Paket' : 'Lihat Paket'}
              </button>
            </div>

            {user.role === 'admin' && (
              <div className="ui-well rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <ShieldCheck
                      className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Panel Pengaturan Admin</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Atur Google AdSense, Search Console, Analytics &amp; SEO domain.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPanel();
                  }}
                  className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary shrink-0"
                >
                  Buka Admin
                </button>
              </div>
            )}

            {user.role !== 'admin' && canClaimAdmin && (
              <div className="ui-well rounded-2xl p-3.5 space-y-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <ShieldCheck
                      className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Jadikan Akun Ini Admin Website</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    Belum ada Admin terdaftar. Klaim hak Admin sekarang untuk mengatur AdSense,
                    Google Search Console, dan SEO situs Anda.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={claimingAdmin}
                  onClick={async () => {
                    setClaimingAdmin(true);
                    setErrorMsg(null);
                    try {
                      await onClaimAdmin();
                      onNotify('Akses Admin berhasil diaktifkan pada akun ini.', 'success');
                      onClose();
                      onOpenAdminPanel();
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error ? err.message : 'Gagal mengklaim akses Admin.'
                      );
                    } finally {
                      setClaimingAdmin(false);
                    }
                  }}
                  className="w-full btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
                >
                  {claimingAdmin ? 'Mengaktifkan...' : 'Klaim Hak Admin Utama'}
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-400"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label
                  htmlFor="profile-name-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nama Tampilan
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="profile-name-input"
                    type="text"
                    value={profileNameDraft}
                    onChange={(e) => setProfileNameDraft(e.target.value)}
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl ui-input"
                    placeholder="Nama lengkap"
                  />
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="btn h-[42px] min-h-0 px-4 text-xs rounded-xl ui-btn ui-btn-primary"
                  >
                    {savingProfile ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </div>
            </form>

            {/* Change / Create Password section */}
            <div className="pt-2 border-t ui-divider space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>
                    {user.hasPassword !== false ? 'Kata Sandi Akun' : 'Tambah Kata Sandi Email'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowChangePassword((prev) => !prev);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                >
                  {showChangePassword
                    ? 'Tutup'
                    : user.hasPassword !== false
                      ? 'Ubah Kata Sandi'
                      : 'Buat Kata Sandi'}
                </button>
              </div>

              {showChangePassword && (
                <form
                  onSubmit={handleChangePasswordSubmit}
                  className="ui-well rounded-2xl p-3.5 space-y-2.5"
                >
                  {user.hasPassword !== false && !canResetViaGoogle && (
                    <div>
                      <label
                        htmlFor="profile-current-pw"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Kata Sandi Saat Ini
                      </label>
                      <input
                        id="profile-current-pw"
                        type="password"
                        required
                        value={currentPwDraft}
                        onChange={(e) => setCurrentPwDraft(e.target.value)}
                        placeholder="Masukkan kata sandi lama"
                        className="w-full px-3 py-2 text-xs rounded-xl ui-input"
                      />
                    </div>
                  )}
                  {canResetViaGoogle && (
                    <p className="text-[11px] text-emerald-400">
                      Verifikasi login Google aktif — langsung masukkan kata sandi baru.
                    </p>
                  )}
                  <div>
                    <label
                      htmlFor="profile-new-pw"
                      className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Kata Sandi Baru
                    </label>
                    <input
                      id="profile-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={newPwDraft}
                      onChange={(e) => setNewPwDraft(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full px-3 py-2 text-xs rounded-xl ui-input"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-confirm-new-pw"
                      className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Konfirmasi Kata Sandi Baru
                    </label>
                    <input
                      id="profile-confirm-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={confirmNewPwDraft}
                      onChange={(e) => setConfirmNewPwDraft(e.target.value)}
                      placeholder="Ulangi kata sandi baru"
                      className="w-full px-3 py-2 text-xs rounded-xl ui-input"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="w-full btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
                  >
                    {savingPassword ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}
                  </button>
                </form>
              )}
            </div>

            <div className="pt-3 border-t ui-divider flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--text-muted)]">
                Riwayat desain &amp; notifikasi tersimpan ke akun Anda.
              </span>
              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  onNotify('Anda telah keluar dari akun.', 'success');
                  onClose();
                }}
                className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary text-red-400 hover:border-red-400/60"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        ) : authTab === 'forgot' || authTab === 'reset' ? (
          <div className="p-5 space-y-4">
            <button
              type="button"
              onClick={() => switchAuthTab('login')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kembali ke Masuk</span>
            </button>

            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-400"
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300 leading-relaxed"
              >
                {infoMsg}
              </div>
            )}

            {authTab === 'forgot' ? (
              <div className="space-y-4">
                {/* Primary Reset Option: Login with Gmail / Google */}
                <div className="ui-well rounded-2xl p-4 space-y-3 border border-[var(--accent-readable)]/30">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                      Reset Cepat dengan Login Gmail
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                      Masuk dengan akun Gmail Anda untuk langsung verifikasi email dan membuat kata sandi baru tanpa kode manual.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleResetClick}
                    disabled={googlePending}
                    className="w-full h-11 px-4 rounded-xl ui-btn ui-btn-primary text-sm font-semibold justify-center"
                  >
                    <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.89c2.28-2.1 3.53-5.19 3.53-8.88z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.89-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.27v3.11A12 12 0 0 0 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.11z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.11c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                    <span>
                      {googlePending
                        ? 'Menghubungkan ke Gmail...'
                        : 'Masuk Gmail & Atur Sandi Baru'}
                    </span>
                  </button>

                  {showGoogleSetupHint && !googleOAuthConfigured && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-[var(--text-secondary)] space-y-1.5">
                      <p className="font-semibold text-amber-300">
                        Google OAuth belum aktif di server/domain ini:
                      </p>
                      <p>
                        Isi <code className="font-mono text-[var(--accent-readable)]">GOOGLE_CLIENT_ID</code> dan{' '}
                        <code className="font-mono text-[var(--accent-readable)]">GOOGLE_CLIENT_SECRET</code> sebagai{' '}
                        <strong>Secret</strong> di <strong>Cloudflare Worker → Settings → Variables and Secrets</strong> (atau AI Studio Secrets), lalu pastikan Redirect URI terdaftar:
                      </p>
                      <div className="flex items-center gap-1.5">
                        <code className="flex-1 truncate px-2 py-1 rounded-lg bg-black/25 font-mono text-[10px]">
                          {callbackUrl}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyCallback}
                          aria-label="Salin Redirect URI"
                          className="px-2 py-1 rounded-lg ui-btn ui-btn-secondary text-[10px]"
                        >
                          {copiedCallback ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t ui-divider" />
                  <span className="mx-3 text-[11px] text-[var(--text-muted)]">
                    atau pakai email / kode reset
                  </span>
                  <div className="flex-grow border-t ui-divider" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Alamat Email Akun
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        placeholder="nama@gariskode.my.id"
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full btn h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                  >
                    {submitting
                      ? 'Memproses...'
                      : emailResetConfigured
                        ? 'Kirim Kode Reset ke Email'
                        : 'Periksa Pemulihan / Pakai Kode Admin'}
                  </button>

                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => switchAuthTab('reset')}
                      className="text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                    >
                      Sudah punya Kode Reset 8 karakter? Masukkan kode →
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Alamat Email Akun
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={emailDraft}
                      onChange={(e) => setEmailDraft(e.target.value)}
                      placeholder="nama@gariskode.my.id"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-code"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Kode Reset (8 Karakter)
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    required
                    value={resetCodeDraft}
                    onChange={(e) => setResetCodeDraft(e.target.value.toUpperCase())}
                    placeholder="Contoh: A7K9M2PQ"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest uppercase rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      value={passwordDraft}
                      onChange={(e) => setPasswordDraft(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-confirm-password"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPasswordDraft}
                      onChange={(e) => setConfirmPasswordDraft(e.target.value)}
                      placeholder="Ulangi kata sandi baru"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full btn h-11 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary mt-1"
                >
                  {submitting ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}
                </button>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => switchAuthTab('forgot')}
                    className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Belum punya kode? Minta kode reset baru
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Google Sign-In Button */}
            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={googlePending}
              className="w-full h-11 px-4 rounded-xl ui-btn ui-btn-secondary text-sm font-semibold justify-center"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.89c2.28-2.1 3.53-5.19 3.53-8.88z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.89-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.27v3.11A12 12 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.11z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.11c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              <span>
                {googlePending ? 'Menghubungkan ke Google...' : 'Lanjutkan dengan Google'}
              </span>
            </button>

            {showGoogleSetupHint && !googleOAuthConfigured && (
              <div className="p-3 rounded-xl ui-well text-[11px] text-[var(--text-secondary)] space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  Konfigurasi Google OAuth diperlukan untuk tombol Google:
                </p>
                <p>
                  Tambahkan <code className="font-mono text-[var(--accent-readable)]">GOOGLE_CLIENT_ID</code> dan{' '}
                  <code className="font-mono text-[var(--accent-readable)]">GOOGLE_CLIENT_SECRET</code> di{' '}
                  <strong>Cloudflare Worker → Settings → Variables and Secrets</strong> (atau AI Studio Secrets), lalu daftarkan Redirect URI:
                </p>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 truncate px-2 py-1 rounded-lg bg-black/20 font-mono text-[10px]">
                    {callbackUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCallback}
                    className="px-2 py-1 rounded-lg ui-btn ui-btn-secondary text-[10px]"
                  >
                    {copiedCallback ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t ui-divider" />
              <span className="mx-3 text-[11px] text-[var(--text-muted)]">
                atau pakai email &amp; kata sandi
              </span>
              <div className="flex-grow border-t ui-divider" />
            </div>

            {/* Login vs Create Account Switcher */}
            <div className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => switchAuthTab('login')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  authTab === 'login'
                    ? 'ui-seg-active'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => switchAuthTab('register')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  authTab === 'register'
                    ? 'ui-seg-active'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Buat Akun
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-400"
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300"
              >
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {authTab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      placeholder="Raka Pratama"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Alamat Email
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    placeholder="nama@gariskode.my.id"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Kata Sandi
                  </label>
                  {authTab === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchAuthTab('forgot')}
                      className="text-[11px] font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    value={passwordDraft}
                    onChange={(e) => setPasswordDraft(e.target.value)}
                    placeholder={
                      authTab === 'register' ? 'Minimal 8 karakter' : 'Masukkan kata sandi'
                    }
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              {authTab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-password-confirm"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Konfirmasi Kata Sandi
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPasswordDraft}
                      onChange={(e) => setConfirmPasswordDraft(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full btn h-11 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary mt-1"
              >
                {submitting
                  ? 'Memproses...'
                  : authTab === 'login'
                    ? 'Masuk ke Akun'
                    : 'Buat Akun Sekarang'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
