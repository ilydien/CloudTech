# Infra — Azure hardening (`Kelompok_3_Project`)

Folder ini berisi **Bicep** untuk resource pendukung yang idempoten. Resource utama
(storage, Function, ACA env/jobs, ACR, Log Analytics, action group, Key Vault,
Synapse) sudah dibuat dan direferensikan sebagai `existing`.

## Cakupan `main.bicep`

- Diagnostic settings:
  - `diag-blob` → `saihsgkel3/blobServices/default`
  - `diag-fn` → `fn-ihsg-kel3`
  - `diag-aca` → `cae-ihsg-std`
  - `diag-acr` → `acrihsgkel3`
- Budget `budget-ihsg-80` (USD 80, alert 50/80/100%)
- Resource locks `lock-storage`, `lock-acr` (`CanNotDelete`)

Tidak didefinisikan ulang: Key Vault, alert rules, Synapse, dan resource utama
lainnya (memakai `existing`).

## Deploy

```bash
cd CloudTech
az bicep build --file infra/main.bicep --outdir /tmp/opencode
az deployment group what-if -g Kelompok_3_Project -f infra/main.bicep --no-prompt
az deployment group create  -g Kelompok_3_Project -f infra/main.bicep --no-prompt
```

## Key Vault

`kv-ihsg-kel3` (RBAC + purge protection). Secret yang tersimpan:

| Secret | Dipakai oleh |
|---|---|
| `admin-token` | Function `ADMIN_TOKEN` |
| `auth-secret` | UI `AUTH_SECRET` |
| `auth-users` | UI `AUTH_USERS` |
| `synapse-sql-admin-password` | SQL admin Synapse |
| `synapse-master-key` | Database master key `ihsg_lakehouse` |

Function dan UI memakai **Key Vault reference** dengan Managed Identity
(`Key Vault Secrets User`).

## Synapse Serverless

- Workspace: `syn-ihsg-kel3` (`eastasia`)
- Endpoint: `syn-ihsg-kel3-ondemand.sql.azuresynapse.net`
- Database: `ihsg_lakehouse`
- View: `gold.v_forecast`, `gold.v_metrics`, `gold.v_runs`, `silver.v_panel`
- Power BI: connect ke endpoint di atas, database `ihsg_lakehouse`.

## CI/CD

Workflow:
- `.github/workflows/ci.yml` — lint, pytest, bundle Function.
- `.github/workflows/cd.yml` — build ACR, update jobs, deploy Function, smoke test.

**CD belum aktif** karena pembuatan Entra ID app registration diblokir
(`Insufficient privileges`). Setelah admin membuat app `gh-ihsg-deploy` dan
federated credential untuk `repo:ilydien/CloudTech:ref:refs/heads/master`,
tambahkan GitHub Secrets:

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`
- `FUNCTION_KEY`

Jangan memakai client secret; gunakan OIDC federated credential.
