targetScope = 'resourceGroup'

// -----------------------------------------------------------------------------
// IHSG Azure hardening — supporting resources
//
// File ini sengaja memakai `existing` untuk resource yang sudah berjalan
// (storage, function, ACA env, ACR, Log Analytics, action group, Key Vault),
// lalu mendefinisikan resource pendukung yang idempoten:
//   - diagnostic settings
//   - budget
//   - resource locks
//
// Alert rules `alert-fn-5xx` dan `alert-job-failed` sudah dibuat manual dan
// tidak didefinisikan ulang di sini agar tidak menimpa konfigurasi yang ada.
//
// Deploy:
//   az deployment group what-if -g Kelompok_3_Project -f infra/main.bicep
//   az deployment group create   -g Kelompok_3_Project -f infra/main.bicep
// -----------------------------------------------------------------------------

@description('Nama storage account Medallion.')
param storageAccountName string = 'saihsgkel3'

@description('Nama Function App.')
param functionAppName string = 'fn-ihsg-kel3'

@description('Nama Container Apps Environment.')
param containerAppEnvName string = 'cae-ihsg-std'

@description('Nama Azure Container Registry.')
param acrName string = 'acrihsgkel3'

@description('Nama Log Analytics workspace.')
param logAnalyticsName string = 'log-ihsg-kel3'

@description('Nama action group notifikasi.')
param actionGroupName string = 'ag-ihsg-notification'

@description('Nama Key Vault yang sudah dibuat.')
param keyVaultName string = 'kv-ihsg-kel3'

@description('Batas budget bulanan (USD).')
param budgetAmount int = 80

@description('Email penerima notifikasi budget.')
param budgetEmails array = [
  'yoekepertiwi@gmail.com'
  'fadzakin@gmail.com'
  'akbardian64@gmail.com'
  'annsignificount@gmail.com'
]

// -----------------------------------------------------------------------------
// Existing resources
// -----------------------------------------------------------------------------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageAccountName
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' existing = {
  parent: storage
  name: 'default'
}

resource functionApp 'Microsoft.Web/sites@2024-04-01' existing = {
  name: functionAppName
}

resource containerAppEnv 'Microsoft.App/managedEnvironments@2024-03-01' existing = {
  name: containerAppEnvName
}

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: acrName
}

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' existing = {
  name: logAnalyticsName
}

resource actionGroup 'Microsoft.Insights/actionGroups@2023-01-01' existing = {
  name: actionGroupName
}

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: keyVaultName
}

// -----------------------------------------------------------------------------
// Diagnostic settings
// -----------------------------------------------------------------------------
resource diagBlob 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'diag-blob'
  scope: blobService
  properties: {
    workspaceId: logAnalytics.id
    logs: [
      { category: 'StorageRead', enabled: true }
      { category: 'StorageWrite', enabled: true }
      { category: 'StorageDelete', enabled: true }
    ]
    metrics: [
      { category: 'Transaction', enabled: true }
      { category: 'Capacity', enabled: true }
    ]
  }
}

resource diagFunction 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'diag-fn'
  scope: functionApp
  properties: {
    workspaceId: logAnalytics.id
    logs: [
      { category: 'FunctionAppLogs', enabled: true }
    ]
    metrics: [
      { category: 'AllMetrics', enabled: true }
    ]
  }
}

resource diagContainerApps 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'diag-aca'
  scope: containerAppEnv
  properties: {
    workspaceId: logAnalytics.id
    logs: [
      { category: 'ContainerAppSystemLogs', enabled: true }
    ]
    metrics: [
      { category: 'AllMetrics', enabled: true }
    ]
  }
}

resource diagAcr 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'diag-acr'
  scope: acr
  properties: {
    workspaceId: logAnalytics.id
    logs: [
      { category: 'ContainerRegistryLoginEvents', enabled: true }
      { category: 'ContainerRegistryRepositoryEvents', enabled: true }
    ]
    metrics: [
      { category: 'AllMetrics', enabled: true }
    ]
  }
}

// -----------------------------------------------------------------------------
// Budget
// -----------------------------------------------------------------------------
resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'budget-ihsg-80'
  properties: {
    category: 'Cost'
    amount: budgetAmount
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: '2026-12-01T00:00:00Z'
      endDate: '2027-12-31T00:00:00Z'
    }
    notifications: {
      actual_GreaterThan_50_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 50
        thresholdType: 'Actual'
        contactEmails: budgetEmails
        contactGroups: [actionGroup.id]
      }
      actual_GreaterThan_80_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 80
        thresholdType: 'Actual'
        contactEmails: budgetEmails
        contactGroups: [actionGroup.id]
      }
      actual_GreaterThan_100_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        thresholdType: 'Actual'
        contactEmails: budgetEmails
        contactGroups: [actionGroup.id]
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Resource locks
// -----------------------------------------------------------------------------
resource lockStorage 'Microsoft.Authorization/locks@2020-05-01' = {
  name: 'lock-storage'
  scope: storage
  properties: {
    level: 'CanNotDelete'
  }
}

resource lockAcr 'Microsoft.Authorization/locks@2020-05-01' = {
  name: 'lock-acr'
  scope: acr
  properties: {
    level: 'CanNotDelete'
  }
}

// -----------------------------------------------------------------------------
// Outputs
// -----------------------------------------------------------------------------
output keyVaultId string = keyVault.id
output storageAccountId string = storage.id
output functionAppId string = functionApp.id
output acrId string = acr.id
output logAnalyticsId string = logAnalytics.id
