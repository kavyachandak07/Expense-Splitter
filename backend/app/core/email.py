"""Transactional reminder email delivery with SMTP, Resend, or in-app fallback."""

from __future__ import annotations

import asyncio
import html
import logging
import smtplib
from email.message import EmailMessage
from typing import Literal

import httpx

from app.core.config import Settings
from app.core.money import format_inr

logger = logging.getLogger(__name__)

DeliveryStatus = Literal["sent", "in_app_only", "failed"]


def _send_smtp_sync(
    settings: Settings,
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=8) as smtp:
        if settings.SMTP_USE_TLS:
            smtp.starttls()
        if settings.SMTP_USERNAME.strip():
            smtp.login(settings.SMTP_USERNAME.strip(), settings.SMTP_PASSWORD)
        smtp.send_message(msg)


async def send_payment_reminder_email(
    settings: Settings,
    *,
    to_email: str,
    to_name: str,
    sender_name: str,
    amount_paise: int,
    scope_label: str,
    note: str,
    sender_upi_id: str | None,
) -> DeliveryStatus:
    """Deliver a payment reminder email via Resend or SMTP when configured."""
    amount_label = format_inr(amount_paise)
    subject = f"SplitIt Reminder: {amount_label} for {scope_label}"
    upi_line = f"Sender UPI ID: {sender_upi_id}\n" if sender_upi_id else ""
    note_line = f"Note: {note}\n" if note else ""

    text_body = (
        f"Hi {to_name},\n\n"
        f"{sender_name} sent a friendly reminder for {amount_label} "
        f"({scope_label}) on SplitIt.\n"
        f"{upi_line}{note_line}\n"
        f"Open SplitIt to pay via UPI or record cash settlement."
    )
    html_body = (
        f"<p>Hi {html.escape(to_name)},</p>"
        f"<p><strong>{html.escape(sender_name)}</strong> sent a friendly reminder for "
        f"<strong>{html.escape(amount_label)}</strong> "
        f"({html.escape(scope_label)}) on SplitIt.</p>"
        + (
            f"<p>UPI ID: <code>{html.escape(sender_upi_id)}</code></p>"
            if sender_upi_id
            else ""
        )
        + (f"<p>Note: {html.escape(note)}</p>" if note else "")
        + "<p>Open SplitIt to pay via UPI or record your settlement.</p>"
    )

    resend_key = settings.RESEND_API_KEY.strip()
    if resend_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {resend_key}"},
                    json={
                        "from": settings.RESEND_FROM.strip() or settings.SMTP_FROM,
                        "to": [to_email],
                        "subject": subject,
                        "text": text_body,
                        "html": html_body,
                    },
                )
                return "sent" if res.status_code < 400 else "failed"
        except Exception:
            logger.exception("Failed sending reminder email via Resend")
            return "failed"

    if settings.SMTP_HOST.strip():
        try:
            await asyncio.to_thread(
                _send_smtp_sync,
                settings,
                to_email=to_email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
            return "sent"
        except Exception:
            logger.exception("Failed sending reminder email via SMTP")
            return "failed"

    return "in_app_only"
