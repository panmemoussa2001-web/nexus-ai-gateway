import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { Language } from '../types/nexus';

const OFFLINE_TEXT: Record<Language, string> = {
  fr: 'Mode hors ligne — Données mises en cache actives',
  en: 'Offline Mode — Cached view active',
  es: 'Modo sin conexión — Datos en caché activos',
  pt: 'Modo offline — Dados em cache ativos',
  de: 'Offline-Modus — Zwischengespeicherte Daten aktiv',
  it: 'Modalità offline — Dati in cache attivi',
  ar: 'وضع عدم الاتصال — يتم استخدام البيانات المخزنة مؤقتًا',
  zh: '离线模式 — 正在使用缓存视图',
  ja: 'オフラインモード — キャッシュデータを表示中',
  tr: 'Çevrimdışı mod — Önbelleğe alınmış veriler kullanılıyor',
  ru: 'Автономный режим — Используются кэшированные данные',
};

export const OfflineIndicator: React.FC<{ language?: Language }> = ({ language = 'fr' }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{OFFLINE_TEXT[language] ?? OFFLINE_TEXT.en}</span>
    </div>
  );
};
