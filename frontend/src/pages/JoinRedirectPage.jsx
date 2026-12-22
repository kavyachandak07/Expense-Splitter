import { useEffect } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PENDING_INVITE_KEY } from "../utils/validation";

export default function JoinRedirectPage() {
  const { code } = useParams();
  const { user, loading } = useAuth();
  const cleanedCode = (code || "").trim().toUpperCase();

  useEffect(() => {
    if (cleanedCode) {
      sessionStorage.setItem(PENDING_INVITE_KEY, cleanedCode);
    }
  }, [cleanedCode]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Checking session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to="/dashboard" replace />;
}
