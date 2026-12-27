import React from 'react';
import attendlyLogo from '../theme/Attendly_logo.png';

interface BrandLogoProps {
  layout?: 'horizontal' | 'vertical';
  size?: 'sm' | 'md' | 'lg';
  hideTextOnRail?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  layout = 'horizontal',
  size = 'md',
  hideTextOnRail = false,
}) => {
  const iconSizes = {
    sm: 'w-9 h-9',
    md: 'w-10 h-10',
    lg: 'w-16 h-16',
  };

  const titleSizes = {
    sm: 'text-sm',
    md: 'text-[15px] sm:text-base',
    lg: 'text-2xl sm:text-3xl',
  };

  const subSizes = {
    sm: 'text-[10px]',
    md: 'text-[11px]',
    lg: 'text-xs',
  };

  const iconEl = (
    <img
      src={attendlyLogo}
      alt="Attendly logo"
      className={`${iconSizes[size]} object-contain shrink-0 select-none`}
    />
  );

  if (layout === 'vertical') {
    return (
      <div className="flex flex-col items-center text-center gap-2.5">
        {iconEl}
        <div className="leading-tight">
          <div className={`${titleSizes[size]} font-extrabold tracking-tight text-on-surface`}>
            Attendly
          </div>
          <div
            className={`${subSizes[size]} font-medium text-on-surface-variant tracking-wide mt-0.5`}
          >
            By New Career Point
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {iconEl}
      <div className={`min-w-0 leading-tight ${hideTextOnRail ? 'hidden lg:block' : ''}`}>
        <div className={`${titleSizes[size]} font-extrabold tracking-tight text-on-surface truncate`}>
          Attendly
        </div>
        <div className={`${subSizes[size]} font-medium text-on-surface-variant truncate mt-0.5`}>
          By New Career Point
        </div>
      </div>
    </div>
  );
};
