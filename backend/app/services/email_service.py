import html
import logging

import resend

from app.core.config import settings

logger = logging.getLogger(__name__)


def _format_paise_inr(amount_paise: int) -> str:
    """Format integer paise as an INR rupee string without using floating point."""
    abs_paise = abs(int(amount_paise))
    whole, frac = divmod(abs_paise, 100)
    sign = "-" if amount_paise < 0 else ""
    return f"{sign}₹{whole:,}.{frac:02d}"


def _build_settlement_url(group_id: int) -> str:
    base = settings.FRONTEND_BASE_URL.rstrip("/")
    return f"{base}/settlements?groupId={group_id}"


def _deliver_notification_email(
    *,
    to_email: str,
    subject: str,
    html_body: str,
    plain_body: str,
    dev_summary: str,
) -> None:
    """Deliver a settlement notification via Resend; never raise on failure."""
    api_key = settings.RESEND_API_KEY.strip()
    if not api_key:
        if settings.ENVIRONMENT in {"development", "test"}:
            logger.info("[DEV EMAIL] %s -> %s", dev_summary, to_email)
        else:
            logger.warning(
                "RESEND_API_KEY is not configured; cannot deliver settlement email (%s).",
                subject,
            )
        return

    try:
        resend.api_key = api_key
        resend.Emails.send(
            {
                "from": settings.EMAIL_FROM,
                "to": [to_email],
                "subject": subject,
                "html": html_body,
                "text": plain_body,
            }
        )
    except Exception:
        logger.exception("Failed to send settlement notification email to %s", to_email)


def send_settlement_pending_email(
    *,
    to_email: str,
    recipient_name: str,
    payer_name: str,
    receiver_name: str,
    initiated_by_role: str = "payer",
    group_id: int,
    group_name: str,
    amount_paise: int,
    recorded_by_name: str | None = None,
    notes: str | None = None,
) -> None:
    """Notify the counterparty that a pending settlement awaits their confirmation."""
    amount_str = _format_paise_inr(amount_paise)
    url = _build_settlement_url(group_id)

    is_receiver_initiated = initiated_by_role == "receiver"
    if is_receiver_initiated:
        subject = f"Action required: Confirm {amount_str} payment sent in {group_name}"
        heading = "Confirm payment sent"
        lead_plain = f"{receiver_name} recorded that they received {amount_str} from you in \"{group_name}\""
        lead_html = (
            f"<strong>{html.escape(receiver_name)}</strong> recorded that they received "
            f"<strong>{html.escape(amount_str)}</strong> from you in <strong>{html.escape(group_name)}</strong>"
        )
        behalf_target = receiver_name
        button_label = "Review &amp; confirm payment"
    else:
        subject = f"Action required: Confirm {amount_str} payment in {group_name}"
        heading = "Confirm payment receipt"
        lead_plain = f"{payer_name} recorded a payment of {amount_str} to you in \"{group_name}\""
        lead_html = (
            f"<strong>{html.escape(payer_name)}</strong> recorded a payment of "
            f"<strong>{html.escape(amount_str)}</strong> to you in <strong>{html.escape(group_name)}</strong>"
        )
        behalf_target = payer_name
        button_label = "Review &amp; confirm receipt"

    on_behalf_plain = (
        f" (recorded by {recorded_by_name} on behalf of {behalf_target})"
        if recorded_by_name and recorded_by_name != behalf_target
        else ""
    )
    notes_plain = f"\nNotes: {notes}" if notes else ""
    plain_body = (
        f"Hi {recipient_name},\n\n"
        f"{lead_plain}{on_behalf_plain}.\n"
        f"This settlement is currently pending and will not update balances until you confirm it."
        f"{notes_plain}\n\n"
        f"Review and confirm:\n{url}\n"
    )

    esc_recipient = html.escape(recipient_name)
    esc_url = html.escape(url, quote=True)
    on_behalf_html = (
        f" <span style='color:#475569;'>(recorded by {html.escape(recorded_by_name)} "
        f"on behalf of {html.escape(behalf_target)})</span>"
        if recorded_by_name and recorded_by_name != behalf_target
        else ""
    )
    notes_html = (
        f"<p style='font-size:13px;color:#334155;'><strong>Notes:</strong> {html.escape(notes)}</p>"
        if notes
        else ""
    )
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
        <h2 style="margin-bottom: 8px;">{heading}</h2>
        <p>Hi {esc_recipient},</p>
        <p>{lead_html}{on_behalf_html}.</p>
        <p style="font-size: 13px; color: #475569;">
          Balances will remain unchanged until you confirm this settlement.
        </p>
        {notes_html}
        <p>
          <a href="{esc_url}" style="display:inline-block;padding:10px 18px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
            {button_label}
          </a>
        </p>
      </body>
    </html>
    """
    _deliver_notification_email(
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        plain_body=plain_body,
        dev_summary=f"Settlement pending ({group_name}, by {initiated_by_role}): {payer_name} -> {receiver_name} {amount_str}",
    )


def send_settlement_confirmed_email(
    *,
    to_email: str,
    recipient_name: str,
    confirmer_name: str,
    payer_name: str,
    receiver_name: str,
    group_id: int,
    group_name: str,
    amount_paise: int,
) -> None:
    """Notify the initiating participant that the counterparty confirmed the settlement."""
    amount_str = _format_paise_inr(amount_paise)
    url = _build_settlement_url(group_id)
    plain_body = (
        f"Hi {recipient_name},\n\n"
        f"{confirmer_name} confirmed the {amount_str} settlement "
        f"({payer_name} -> {receiver_name}) in \"{group_name}\".\n"
        f"This settlement is now completed and group balances have been updated.\n\n"
        f"View settlement history:\n{url}\n"
    )
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
        <h2 style="margin-bottom: 8px;">Settlement confirmed</h2>
        <p>Hi {html.escape(recipient_name)},</p>
        <p>
          <strong>{html.escape(confirmer_name)}</strong> confirmed the
          <strong>{html.escape(amount_str)}</strong> settlement
          ({html.escape(payer_name)} &rarr; {html.escape(receiver_name)}) in
          <strong>{html.escape(group_name)}</strong>.
        </p>
        <p style="font-size: 13px; color: #475569;">
          This settlement is now completed and group balances have been updated.
        </p>
        <p>
          <a href="{html.escape(url, quote=True)}" style="display:inline-block;padding:10px 18px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
            View settlement history
          </a>
        </p>
      </body>
    </html>
    """
    _deliver_notification_email(
        to_email=to_email,
        subject=f"Payment confirmed: {amount_str} in {group_name}",
        html_body=html_body,
        plain_body=plain_body,
        dev_summary=f"Settlement confirmed ({group_name}): {confirmer_name} confirmed {amount_str} ({payer_name} -> {receiver_name})",
    )


