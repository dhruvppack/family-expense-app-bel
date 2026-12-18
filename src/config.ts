// Settings that connect the app to Microsoft 365 – same Entra app registration and
// SharePoint library as Family Expense App - India. Env vars (VITE_*) can override them.

const env = import.meta.env;

export const config = {
  appName: 'Family Expense App',
  // Microsoft Entra app registration (PROPACK BV tenant) – shared with the India app
  clientId: (env.VITE_CLIENT_ID as string) || '91933921-fd38-4be6-9480-4f7c867db9c9',
  tenantId: (env.VITE_TENANT_ID as string) || '6520371b-0807-4468-832e-3676426d6993',
  scopes: ['Files.ReadWrite.All'],
  // "Family" SharePoint site → Documents library. The file is found by its path.
  driveId: (env.VITE_DRIVE_ID as string) || 'b!_sa5e4QnfkaX2QpSYnLoI24dylYrZVlJikhXOx3aL-6RF47EHy6cR5j80YC6If25',
  folderPath: (env.VITE_FOLDER as string) || 'Family Expense App - Belgium',
  workbookName: (env.VITE_WORKBOOK as string) || 'Family Expense App - Belgium.xlsx',
  /** Excel table on the main sheet */
  table: 'Expenses',
  /** sheet that holds app settings (categories, people, payment methods…) as JSON */
  settingsSheet: 'Settings',
};

/** Sample data only, nothing saved: open the app link with ?demo */
export const demoMode = !config.clientId || new URLSearchParams(location.search).has('demo');
