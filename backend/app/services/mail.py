import asyncio
import smtplib
from email.message import EmailMessage

import structlog

from app.core.config import Settings

log = structlog.stdlib.get_logger("app.mail")


class Mailer:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def send_password_reset(self, address: str, token: str, minutes: int) -> None:
        # After "#", so the token is not sent to servers or written to their logs.
        link = f"{self._settings.app_url}/reset-password#token={token}"
        if not self._settings.smtp_host:
            # Production settings require SMTP, so this only happens in development and tests.
            log.warning("password_reset_link", link=link)
            return
        message = EmailMessage()
        message["Subject"] = "Reset your Lowtide password"
        message["From"] = self._settings.smtp_from
        message["To"] = address
        message.set_content(
            f"Open this link to choose a new password. It works once, for {minutes} minutes.\n\n"
            f"{link}\n\nIf you did not ask for this, you can ignore this email.\n"
        )
        await asyncio.to_thread(self._send, message)

    def _send(self, message: EmailMessage) -> None:
        settings = self._settings
        implicit_tls = settings.smtp_port == 465
        connect = smtplib.SMTP_SSL if implicit_tls else smtplib.SMTP
        with connect(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if not implicit_tls and settings.smtp_username:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            smtp.send_message(message)