def send_settlement_cancelled_email(
    *,
    to_email: str,
    recipient_name: str,
    actor_name: str,
    payer_name: str,
    receiver_name: str,
    group_id: int,
    group_name: str,
    amount_paise: int,
    cancellation_reason: str | None = None,
    notes: str | None = None,
) -> None:
    """Notify a participant that a pending settlement was cancelled."""
    amount_str = _format_paise_inr(amount_paise)
    url = _build_settlement_url(group_id)
    reason_plain = f"\nReason: {cancellation_reason}" if cancellation_reason else ""
    notes_plain = f"\nNotes: {notes}" if notes else ""
    plain_body = (
        f"Hi {recipient_name},\n\n"
        f"{actor_name} cancelled the pending settlement of {amount_str} "
        f"({payer_name} -> {receiver_name}) in \"{group_name}\"."
        f"{reason_plain}{notes_plain}\n\n"
        f"Because it was still pending, no balances were affected.\n\n"
        f"View settlement history:\n{url}\n"
    )
    reason_html = (
        f"<p style='font-size:13px;color:#334155;'><strong>Reason:</strong> {html.escape(cancellation_reason)}</p>"
        if cancellation_reason
        else ""
    )
    notes_html = (
        f"<p style='font-size:13px;color:#334155;'><strong>Notes:</strong> {html.escape(notes)}</p>"
        if notes
        else ""
    )
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
        <h2 style="margin-bottom: 8px;">Pending settlement cancelled</h2>
        <p>Hi {html.escape(recipient_name)},</p>
        <p>
          <strong>{html.escape(actor_name)}</strong> cancelled the pending settlement of
          <strong>{html.escape(amount_str)}</strong>
          ({html.escape(payer_name)} &rarr; {html.escape(receiver_name)}) in
          <strong>{html.escape(group_name)}</strong>.
        </p>
        {reason_html}
        {notes_html}
        <p style="font-size: 13px; color: #475569;">
          Because it was still pending, group balances were not affected.
        </p>
        <p>
          <a href="{html.escape(url, quote=True)}" style="display:inline-block;padding:10px 18px;background:#334155;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
            View settlement history
          </a>
        </p>
      </body>
    </html>
    """
    _deliver_notification_email(
        to_email=to_email,
        subject=f"Settlement cancelled: {amount_str} in {group_name}",
        html_body=html_body,
        plain_body=plain_body,
        dev_summary=f"Settlement cancelled ({group_name}): {actor_name} cancelled {amount_str} ({payer_name} -> {receiver_name})",
    )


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
