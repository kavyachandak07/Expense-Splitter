import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../layouts/AppLayout'
import { AuthLayout } from '../layouts/AuthLayout'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { BalancesPage } from '../pages/BalancesPage'
import { DashboardPage } from '../pages/DashboardPage'
import { ExpensesPage } from '../pages/ExpensesPage'
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage'
import { GroupDetailPage } from '../pages/GroupDetailPage'
import { GroupsPage } from '../pages/GroupsPage'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { RegisterPage } from '../pages/RegisterPage'
import { ResetPasswordPage } from '../pages/ResetPasswordPage'
import { SettingsPage } from '../pages/SettingsPage'
import { SettlementsPage } from '../pages/SettlementsPage'
import { APP_ROUTES } from '../utils/constants'
import { ProtectedRoute } from './ProtectedRoute'
import { PublicOnlyRoute } from './PublicOnlyRoute'

export function AppRoutes() {
  return (
    <Routes>
      <Route path={APP_ROUTES.HOME} element={<Navigate to={APP_ROUTES.DASHBOARD} replace />} />

      <Route element={<PublicOnlyRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={APP_ROUTES.LOGIN} element={<LoginPage />} />
          <Route path={APP_ROUTES.REGISTER} element={<RegisterPage />} />
          <Route path={APP_ROUTES.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
          <Route path={APP_ROUTES.RESET_PASSWORD} element={<ResetPasswordPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={APP_ROUTES.DASHBOARD} element={<DashboardPage />} />
          <Route path={APP_ROUTES.GROUPS} element={<GroupsPage />} />
          <Route path={APP_ROUTES.GROUP_DETAIL} element={<GroupDetailPage />} />
          <Route path={APP_ROUTES.EXPENSES} element={<ExpensesPage />} />
          <Route path={APP_ROUTES.BALANCES} element={<BalancesPage />} />
          <Route path={APP_ROUTES.SETTLEMENTS} element={<SettlementsPage />} />
          <Route path={APP_ROUTES.ANALYTICS} element={<AnalyticsPage />} />
          <Route path={APP_ROUTES.SETTINGS} element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
