import { useCallback, useEffect, useState } from 'react';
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
        setSiteConfig(data.config);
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
