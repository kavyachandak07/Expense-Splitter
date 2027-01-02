import { Route, Routes } from "react-router-dom";
import { HomeRoute, PublicOnly, RequireAuth } from "./auth/RouteGuards";
import AppShell from "./components/AppShell";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import VerifyEmail from "./pages/VerifyEmail";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import GroupsList from "./pages/GroupsList";
import CreateGroup from "./pages/CreateGroup";
import GroupDetail from "./pages/GroupDetail";
import InviteInbox from "./pages/InviteInbox";
import InvitePreview from "./pages/InvitePreview";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import Calculator from "./pages/Calculator";

export default function App() {
  return (
    <Routes>

      <Route path="/invite/:token" element={<InvitePreview />} />

      <Route element={<HomeRoute landing={<Landing />} shell={<AppShell />} />}>
        <Route path="/" element={<GroupsList />} />
      </Route>

      <Route element={<PublicOnly />}>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/verify" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/groups/new" element={<CreateGroup />} />
          <Route path="/groups/:groupId" element={<GroupDetail />} />
          <Route path="/invites" element={<InviteInbox />} />
          <Route path="/calculator" element={<Calculator />} />
          <Route path="/profile" element={<Profile />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}