# Family Expense App – Belgium

Family expenses, income, money back and meal cheques, with a month/year dashboard and yearly reports. All data lives in one Excel file on the "Family" SharePoint site: `Documents / Family Expense App - Belgium / Family Expense App - Belgium.xlsx`.

**App link:** https://dhruvppack.github.io/family-expense-app-bel/
**Try it with sample data (nothing saved):** https://dhruvppack.github.io/family-expense-app-bel/?demo

Open the link on a phone or iPad → Share → **Add to Home Screen**. It then runs like a normal app.

Same setup as Family Expense App - India: the same Microsoft Entra app registration (PROPACK BV tenant), the same SharePoint library and GitHub Pages hosting. Every push to `main` rebuilds and republishes the link automatically (GitHub Actions, about 1–2 minutes).

- React + TypeScript (Vite), installable web app (PWA)
- Sign in with Microsoft (MSAL, redirect flow)
- Data = one Excel file on SharePoint, read and written directly through Microsoft Graph. **No server in between** – the data only lives in SharePoint and on your devices.
- Fast: last data is cached on the device (IndexedDB), screens open instantly and sync in the background; saves are shown immediately and written to Excel right after (queued if offline).

Add `?demo` to the link to run with sample data on the device only.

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
| Meal cheques | Sodexo + Sodexo, Monizze + Monizze → income, counts for the **next** month (like salary) |
| ECO cheques | ECO Cheques + ECO Cheques → income, own month |
| Money received | Received + any payment method → income, own month |
| Money back | Any other row with Amount Received → net spent = Amount Spent − Amount Received |

## Excel file

Main sheet = Dhruv's sample layout, kept as an Excel **table named `Expenses`**, columns in this order:

`Date | Day | Person | Expense Category | Spent Via | Amount Received | Amount Spent | Place / Note`

No Entry ID column: edit and delete re-read the table and change the first row that matches all eight values. App settings (category colours, ★ favourites, people, payment methods, savings target) are stored as JSON in cell B1 of a sheet called `Settings` (created automatically).

## Settings (`src/config.ts`)
Entra client ID and tenant ID (shared with the India app), the SharePoint drive ID, folder and workbook name.

## One-time setup
1. **Redirect address** – in [Entra admin center](https://entra.microsoft.com) → App registrations → the Family Expense app (client ID `91933921-…`) → Authentication → *Single-page application* → add `https://dhruvppack.github.io/family-expense-app-bel/`.
2. **GitHub Pages** – repository Settings → Pages → Source: **GitHub Actions**.
