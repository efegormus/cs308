"""Check exported demo messages offline. Never send mail or print message contents."""
import argparse
from datetime import datetime, timezone
from decimal import Decimal
from email import policy
from email.parser import BytesParser
import json
from pathlib import Path


class CheckFailed(Exception):
    """Only fixed, non-personal diagnostics may be printed."""


def require(condition, failure):
    if not condition:
        raise CheckFailed(failure)


def verify(folder):
    """Check one 20% off purchase and a one-unit refund against independent order evidence."""
    expected = json.loads((folder / 'expected.json').read_text(encoding='utf-8'))
    pdf = (folder / 'invoice.pdf').read_bytes()
    require(pdf.startswith(b'%PDF-'), 'Invalid reference PDF')
    invoice = expected['invoice']
    product = expected['product']
    order = int(expected['order'])
    amount = Decimal(expected['amount'])
    require(amount.is_finite() and amount > 0 and amount == amount.quantize(Decimal('0.01'))
            and order > 0 and product.strip() and invoice.strip(), 'Invalid order evidence')
    subjects = {
        f'Invoice {invoice}': 'invoice',
        'A product on your wishlist is on sale': 'discount',
        'Your return was approved': 'refund',
    }
    since = datetime.fromisoformat(expected['startedUtc'])
    require(since.tzinfo is not None, 'Missing start time zone')
    dates = {}
    for path in folder.glob('*.eml'):
        message = BytesParser(policy=policy.default).parsebytes(path.read_bytes())
        kind = subjects.get(message['Subject'])
        require(kind and kind not in dates, 'Unexpected or duplicate message')
        for field, key in [('To', 'recipient'), ('From', 'sender')]:
            addresses = [a.addr_spec.casefold() for header in message.get_all(field, [])
                         for a in header.addresses]
            require(addresses == [expected[key].casefold()], 'Unexpected sender or recipient')
        require('Cc' not in message and 'Bcc' not in message, 'Unexpected copy recipient')
        date = getattr(message['Date'], 'datetime', None)
        require(date and date.tzinfo, 'Missing message date or time zone')
        require(date >= since, 'Message predates this run')
        dates[kind] = date.astimezone(timezone.utc).isoformat()
        if kind == 'invoice':
            files = list(message.iter_attachments())
            require(len(files) == 1 and files[0].get_content_type() == 'application/pdf'
                    and files[0].get_filename() == invoice + '.pdf'
                    and files[0].get_payload(decode=True) == pdf, 'Invoice attachment mismatch')
        else:
            part = message.get_body(preferencelist=('plain',))
            require(part is not None, 'Missing plain text')
            text = part.get_content().strip()
            if kind == 'discount':
                require('Products on your wishlist are 20% off,' in text
                        and f'- {product}' in text.splitlines(), 'Wrong discount or wishlist product')
            else:
                prefix = f'We received 1 x {product} from order #{order} and refunded '
                require(text.startswith(prefix + f'{amount:.2f} TRY,'), 'Refund does not match the paid unit')
    require(len(dates) == 3, 'Missing message')
    return dates


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    args = parser.parse_args()
    try:
        dates = verify(args.folder)
    except CheckFailed as error:
        raise SystemExit(str(error)) from None
    except Exception:
        raise SystemExit('Invalid or unreadable private evidence') from None
    print(json.dumps({'checkedUtc': datetime.now(timezone.utc).isoformat(), 'messageDatesUtc': dates}))
