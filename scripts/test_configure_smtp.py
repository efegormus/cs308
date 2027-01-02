import smtplib
import unittest
from unittest.mock import MagicMock, patch

from configure_smtp import authenticate


class ConfigureSmtpTests(unittest.TestCase):
    @patch("configure_smtp.time.sleep")
    @patch("configure_smtp.smtplib.SMTP")
    def test_reopens_interrupted_connection_with_tls(self, smtp, sleep):
        first, second = MagicMock(), MagicMock()
        smtp.side_effect = [first, second]
        first.login.side_effect = smtplib.SMTPServerDisconnected()
        authenticate("localhost", 587, "store@example.test", "unused")
        for session in (first, second):
            session.starttls.assert_called_once()
            session.login.assert_called_once()
            session.close.assert_called_once()
        sleep.assert_called_once()

    @patch("configure_smtp.smtplib.SMTP")
    def test_rejection_is_not_retried_or_echoed(self, smtp):
        smtp.return_value.login.side_effect = smtplib.SMTPAuthenticationError(535, b"private response")
        with self.assertRaisesRegex(ValueError, "Google rejected") as result:
            authenticate("localhost", 587, "store@example.test", "unused")
        self.assertNotIn("private response", str(result.exception))
        smtp.assert_called_once()
        smtp.return_value.close.assert_called_once()
