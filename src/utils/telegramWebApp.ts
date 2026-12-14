export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: {
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || null;
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function getTelegramUser(): TelegramWebAppUser | null {
  return getTelegramWebApp()?.initDataUnsafe?.user || null;
}

export function isTelegramMiniAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (getTelegramInitData().length > 0) return true;
  if (window.location.pathname.startsWith('/mini-app')) return true;
  const params = new URLSearchParams(window.location.search);
  return params.get('miniapp') === '1' || params.has('tgWebAppData');
}

export function initTelegramMiniApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready?.();
    tg.expand?.();
    tg.setHeaderColor?.('#F3F8FC');
    tg.setBackgroundColor?.('#FFFFFF');
  } catch {
    // Ignore SDK methods unsupported on older Telegram clients
  }
}

export function triggerTelegramHaptic(type: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred?.(type);
  } catch {
    // No-op outside Telegram
  }
}
