import { useCallback, useEffect, useState } from 'react';
import {
  cloneDefaultPremiumPackages,
  DEFAULT_FEATURE_ACCESS,
  DEFAULT_FEATURE_LOGIN_REQUIRED,
  DEFAULT_MENU_LOGIN_REQUIRED,
  DEFAULT_PAYMENT_CONTACT_NOTE,
} from '../../server/planHelpers';
import type { PublicSiteConfig } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

const DEFAULT_PUBLIC_CONFIG: PublicSiteConfig = {
  siteTitle: 'GarisKode — Generator Barcode',
  siteDescription:
    'Studio web generator barcode profesional dengan kustomisasi warna, pemeriksa kontras pemindaian, dan ekspor PNG resolusi tinggi serta vektor SVG.',
  canonicalUrl: 'https://gariskode.my.id',
  adsenseClientId: '',
  adsenseAutoAdsEnabled: true,
  adsenseSlotEnabled: false,
  adsenseBannerSlot: '',
  gaMeasurementId: '',
  announcementEnabled: false,
  announcementText: '',
  featureAccess: { ...DEFAULT_FEATURE_ACCESS },
  featureLoginRequired: { ...DEFAULT_FEATURE_LOGIN_REQUIRED },
  menuLoginRequired: { ...DEFAULT_MENU_LOGIN_REQUIRED },
  premiumPackages: cloneDefaultPremiumPackages(),
  paymentContactNote: DEFAULT_PAYMENT_CONTACT_NOTE,
  paymentContactUrl: '',
  apiEnabled: true,
  apiPublicEnabled: true,
  apiAllowKeyCreation: true,
  apiMaxKeysPerUser: 5,
  apiMaxKeysPerPremium: 15,
  apiPublicLimitPerMin: 60,
  apiUserLimitPerMin: 300,
  apiPremiumLimitPerMin: 1000,
};

export function useSiteConfig() {
  const [siteConfig, setSiteConfig] = useState<PublicSiteConfig>(DEFAULT_PUBLIC_CONFIG);
  const [loaded, setLoaded] = useState(false);

  const refreshSiteConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/site-config');
      if (!res.ok) {
        setLoaded(true);
        return;
      }
      const data = await parseApiJson<{ config?: PublicSiteConfig }>(res);
      if (data.config) {
        setSiteConfig({
          ...DEFAULT_PUBLIC_CONFIG,
          ...data.config,
          featureAccess: {
            ...DEFAULT_FEATURE_ACCESS,
            ...(data.config.featureAccess ?? {}),
          },
          featureLoginRequired: {
            ...DEFAULT_FEATURE_LOGIN_REQUIRED,
            ...(data.config.featureLoginRequired ?? {}),
          },
          menuLoginRequired: {
            ...DEFAULT_MENU_LOGIN_REQUIRED,
            ...(data.config.menuLoginRequired ?? {}),
          },
          premiumPackages: Array.isArray(data.config.premiumPackages)
            ? data.config.premiumPackages
            : DEFAULT_PUBLIC_CONFIG.premiumPackages,
        });
      }
    } catch {
      // Keep default site config cleanly
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshSiteConfig();
  }, [refreshSiteConfig]);

  useEffect(() => {
    if (siteConfig.siteTitle) {
      document.title = siteConfig.siteTitle;
    }
  }, [siteConfig.siteTitle]);

  return {
    siteConfig,
    loaded,
    setSiteConfig,
    refreshSiteConfig,
  };
}
