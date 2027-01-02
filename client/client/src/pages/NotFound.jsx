import { Link } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";

export default function NotFound() {
  return (
    <AuthLayout title="Page not found" subtitle="That page does not exist or has moved.">
      <Link to="/" className="btn primary center-btn">
        Go to my groups
      </Link>
    </AuthLayout>
  );
}