import firebaseAppletConfig from '../../firebase-applet-config.json';

/**
 * Detecta o status da configuração do Firebase.
 * Prioriza o arquivo provisionado firebase-applet-config.json e mantém suporte
 * a variáveis de ambiente VITE_FIREBASE_* caso o projeto seja publicado externamente.
 */

export interface OnlineConfigStatus {
  configured: boolean;
  projectId: string;
  databaseId: string;
  adminEmailConfigured: boolean;
  dailyPacketLimit: number;
  missingFields: string[];
  source: 'applet-config' | 'env' | 'none';
}

export function getOnlineConfigStatus(): OnlineConfigStatus {
  const cfgProjectId = String(firebaseAppletConfig.projectId ?? '').trim();
  const cfgApiKey = String(firebaseAppletConfig.apiKey ?? '').trim();
  const cfgAuthDomain = String(firebaseAppletConfig.authDomain ?? '').trim();
  const cfgAppId = String(firebaseAppletConfig.appId ?? '').trim();
  const cfgDbId = String(firebaseAppletConfig.firestoreDatabaseId ?? '').trim();

  const hasAppletConfig =
    Boolean(cfgProjectId) &&
    cfgProjectId !== 'remixed-project-id' &&
    Boolean(cfgApiKey) &&
    Boolean(cfgAuthDomain) &&
    Boolean(cfgAppId);

  const rawLimit = Number(import.meta.env.VITE_YUKI_DAILY_PACKET_LIMIT ?? 250);
  const dailyPacketLimit =
    Number.isFinite(rawLimit) && rawLimit >= 10 && rawLimit <= 2000
      ? Math.round(rawLimit)
      : 250;

  if (hasAppletConfig) {
    return {
      configured: true,
      projectId: cfgProjectId,
      databaseId: cfgDbId || '(default)',
      adminEmailConfigured: true,
      dailyPacketLimit,
      missingFields: [],
      source: 'applet-config',
    };
  }

  const requiredEnvKeys = [
    ['VITE_FIREBASE_API_KEY', import.meta.env.VITE_FIREBASE_API_KEY],
    ['VITE_FIREBASE_AUTH_DOMAIN', import.meta.env.VITE_FIREBASE_AUTH_DOMAIN],
    ['VITE_FIREBASE_PROJECT_ID', import.meta.env.VITE_FIREBASE_PROJECT_ID],
    ['VITE_FIREBASE_APP_ID', import.meta.env.VITE_FIREBASE_APP_ID],
  ] as const;

  const missingFields: string[] = [];
  for (const [key, val] of requiredEnvKeys) {
    if (!String(val ?? '').trim()) missingFields.push(key);
  }

  const envProjectId = String(import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const envDbId = String(import.meta.env.VITE_FIREBASE_DATABASE_ID ?? '').trim();
  const adminEmail = String(import.meta.env.VITE_YUKI_ADMIN_EMAIL ?? '').trim();

  return {
    configured: missingFields.length === 0,
    projectId: envProjectId,
    databaseId: envDbId || '(default)',
    adminEmailConfigured: adminEmail.length > 0,
    dailyPacketLimit,
    missingFields,
    source: missingFields.length === 0 ? 'env' : 'none',
  };
}
