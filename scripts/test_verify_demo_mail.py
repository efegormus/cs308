from email.message import EmailMessage
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from verify_demo_mail import CheckFailed, verify


class DemoMailTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        self.expected = dict(sender='store@example.test', recipient='buyer@example.test',
                             startedUtc='2027-01-01T18:59:00+00:00',
                             product='Charger', invoice='INV-2027-000001', order=1, amount='79.20')
        (self.folder / 'expected.json').write_text(json.dumps(self.expected))
        pdf = b'%PDF-1.7\nReference bytes'
        (self.folder / 'invoice.pdf').write_bytes(pdf)
        self.mail('invoice', 'Invoice INV-2027-000001', 'Invoice attached', pdf)
        self.mail('discount', 'A product on your wishlist is on sale',
                  'Products on your wishlist are 20% off, today\n- Charger')
        self.mail('refund', 'Your return was approved',
                  'We received 1 x Charger from order #1 and refunded 79.20 TRY, the price you paid.')

    def mail(self, kind, subject, text, pdf=None, recipient=None):
        message = EmailMessage()
        message['Subject'] = subject
        message['To'] = recipient or self.expected['recipient']
        message['From'] = self.expected['sender']
        message['Date'] = 'Fri, 1 Jan 2027 22:00:00 +0300'
        message.set_content(text)
        if pdf:
            message.add_attachment(pdf, maintype='application', subtype='pdf', filename='INV-2027-000001.pdf')
        (self.folder / (kind + '.eml')).write_bytes(message.as_bytes())

    def test_valid_messages_report_only_utc_dates(self):
        self.assertEqual(verify(self.folder), dict.fromkeys(['invoice', 'discount', 'refund'],
                                                           '2027-01-01T19:00:00+00:00'))

    def test_old_mail_cannot_stand_in_for_this_run(self):
        self.expected['startedUtc'] = '2027-01-01T19:01:00+00:00'
        (self.folder / 'expected.json').write_text(json.dumps(self.expected))
        with self.assertRaisesRegex(CheckFailed, 'predates'):
            verify(self.folder)

    def test_different_pdf_fails(self):
        (self.folder / 'invoice.pdf').write_bytes(b'%PDF-another')
        with self.assertRaisesRegex(CheckFailed, 'attachment'):
            verify(self.folder)

    def test_wrong_recipient_fails_without_disclosing_it(self):
        self.mail('discount', 'A product on your wishlist is on sale', 'test', recipient='another@example.test')
        with self.assertRaisesRegex(CheckFailed, '^Unexpected sender or recipient$'):
            verify(self.folder)

    def test_refund_with_same_suffix_is_not_the_paid_amount(self):
        self.mail('refund', 'Your return was approved',
                  'We received 1 x Charger from order #1 and refunded 179.20 TRY, the price you paid.')
        with self.assertRaisesRegex(CheckFailed, 'Refund'):
            verify(self.folder)

    def test_discount_on_a_similarly_named_product_fails(self):
        self.mail('discount', 'A product on your wishlist is on sale',
                  'Products on your wishlist are 20% off, today\n- Charger Plus')
        with self.assertRaisesRegex(CheckFailed, 'wishlist'):
            verify(self.folder)

    def test_duplicate_and_missing_messages_fail(self):
        path = self.folder / 'invoice.eml'
        (self.folder / 'extra.eml').write_bytes(path.read_bytes())
        with self.assertRaisesRegex(CheckFailed, 'duplicate'):
            verify(self.folder)
        path.unlink()
        (self.folder / 'extra.eml').unlink()
        with self.assertRaisesRegex(CheckFailed, 'Missing'):
            verify(self.folder)
