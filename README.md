# Family Expense App

Private family expense tracker for phone, iPad and PC. Open it in the browser and **Add to Home Screen** – it then runs like a normal app (full screen, own icon, works offline with the last synced data).

- React + TypeScript (Vite), installable web app (PWA)
- Sign in with Microsoft (MSAL, redirect flow)
- Data = one Excel file on SharePoint, read and written directly through Microsoft Graph. **No server in between** – the data only lives in SharePoint and on your devices.
- Fast: last data is cached on the device (IndexedDB), screens open instantly and sync in the background; saves are shown immediately and written to Excel right after (queued if offline).

Without a Client ID the app runs in **demo mode** with sample data on the device only.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # rules: income, fixed/variable, net spent, periods
npm run build      # production build in dist/
```

## Rules (from the design handover)

| Rule | How the app applies it |
|---|---|
| Fixed cost | Spent Via = **Bank Acc** (every other method is variable; income rows are neither) |
| Salary | Expense Category = Salary Received + Spent Via = Bank Acc → counts for the **next** month (switch in Settings) |
| Parentia | Parentia + Bank Acc → income, own month |
| Meal cheques | Sodexo + Sodexo, Monizze + Monizze → income, own month |
| Cash received | Received + Cash → income, own month |
| Money back | Any other row with Amount Received → net spent = Amount Spent − Amount Received |

## Excel file

Main sheet = Dhruv's sample layout, kept as an Excel **table named `Expenses`**, columns in this order:

`Date | Day | Person | Expense Category | Spent Via | Amount Received | Amount Spent | Place / Note`

No Entry ID column: edit and delete re-read the table and change the first row that matches all eight values. App settings (category colours, ★ favourites, people, payment methods, savings target) are stored as JSON in cell B1 of a sheet called `Settings` (created automatically).

## Going live – one-time setup

### 1. App registration (Microsoft Entra ID)
1. [entra.microsoft.com](https://entra.microsoft.com) → **App registrations** → **New registration**
2. Name `Family Expense App`, *Accounts in this organizational directory only*
3. Redirect URI: platform **Single-page application (SPA)**, `http://localhost:5173/` (add the live address later)
4. Copy **Application (client) ID** and **Directory (tenant) ID**
5. **API permissions** → Microsoft Graph → Delegated → `User.Read`, `Sites.ReadWrite.All` → *Grant admin consent*

### 2. Configure
Copy `.env.example` to `.env.local` and fill in `VITE_CLIENT_ID`, `VITE_TENANT_ID`, `VITE_SP_HOST` (e.g. `yourcompany.sharepoint.com`). Check `VITE_FILE_PATH` matches the workbook's place inside the Family site's Shared Documents.

### 3. Hosting (Azure Static Web Apps, free plan)
1. Azure portal → **Static Web Apps** → Create → Free plan → source **GitHub**, this repo, branch `main`
2. Build preset **React/Vite**: app location `/`, output `dist`
3. In the generated GitHub workflow, pass the `VITE_*` values as build env (they are public IDs, not secrets)
4. Add the site address (`https://<name>.azurestaticapps.net/`) as an extra SPA redirect URI in the app registration
5. Open the address on each phone/iPad → Share → **Add to Home Screen**
