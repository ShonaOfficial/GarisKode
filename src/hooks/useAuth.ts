import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthUser, StorageMode } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  canClaimAdmin: boolean;
  canResetViaGoogle: boolean;
  storageMode: StorageMode;
  googleOAuthConfigured: boolean;
  emailResetConfigured: boolean;
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    canClaimAdmin: false,
    canResetViaGoogle: false,
    storageMode: 'local-server',
    googleOAuthConfigured: false,
    emailResetConfigured: false,
  });
  const [googlePending, setGooglePending] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      if (!res.ok) {
        setState((prev) => ({ ...prev, user: null, loading: false }));
        return null;
      }
      const data = await parseApiJson<{
        authenticated: boolean;
        user: AuthUser | null;
        canClaimAdmin?: boolean;
        canResetViaGoogle?: boolean;
        storageMode?: StorageMode;
        googleOAuthConfigured?: boolean;
        emailResetConfigured?: boolean;
      }>(res);
      setState({
        user: data.authenticated ? data.user : null,
        loading: false,
        canClaimAdmin: Boolean(data.canClaimAdmin),
        canResetViaGoogle: Boolean(data.authenticated && data.canResetViaGoogle),
        storageMode: data.storageMode === 'cloudflare-d1' ? 'cloudflare-d1' : 'local-server',
        googleOAuthConfigured: Boolean(data.googleOAuthConfigured),
        emailResetConfigured: Boolean(data.emailResetConfigured),
      });
      return data.authenticated ? data.user : null;
    } catch {
      setState((prev) => ({ ...prev, loading: false }));
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const registerWithEmail = useCallback(
    async (payload: { name: string; email: string; password: string }) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{
        user?: AuthUser;
        canClaimAdmin?: boolean;
        storageMode?: StorageMode;
        error?: string;
      }>(res);
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Gagal membuat akun baru.');
      }
      setState((prev) => ({
        ...prev,
        user: data.user ?? null,
        loading: false,
        canClaimAdmin:
          typeof data.canClaimAdmin === 'boolean' ? data.canClaimAdmin : prev.canClaimAdmin,
        storageMode: data.storageMode === 'cloudflare-d1' ? 'cloudflare-d1' : prev.storageMode,
      }));
      return data.user;
    },
    []
  );

  const loginWithEmail = useCallback(
    async (payload: { email: string; password: string }) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{
        user?: AuthUser;
        canClaimAdmin?: boolean;
        storageMode?: StorageMode;
        error?: string;
      }>(res);
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Gagal masuk ke akun.');
      }
      setState((prev) => ({
        ...prev,
        user: data.user ?? null,
        loading: false,
        canClaimAdmin:
          typeof data.canClaimAdmin === 'boolean' ? data.canClaimAdmin : prev.canClaimAdmin,
        storageMode: data.storageMode === 'cloudflare-d1' ? 'cloudflare-d1' : prev.storageMode,
      }));
      return data.user;
    },
    []
  );

  const claimAdminAccess = useCallback(async () => {
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      credentials: 'include',
    });
    const data = await parseApiJson<{
      user?: AuthUser;
      canClaimAdmin?: boolean;
      error?: string;
    }>(res);
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Gagal mengklaim akses Admin.');
    }
    setState((prev) => ({
      ...prev,
      user: data.user ?? prev.user,
      canClaimAdmin: Boolean(data.canClaimAdmin),
    }));
    return data.user;
  }, []);

  const updateProfileName = useCallback(async (name: string) => {
    const res = await fetch('/api/auth/profile', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const data = await parseApiJson<{ user?: AuthUser; error?: string }>(res);
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Gagal memperbarui nama.');
    }
    setState((prev) => ({ ...prev, user: data.user ?? prev.user }));
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setState((prev) => ({ ...prev, user: null, canResetViaGoogle: false }));
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await parseApiJson<{
      ok?: boolean;
      emailConfigured?: boolean;
      message?: string;
      error?: string;
    }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Gagal meminta reset kata sandi.');
    }
    return {
      emailConfigured: Boolean(data.emailConfigured),
      message: data.message || 'Permintaan reset diproses.',
    };
  }, []);

  const confirmPasswordReset = useCallback(
    async (payload: { email: string; code: string; newPassword: string }) => {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{ ok?: boolean; message?: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mereset kata sandi.');
      }
      return data.message || 'Kata sandi berhasil diperbarui.';
    },
    []
  );

  const changePassword = useCallback(
    async (payload: { currentPassword?: string; newPassword: string }) => {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{ ok?: boolean; user?: AuthUser; error?: string }>(res);
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Gagal mengubah kata sandi.');
      }
      setState((prev) => ({ ...prev, user: data.user ?? prev.user }));
      return data.user;
    },
    []
  );

  const resetPasswordViaGoogle = useCallback(async (newPassword: string) => {
    const res = await fetch('/api/auth/reset-via-google', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
    const data = await parseApiJson<{ ok?: boolean; user?: AuthUser; error?: string }>(res);
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Gagal menyimpan kata sandi baru.');
    }
    setState((prev) => ({
      ...prev,
      user: data.user ?? prev.user,
      canResetViaGoogle: false,
    }));
    return data.user;
  }, []);

  const startGoogleLogin = useCallback(
    async (callbacks?: {
      onSuccess?: (user: AuthUser | null) => void;
      onError?: (message: string, needsConfig?: boolean) => void;
    }) => {
      setGooglePending(true);
      try {
        const res = await fetch('/api/auth/google/url', { credentials: 'include' });
        const data = await parseApiJson<{
          url?: string;
          error?: string;
          code?: string;
        }>(res);

        if (!res.ok || !data.url) {
          setGooglePending(false);
          callbacks?.onError?.(
            data.error || 'Google OAuth belum siap.',
            data.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
          );
          return;
        }

        const popup = window.open(
          data.url,
          'gariskode_google_oauth',
          'width=540,height=680'
        );
        if (!popup) {
          setGooglePending(false);
          callbacks?.onError?.(
            'Popup diblokir browser. Izinkan jendela popup untuk masuk dengan Google.'
          );
          return;
        }

        popupRef.current = popup;

        const handleMessage = async (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (!popupRef.current || event.source !== popupRef.current) return;

          if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
            cleanup();
            const loggedUser = await refreshSession();
            setGooglePending(false);
            callbacks?.onSuccess?.(loggedUser);
          } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
            cleanup();
            setGooglePending(false);
            callbacks?.onError?.(
              typeof event.data.error === 'string'
                ? event.data.error
                : 'Autentikasi Google dibatalkan atau gagal.'
            );
          }
        };

        const cleanup = () => {
          window.removeEventListener('message', handleMessage);
          stopPolling();
          popupRef.current = null;
        };

        window.addEventListener('message', handleMessage);
        stopPolling();
        pollTimerRef.current = window.setInterval(async () => {
          if (!popup.closed) return;
          cleanup();
          const loggedUser = await refreshSession();
          setGooglePending(false);
          if (loggedUser) {
            callbacks?.onSuccess?.(loggedUser);
          }
        }, 500);
      } catch (err) {
        setGooglePending(false);
        callbacks?.onError?.(
          err instanceof Error ? err.message : 'Gagal memulai login Google.'
        );
      }
    },
    [refreshSession, stopPolling]
  );

  useEffect(() => {
    return () => {
      stopPolling();
    };
  }, [stopPolling]);

  return {
    user: state.user,
    loading: state.loading,
    isAuthLoading: state.loading,
    canClaimAdmin: state.canClaimAdmin,
    canResetViaGoogle: state.canResetViaGoogle,
    storageMode: state.storageMode,
    googleOAuthConfigured: state.googleOAuthConfigured,
    emailResetConfigured: state.emailResetConfigured,
    googlePending,
    refreshSession,
    registerWithEmail,
    loginWithEmail,
    startGoogleLogin,
    claimAdminAccess,
    updateProfileName,
    requestPasswordReset,
    confirmPasswordReset,
    changePassword,
    resetPasswordViaGoogle,
    logout,
  };
}
