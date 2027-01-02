import { Link, useParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { Alert } from "../components/Fields";
import { Spinner } from "../components/Bits";
import { useAuth } from "../auth/AuthContext";
import { previewInvite } from "../api/groups";
import useLoad from "../hooks/useLoad";

export default function InvitePreview() {
  const { token } = useParams();
  const { user, booting } = useAuth();
  const { data: invite, error, loading } = useLoad(() => previewInvite(token), [token]);

  if (booting || (loading && !invite)) {
    return (
      <AuthLayout title="Loading invitation…">
        <Spinner />
      </AuthLayout>
    );
  }

  if (error) {
    return (
      <AuthLayout title="Invitation not found" footer={<Link to="/">Go to the app</Link>}>
        <Alert message="This invitation link is invalid or has expired. Ask the group owner to send a new one." />
      </AuthLayout>
    );
  }

  const who = invite.invitedBy ? `${invite.invitedBy} invited you` : "You have been invited";
  const wrongAccount = user && invite.email && user.email?.toLowerCase() !== invite.email.toLowerCase();
  const returnTo = { from: "/invites", email: invite.email };

  return (
    <AuthLayout title={`Join ${invite.groupName}`} subtitle={`${who} to share expenses in ${invite.groupName}.`}>
      <p className="invite-for">
        Sent to <strong>{invite.email}</strong>
      </p>

      {user && !wrongAccount && (
        <Link to="/invites" className="btn primary center-btn">
          Open my invitations
        </Link>
      )}

      {user && wrongAccount && (
        <Alert message={`You are logged in as ${user.email}, but this invitation is for ${invite.email}. Log out and use that account to accept it.`} />
      )}

      {!user && invite.alreadyRegistered && (
        <>
          <Link to="/login" state={returnTo} className="btn primary center-btn">
            Log in to accept
          </Link>
          <p className="footer-link">
            Not you? <Link to="/signup">Create another account</Link>
          </p>
        </>
      )}

      {!user && !invite.alreadyRegistered && (
        <>
          <Link to="/signup" state={returnTo} className="btn primary center-btn">
            Sign up to accept
          </Link>
          <p className="footer-link">
            Already have an account? <Link to="/login" state={returnTo}>Log in</Link>
          </p>
        </>
      )}

      {!user && <p className="hint center">After you log in, open the bell icon and accept the invitation.</p>}
    </AuthLayout>
  );
}