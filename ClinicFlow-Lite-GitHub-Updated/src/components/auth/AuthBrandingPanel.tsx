import React from 'react';
import { Search, Calendar } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { BrandLogo } from '../common/BrandLogo';

export const AuthBrandingPanel: React.FC<{
  showBrandName?: boolean;
  onLogoClick?: () => void;
}> = ({ onLogoClick }) => {
  const { t, siteConfig, activeClinic, language } = useClinic();

  return (
    <div
      className="relative w-full h-full min-h-[540px] lg:min-h-[640px] overflow-hidden flex flex-col justify-between p-8 text-white select-none"
      style={{ backgroundColor: siteConfig.theme.bannerColor || '#204070' }}
    >
      {/* Concentric ripple arcs echoing the logo ring in cyan (#58c4d4) and subtle coral (#f0604c) */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div className="w-[380px] h-[380px] rounded-full border border-[#58c4d4]/25 absolute" />
        <div className="w-[520px] h-[520px] rounded-full border border-[#58c4d4]/15 absolute" />
        <div className="w-[660px] h-[660px] rounded-full border border-[#f0604c]/15 absolute" />
        <div className="w-[820px] h-[820px] rounded-full border border-white/10 absolute" />
      </div>

      {/* Top Brand Wordmark */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="text-lg font-bold tracking-tight text-white">
          {siteConfig.clinicBrandName}
        </span>
        <span className="text-[11px] font-semibold text-[#8ee3ef] bg-white/10 px-2.5 py-1 rounded-md border border-[#58c4d4]/30">
          {language === 'FR' ? 'Portail de réservation médicale' : 'Healthcare Booking Portal'}
        </span>
      </div>

      {/* Center Official Brand Logo Showcase */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto">
        <BrandLogo
          variant="hero"
          language={language}
          clinicLogo={siteConfig.clinicLogo || activeClinic?.clinicLogo}
          clinicName={activeClinic?.name}
          className="ring-2 ring-[#58c4d4]/35"
          onClick={onLogoClick}
          title={language === 'FR' ? "Retour à l'accueil" : 'Return to Home Screen'}
        />
      </div>

      {/* Bottom Info Highlights */}
      <div className="relative z-10 flex flex-col gap-2.5 max-w-[280px]">
        <div className="inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-white/10 backdrop-blur-xs border border-[#58c4d4]/25 text-white text-xs font-medium shadow-sm">
          <Search className="w-3.5 h-3.5 text-[#58c4d4] shrink-0" />
          <span>{t.auth.wellQualifiedDoctors}</span>
        </div>
        <div className="inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-white/10 backdrop-blur-xs border border-[#f0604c]/30 text-white text-xs font-medium shadow-sm">
          <Calendar className="w-3.5 h-3.5 text-[#f89b8e] shrink-0" />
          <span>{t.auth.bookAnAppointment}</span>
        </div>
      </div>
    </div>
  );
};
