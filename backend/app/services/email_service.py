import logging

import resend

from app.core.config import settings

logger = logging.getLogger(__name__)


def send_password_reset_email(
    to_email: str,
    reset_url: str,
    expires_minutes: int,
) -> None:
    """Send a password reset email via Resend, or log the link in local dev only."""
    api_key = settings.RESEND_API_KEY.strip()
    if not api_key:
        if settings.ENVIRONMENT in {"development", "test"}:
            logger.info(
                "[DEV EMAIL] Password reset link for %s (expires in %s min): %s",
                to_email,
                expires_minutes,
                reset_url,
            )
        else:
            logger.warning(
                "RESEND_API_KEY is not configured; cannot deliver password reset email."
            )
        return

    plain_body = (
        "You requested a password reset for your Expense Splitter account.\n\n"
        f"Reset your password using this link (expires in {expires_minutes} minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
        <h2 style="margin-bottom: 8px;">Reset your password</h2>
        <p>You requested a password reset for your Expense Splitter account.</p>
        <p>
          <a href="{reset_url}" style="display:inline-block;padding:10px 18px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
            Reset password
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">
          This link expires in {expires_minutes} minutes. If you did not request a password reset, you can safely ignore this email.
        </p>
      </body>
    </html>
    """

    resend.api_key = api_key
    resend.Emails.send(
        {
            "from": settings.EMAIL_FROM,
            "to": [to_email],
            "subject": "Reset your Expense Splitter password",
            "html": html_body,
            "text": plain_body,
        }
    )
