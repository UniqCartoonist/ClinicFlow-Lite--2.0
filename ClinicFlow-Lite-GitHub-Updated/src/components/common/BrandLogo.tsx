import React from 'react';

export const BRAND_LOGO_SRC = '/assets/aistudio/Canva__1__ed235bf3.png';

interface BrandLogoProps {
  variant?: 'sidebar' | 'hero' | 'mobile' | 'modal' | 'compact';
  alt?: string;
  clinicLogo?: string;
  clinicName?: string;
  className?: string;
  onClick?: () => void;
  title?: string;
  language?: 'EN' | 'FR';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'sidebar',
  alt,
  clinicLogo,
  clinicName,
  className = '',
  onClick,
  title,
  language = 'EN',
}) => {
  const hasClinicLogo = Boolean(clinicLogo && clinicLogo.trim().length > 0);
  const resolvedAlt =
    alt ||
    (language === 'FR'
      ? 'ClinicFlow Lite — Éclairer l’avenir de la prise de rendez-vous médicaux'
      : 'ClinicFlow Lite — Lighting a future of healthcare booking');
  const defaultTitle =
    title || (language === 'FR' ? 'Retour au tableau de bord' : 'Return to Home / Dashboard');

  const renderContainer = (boxClasses: string, imgClasses: string, clinicImgClasses: string) => {
    const content = (
      <div className="flex items-center justify-center gap-2 w-full h-full px-1">
        <img
          src={BRAND_LOGO_SRC}
          alt={resolvedAlt}
          className={`${imgClasses} object-contain select-none shrink-0`}
        />
        {hasClinicLogo && (
          <>
            <span className="h-6 w-px bg-slate-200 shrink-0" aria-hidden="true" />
            <img
              src={clinicLogo}
              alt={
                clinicName
                  ? `${clinicName} ${language === 'FR' ? 'logo' : 'logo'}`
                  : language === 'FR'
                  ? 'Logo de la clinique'
                  : 'Clinic logo'
              }
              className={`${clinicImgClasses} object-contain select-none shrink-0 rounded`}
            />
          </>
        )}
      </div>
    );

    if (onClick) {
      return (
        <button
          type="button"
          onClick={onClick}
          title={defaultTitle}
          aria-label={defaultTitle}
          className={`${boxClasses} cursor-pointer transition-transform hover:scale-[1.03] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cf-primary)] ${className}`}
        >
          {content}
        </button>
      );
    }

    return <div className={`${boxClasses} ${className}`}>{content}</div>;
  };

  if (variant === 'hero') {
    return renderContainer(
      'w-72 sm:w-80 h-44 bg-white rounded-3xl shadow-2xl border border-white/40 overflow-hidden flex items-center justify-center px-3',
      hasClinicLogo ? 'w-36 h-36' : 'w-80 h-80 max-w-none',
      'max-h-24 max-w-[110px]'
    );
  }

  if (variant === 'mobile') {
    return renderContainer(
      'w-52 sm:w-56 max-w-full h-20 sm:h-24 bg-white rounded-2xl border border-slate-100 overflow-hidden flex items-center justify-center px-2',
      hasClinicLogo ? 'w-24 sm:w-28 h-20 sm:h-24' : 'w-48 sm:w-56 h-48 sm:h-56 max-w-none',
      'max-h-12 sm:max-h-14 max-w-[68px] sm:max-w-[76px]'
    );
  }

  if (variant === 'modal') {
    return renderContainer(
      'w-32 h-14 bg-white rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 px-2',
      hasClinicLogo ? 'w-16 h-14' : 'w-32 h-32 max-w-none',
      'max-h-10 max-w-[52px]'
    );
  }

  if (variant === 'compact') {
    return renderContainer(
      `${hasClinicLogo ? 'w-24 sm:w-32' : 'w-16 sm:w-20'} h-10 sm:h-11 bg-white rounded-lg border border-slate-200/80 overflow-hidden flex items-center justify-center shrink-0 px-1`,
      hasClinicLogo ? 'w-11 sm:w-14 h-9 sm:h-11' : 'w-20 sm:w-24 h-20 sm:h-24 max-w-none',
      'max-h-7 sm:max-h-8 max-w-[36px] sm:max-w-[44px]'
    );
  }

  return renderContainer(
    `${hasClinicLogo ? 'w-52' : 'w-44'} h-[70px] bg-white rounded-xl overflow-hidden flex items-center justify-center shrink-0 px-2`,
    hasClinicLogo ? 'w-24 h-20' : 'w-40 h-40 max-w-none',
    'max-h-12 max-w-[74px]'
  );
};
