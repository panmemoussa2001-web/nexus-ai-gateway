import React from 'react';
import { useNexus } from '../state/NexusContext';
import { PageId } from '../types/nexus';
import { NexusLogo } from './NexusLogo';

export const PublicFooter: React.FC = () => {
  const { navigate, t, settings } = useNexus();
  const links: Array<{ id: PageId; label: string }> = [
    { id: 'features', label: t.nav.features },
    { id: 'pricing', label: t.nav.pricing },
    { id: 'documentation', label: t.nav.documentation },
    { id: 'support', label: t.nav.support },
    { id: 'about', label: t.nav.about },
  ];

  return (
    <footer className="border-t border-slate-200 dark:border-white/10">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5">
          <NexusLogo size={22} />
          <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">{settings.appName}</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500 dark:text-slate-400">
          {links.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => navigate(l.id)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {l.label}
            </button>
          ))}
        </nav>
      </div>
    </footer>
  );
};
