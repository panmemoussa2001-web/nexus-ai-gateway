import React from 'react';
import appIconImg from '../../assets/images/mf_app_icon_1797778679613.jpg';

interface MoneyFlowLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
  logoUrl?: string;
  platformName?: string;
  slogan?: string;
}

export const MoneyFlowLogo: React.FC<MoneyFlowLogoProps> = ({
  size = 'md',
  showTagline = false,
  inverted = false,
  logoUrl,
  platformName = 'MONEYFLOW GLOBAL',
  slogan = 'Your Skills. Your Opportunities. Your Income.',
}) => {
  const iconClass =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-12 w-12 rounded-xl' : 'h-9 w-9 rounded-xl';
  const titleClass =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-[15px]';

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <img
        src={logoUrl && logoUrl !== '/icon.svg' ? logoUrl : appIconImg}
        alt={platformName}
        className={`${iconClass} object-cover ring-1 ring-[#16C7B2]/30 shrink-0`}
        referrerPolicy="no-referrer"
      />
      <div className="flex flex-col leading-tight min-w-0">
        <span
          className={`font-display font-extrabold tracking-tight whitespace-nowrap ${titleClass} ${
            inverted ? 'text-white' : 'text-[#101B35] dark:text-white'
          }`}
        >
          {platformName.includes('GLOBAL') ? (
            <>
              MONEYFLOW <span className="text-[#16C7B2]">GLOBAL</span>
            </>
          ) : (
            platformName
          )}
        </span>
        {showTagline && (
          <span
            className={`text-[10.5px] font-medium truncate ${
              inverted ? 'text-slate-300' : 'text-slate-500 dark:text-slate-300'
            }`}
          >
            {slogan}
          </span>
        )}
      </div>
    </div>
  );
};
