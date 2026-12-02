import React, { useState } from 'react';
import { Download, Share, WifiOff, X, Smartphone, Copy, Check, PlusSquare } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useClinic } from '../../context/ClinicContext';

export const OfflineIndicator: React.FC = () => {
  const { isOnline } = usePWAInstall();
  const { language } = useClinic();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {language === 'FR'
          ? 'Vous êtes actuellement hors ligne. Consultation des données enregistrées — reconnectez-vous pour réserver ou envoyer des alertes.'
          : 'You are currently offline. Viewing saved clinic details — reconnect to book appointments or send notifications.'}
      </span>
    </div>
  );
};

export const PWAInstallButton: React.FC<{
  compact?: boolean;
  alwaysShowGuide?: boolean;
}> = ({ compact = false, alwaysShowGuide = false }) => {
  const { canInstallNative, isInstalled, isIOS, isIOSSafari, promptInstall } = usePWAInstall();
  const { language } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled && !alwaysShowGuide) return null;
  if (!canInstallNative && !isIOS && !alwaysShowGuide) return null;

  const handleClick = async () => {
    if (canInstallNative) {
      await promptInstall();
    } else {
      setIosGuideOpen(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      const targetUrl = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard fallback ignored if blocked by browser
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 transition min-h-[40px]'
            : 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--cf-primary)]/40 bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] hover:brightness-95 text-xs sm:text-sm font-bold transition min-h-[44px]'
        }
      >
        {canInstallNative ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" />
        )}
        <span>
          {canInstallNative
            ? compact
              ? tr('Install App', "Installer l'app")
              : tr('Install ClinicFlow App', "Installer l'application ClinicFlow")
            : compact
            ? tr('Get iPhone App', 'App iPhone')
            : tr('Add to iPhone Home Screen', "Ajouter à l'écran d'accueil iPhone")}
        </span>
      </button>

      {iosGuideOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative space-y-4">
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label={tr('Close install instructions', "Fermer les instructions d'installation")}
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 pr-6">
              <div className="w-11 h-11 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Get ClinicFlow on Your iPhone', 'Installer ClinicFlow sur votre iPhone')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Installs as a full-screen iPhone Home Screen app (PWA)',
                    "S'installe en plein écran sur l'écran d'accueil iPhone (PWA)"
                  )}
                </p>
              </div>
            </div>

            {isIOS && !isIOSSafari && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                {language === 'FR' ? (
                  <>
                    <strong>Astuce :</strong> Vous utilisez un navigateur intégré. Copiez le lien ci-dessous et ouvrez-le dans <strong>Safari</strong> pour installer l'application sur l'écran d'accueil.
                  </>
                ) : (
                  <>
                    <strong>Tip:</strong> You appear to be in an in-app browser or non-Safari browser. Copy the link below and open it in <strong>Safari</strong> for the cleanest iPhone Home Screen installation.
                  </>
                )}
              </div>
            )}

            <ol className="text-xs sm:text-sm text-slate-700 space-y-3 list-decimal pl-5 leading-relaxed">
              {language === 'FR' ? (
                <>
                  <li>
                    Ouvrez ce lien dans <strong>Safari</strong> sur votre iPhone.
                  </li>
                  <li>
                    Appuyez sur le bouton{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900">
                      <Share className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                      Partager
                    </span>{' '}
                    dans la barre inférieure de Safari.
                  </li>
                  <li>
                    Faites défiler vers le bas et appuyez sur{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900">
                      <PlusSquare className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                      Sur l'écran d'accueil
                    </span>
                    , puis touchez <strong>Ajouter</strong>.
                  </li>
                  <li>
                    Ouvrez <strong>ClinicFlow</strong> depuis votre écran d'accueil — l'app fonctionne en plein écran avec son propre icône, mode hors ligne et notifications iOS 16.4+.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    Open this app link in <strong>Safari</strong> on your iPhone.
                  </li>
                  <li>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900">
                      <Share className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                      Share
                    </span>{' '}
                    button at the bottom bar of Safari.
                  </li>
                  <li>
                    Scroll down and tap{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900">
                      <PlusSquare className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                      Add to Home Screen
                    </span>
                    , then tap <strong>Add</strong>.
                  </li>
                  <li>
                    Open <strong>ClinicFlow</strong> from your Home Screen — it runs full-screen with its own icon, offline shell, and iOS 16.4+ notification support.
                  </li>
                </>
              )}
            </ol>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>{tr('Link Copied', 'Lien copié')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{tr('Copy App Link', "Copier le lien de l'app")}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[var(--cf-button)] text-white text-xs sm:text-sm font-bold"
              >
                {tr('Got It', 'Compris')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
