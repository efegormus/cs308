#!/usr/bin/env python3
"""Prepare or inspect an explicitly owned, isolated final-demo database."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import release_state
from init_data_keys import initialize

ROOT = Path(__file__).resolve().parents[1]


def isolated(config):
    if not re.fullmatch(r'[A-Za-z0-9_]+_(demo|tests)', config['database']):
        raise ValueError('Final setup requires an explicitly isolated *_demo or *_tests database.')


def claim(config, initialize_database=False):
    """Refuse preexisting unowned data; never drop, reset or adopt a database."""
    isolated(config)
    state = Path(config['dataRoot'])
    marker = state / 'final-demo.json'
    identity = {key: config[key] for key in ('host', 'port', 'database')}
    if marker.exists():
        if json.loads(marker.read_text()) != identity:
            raise ValueError('Private state belongs to another demo database.')
        return
    if not initialize_database:
        raise ValueError('First setup requires --initialize and a new or empty isolated database.')
    if state.exists() and any(state.iterdir()):
        raise ValueError('Initial demo state must be new or empty; existing keys/data will not be replaced.')
    import pymysql
    with pymysql.connect(host=config['host'], port=int(config['port']), user=config['user'], password=config['password'], autocommit=True) as db:
        with db.cursor() as cursor:
            cursor.execute('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s', (config['database'],))
            if cursor.fetchone()[0]:
                raise ValueError('Cannot adopt an existing database with tables.')
            cursor.execute('CREATE DATABASE IF NOT EXISTS `' + config['database'] + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    release_state.private_json(marker, identity)
    initialize(state / 'keys.json')


def inspect(config):
    isolated(config)
    with release_state.database(config) as db:
        with db.cursor() as cur:
            def rows(sql):
                cur.execute(sql)
                return cur.fetchall()
            roles = rows('SELECT Role, COUNT(*) FROM Users WHERE IsActive=1 GROUP BY Role')
            orders = rows("SELECT OrderNumber, Id, Status, GrandTotal, PurchasedAt FROM Orders WHERE OrderNumber LIKE 'DEMO-%' ORDER BY Id")
            report = {
                'roles': {role: count for role, count in roles},
                'orders': [dict(marker=marker, orderId=id, status=status, total=str(total), purchasedAt=at.isoformat()) for marker,id,status,total,at in orders],
                'products': [dict(sku=sku, productId=id, stock=count) for sku,id,count in rows("SELECT Sku,Id,StockQuantity FROM Products WHERE Sku IN ('PHONE-001','AUDIO-002','AUDIO-001','LAPTOPS-002') OR StockQuantity=0 ORDER BY Id")],
                'pendingComments': rows("SELECT COUNT(*) FROM Comments WHERE Status='Pending'")[0][0],
                'requestedReturns': rows("SELECT COUNT(*) FROM ReturnRequests WHERE Status='Requested'")[0][0],
                'approvedReturns': rows("SELECT COUNT(*) FROM ReturnRequests WHERE Status='Approved'")[0][0],
                'waitingChats': rows("SELECT COUNT(*) FROM Conversations WHERE Status='Waiting'")[0][0],
                'attachments': rows('SELECT COUNT(*) FROM ChatAttachments')[0][0],
                'wishlistEmails': rows("SELECT COUNT(*) FROM EmailOutbox WHERE Kind='WishlistDiscount'")[0][0],
                'invoices': rows('SELECT COUNT(*) FROM Invoices')[0][0],
            }
            if not {'Customer','SalesManager','ProductManager','SupportAgent'} <= report['roles'].keys() or report['roles']['Customer'] < 2:
                raise ValueError('Missing demo role accounts.')
            if len(report['orders']) < 12 or report['invoices'] < 12 or report['attachments'] < 1 or report['wishlistEmails'] < 1:
                raise ValueError('Incomplete final-demo fixtures; see the seed log.')
            if any(str(key).startswith(('/', '\\')) for (key,) in rows('SELECT StorageKey FROM ChatAttachments')):
                raise ValueError('Legacy chat attachment paths need repair before the demo.')
            return report


def prepare(config, release, initialize_database=False, skip_build=False):
    isolated(config)
    release = Path(release).resolve()
    # Reject placing mutable state in the candidate directory before initializing anything.
    state = Path(config['dataRoot']).resolve()
    if state == release or release in state.parents or 'wwwroot' in state.parts:
        raise ValueError('Keep private state outside the published application.')
    claim(config, initialize_database)
    env = release_state.environment(config, release)
    env['Email__Transport'] = 'Local'  # preparing fixtures never sends real mail
    env['Logging__LogLevel__Microsoft.EntityFrameworkCore'] = 'Warning'
    logs = state / 'setup-logs'
    logs.mkdir(exist_ok=True, mode=0o700)
    def run(name, command, cwd=ROOT):
        output = logs / (name + '.log')
        with os.fdopen(os.open(output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as log:
            subprocess.run(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
    if not skip_build:
        run('publish', ['dotnet','publish','OnlineStore','-c','Release','-o',str(release)])
    elif not (release / 'OnlineStore.dll').is_file():
        raise ValueError('No published application to reuse.')
    run('tool-restore', ['dotnet','tool','restore'])
    run('migrate', ['dotnet','ef','database','update','--project','OnlineStore','--configuration','Release'])
    shutil.copytree(ROOT / 'SeedData', release.parent / 'SeedData', dirs_exist_ok=True)
    run('seed', ['dotnet',str(release / 'OnlineStore.dll'),'--seed-demo'], release)
    report = inspect(config)
    target = state / 'scenario.json'
    if target.exists(): target.unlink()
    release_state.private_json(target, report)
    print('Final-demo setup verified. Private accounts, scenario IDs and setup logs are in dataRoot.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', required=True)
    commands = parser.add_subparsers(dest='command', required=True)
    build = commands.add_parser('prepare')
    build.add_argument('--release', required=True, type=Path)
    build.add_argument('--initialize', action='store_true')
    build.add_argument('--skip-build', action='store_true')
    commands.add_parser('inspect')
    args = parser.parse_args()
    config = release_state.profile(args.profile)
    if args.command == 'prepare': prepare(config,args.release,args.initialize,args.skip_build)
    else: print(json.dumps(inspect(config), indent=2))


if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: sys.exit(130)
    except Exception:
        print('Final-demo setup failed. Check the private profile and private setup logs; no database was reset and no secret was printed.', file=sys.stderr)
        sys.exit(1)
