import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import Home from "./pages/Home.jsx";
import AddExpense from "./pages/AddExpense.jsx";
import Groups from "./pages/Groups.jsx";
import Profile from "./pages/Profile.jsx";
import SignIn from "./pages/SignIn.jsx";
import SignUp from "./pages/SignUp.jsx";
import { useAuth } from "./hooks/useAuth.js";

export default function App() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const isAuth = ["/signin", "/signup"].includes(pathname);

  if (!user && !isAuth) return <Navigate to="/signin" replace />;
  if (user && isAuth) return <Navigate to="/home" replace />;

  return (
    <>
      {!isAuth && <Navbar />}
      <main className={isAuth ? "" : "stage"}>
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/home" element={<Home />} />
          <Route path="/add" element={<AddExpense />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </main>
    </>
  );
}
