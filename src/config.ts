// App configuration. Values come from Vite env vars (see .env.example).
// When no Client ID is set the app runs in DEMO MODE with sample data only.

const env = import.meta.env;

export const config = {
  clientId: (env.VITE_CLIENT_ID as string) || '',
  tenantId: (env.VITE_TENANT_ID as string) || 'organizations',
  /** e.g. contoso.sharepoint.com */
  spHost: (env.VITE_SP_HOST as string) || 'propac2805.sharepoint.com',
  /** server-relative site path, e.g. /sites/Family */
  sitePath: (env.VITE_SITE_PATH as string) || '/sites/Family',
  /** path of the workbook inside the site's "Shared Documents" library */
  filePath:
    (env.VITE_FILE_PATH as string) ||
    'Family Expense App - Belgium/Family Expense App - Belgium.xlsx',
  /** Excel table on the main sheet */
  table: (env.VITE_TABLE as string) || 'Expenses',
  /** sheet that holds app settings (categories, people, payment methods…) as JSON */
  settingsSheet: (env.VITE_SETTINGS_SHEET as string) || 'Settings',
};

export const demoMode = !config.clientId;
