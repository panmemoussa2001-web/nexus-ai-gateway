import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/nexus';
import { NexusLogo } from './NexusLogo';

const PWA_COPY: Record<
  Language,
  {
    installBtn: string;
    iosBtn: string;
    iosTitle: string;
    iosStep1: string;
    iosStep2: string;
    close: string;
  }
> = {
  fr: {
    installBtn: 'Installer l’application',
    iosBtn: 'Ajouter à l’écran d’accueil',
    iosTitle: 'Installer NEXUS AI GATEWAY sur iPhone / iPad',
    iosStep1: '1. Appuyez sur le bouton Partager dans la barre Safari.',
    iosStep2: '2. Sélectionnez « Sur l’écran d’accueil » pour afficher l’icône officielle NEXUS.',
    close: 'Fermer',
  },
  en: {
    installBtn: 'Install App',
    iosBtn: 'Add to Home Screen',
    iosTitle: 'Install NEXUS AI GATEWAY on iPhone / iPad',
    iosStep1: '1. Tap the Share button in the Safari toolbar.',
    iosStep2: '2. Scroll down and tap Add to Home Screen.',
    close: 'Close',
  },
  es: {
    installBtn: 'Instalar aplicación',
    iosBtn: 'Añadir a pantalla de inicio',
    iosTitle: 'Instalar NEXUS AI GATEWAY en iPhone / iPad',
    iosStep1: '1. Toca el botón Compartir en la barra de Safari.',
    iosStep2: '2. Selecciona Añadir a pantalla de inicio.',
    close: 'Cerrar',
  },
  pt: {
    installBtn: 'Instalar aplicação',
    iosBtn: 'Adicionar ao ecrã inicial',
    iosTitle: 'Instalar NEXUS AI GATEWAY no iPhone / iPad',
    iosStep1: '1. Toque no botão Partilhar na barra do Safari.',
    iosStep2: '2. Selecione Adicionar ao ecrã inicial.',
    close: 'Fechar',
  },
  de: {
    installBtn: 'App installieren',
    iosBtn: 'Zum Home-Bildschirm',
    iosTitle: 'NEXUS AI GATEWAY auf iPhone / iPad installieren',
    iosStep1: '1. Tippen Sie in Safari auf das Teilen-Symbol.',
    iosStep2: '2. Wählen Sie „Zum Home-Bildschirm“.',
    close: 'Schließen',
  },
  it: {
    installBtn: 'Installa app',
    iosBtn: 'Aggiungi a schermata Home',
    iosTitle: 'Installa NEXUS AI GATEWAY su iPhone / iPad',
    iosStep1: '1. Tocca il pulsante Condividi nella barra di Safari.',
    iosStep2: '2. Seleziona Aggiungi a schermata Home.',
    close: 'Chiudi',
  },
  ar: {
    installBtn: 'تثبيت التطبيق',
    iosBtn: 'إضافة إلى الشاشة الرئيسية',
    iosTitle: 'تثبيت NEXUS AI GATEWAY على iPhone / iPad',
    iosStep1: '1. اضغط على زر المشاركة في شريط Safari.',
    iosStep2: '2. اختر «إضافة إلى الشاشة الرئيسية».',
    close: 'إغلاق',
  },
  zh: {
    installBtn: '安装应用',
    iosBtn: '添加到主屏幕',
    iosTitle: '在 iPhone / iPad 上安装 NEXUS AI GATEWAY',
    iosStep1: '1. 点击 Safari 工具栏中的“共享”按钮。',
    iosStep2: '2. 向下滚动并轻点“添加到主屏幕”。',
    close: '关闭',
  },
  ja: {
    installBtn: 'アプリをインストール',
    iosBtn: 'ホーム画面に追加',
    iosTitle: 'iPhone / iPad に NEXUS AI GATEWAY をインストール',
    iosStep1: '1. Safari ツールバーの「共有」ボタンをタップします。',
    iosStep2: '2. 「ホーム画面に追加」を選択します。',
    close: '閉じる',
  },
  tr: {
    installBtn: 'Uygulamayı yükle',
    iosBtn: 'Ana Ekrana Ekle',
    iosTitle: 'NEXUS AI GATEWAY iPhone / iPad kurulumu',
    iosStep1: '1. Safari araç çubuğundaki Paylaş düğmesine dokunun.',
    iosStep2: '2. Ana Ekrana Ekle seçeneğini seçin.',
    close: 'Kapat',
  },
  ru: {
    installBtn: 'Установить приложение',
    iosBtn: 'На экран «Домой»',
    iosTitle: 'Установить NEXUS AI GATEWAY на iPhone / iPad',
    iosStep1: '1. Нажмите кнопку «Поделиться» в Safari.',
    iosStep2: '2. Выберите «На экран „Домой“».',
    close: 'Закрыть',
  },
};

export const PWAInstallButton: React.FC<{
  language?: Language;
  compact?: boolean;
  className?: string;
}> = ({ language = 'fr', compact = false, className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const copy = PWA_COPY[language] ?? PWA_COPY.en;

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 transition-colors font-medium whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
        } ${className}`.trim()}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{copy.installBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1324] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-medium whitespace-nowrap ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
          } ${className}`.trim()}
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{copy.iosBtn}</span>
        </button>

        {showIOSGuide ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <NexusLogo size={36} showWordmark subtitle="PWA" />
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={copy.close}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                {copy.iosTitle}
              </h3>
              <div className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <p>{copy.iosStep1}</p>
                <p>{copy.iosStep2}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
              >
                {copy.close}
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return null;
};
