export const API_CONFIG = {
  BASE_URL: (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  V1_PREFIX: import.meta.env.VITE_API_V1_PREFIX || '/api/v1',
  TIMEOUT_MS: 15000,
}

export const AUTH_CONFIG = {
  TOKEN_STORAGE_KEY: 'expense_splitter_access_token',
  ENFORCE_ROUTE_GUARD: import.meta.env.VITE_ENABLE_AUTH_GUARD !== 'false',
}

export const APP_ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  FORGOT_PASSWORD: '/forgot-password',
  RESET_PASSWORD: '/reset-password',
  DASHBOARD: '/dashboard',
  GROUPS: '/groups',
  GROUP_DETAIL: '/groups/:groupId',
  EXPENSES: '/expenses',
  BALANCES: '/balances',
  SETTLEMENTS: '/settlements',
  ANALYTICS: '/analytics',
  SETTINGS: '/settings',
}

export const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: APP_ROUTES.DASHBOARD,
    description: 'Overview & activity',
    status: 'ready',
  },
  {
    id: 'groups',
    label: 'Groups',
    path: APP_ROUTES.GROUPS,
    description: 'Shared circles',
    status: 'ready',
  },
  {
    id: 'expenses',
    label: 'Expenses',
    path: APP_ROUTES.EXPENSES,
    description: 'Receipts & splits',
    status: 'ready',
  },
  {
    id: 'balances',
    label: 'Balances',
    path: APP_ROUTES.BALANCES,
    description: 'Net positions',
    status: 'ready',
  },
  {
    id: 'settlements',
    label: 'Settlements',
    path: APP_ROUTES.SETTLEMENTS,
    description: 'Reimbursements',
    status: 'ready',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    path: APP_ROUTES.ANALYTICS,
    description: 'Spending trends',
    status: 'planned',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: APP_ROUTES.SETTINGS,
    description: 'Workspace & profile',
    status: 'foundation',
  },
]

export const SPLIT_TYPES = {
  EQUAL: 'equal',
  PERCENTAGE: 'percentage',
  CUSTOM: 'custom',
}

export const SPLIT_TYPE_LABELS = {
  [SPLIT_TYPES.EQUAL]: 'Equal',
  [SPLIT_TYPES.PERCENTAGE]: 'Percentage',
  [SPLIT_TYPES.CUSTOM]: 'Custom',
}
