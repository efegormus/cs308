import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import release_state as state


class ReleaseStateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.data = self.root / 'private'
        self.data.mkdir()
        (self.data / 'keys.json').write_text('{"existing":"keys"}')
        self.config = dict(host='127.0.0.1', port=3306, user='demo', password='private-value',
                           database='demo_tests', dataRoot=str(self.data))

    def bundle(self):
        root = self.root / 'backup'
        (root / 'state').mkdir(parents=True)
        (root / 'state/keys.json').write_text('{"existing":"keys"}')
        (root / 'database.sql').write_text('SELECT 1;')
        files = {p.relative_to(root).as_posix(): state.digest(p) for p in state.safe_files(root)}
        state.private_json(root / 'manifest.json', dict(version=1, sourceDatabase='source_tests', files=files))
        return root

    def test_release_directories_share_private_keys_and_files(self):
        first = state.environment(self.config, self.root / 'release-a')
        second = state.environment(self.config, self.root / 'release-b')
        for key in ('ONLINESTORE_DATA_KEYS_FILE', 'Invoices__StoragePath', 'ChatAttachments__StoragePath'):
            self.assertEqual(first[key], second[key])
        self.assertEqual('Local', second['Email__Transport'])
        self.assertEqual('{"existing":"keys"}', (self.data / 'keys.json').read_text())

    def test_missing_keys_are_not_silently_recreated(self):
        (self.data / 'keys.json').unlink()
        with self.assertRaises(ValueError): state.environment(self.config, self.root / 'release')
        self.assertFalse((self.data / 'keys.json').exists())

    def test_state_under_release_or_wwwroot_is_refused(self):
        with self.assertRaises(ValueError): state.environment(self.config, self.root)
        self.config['dataRoot'] = str(self.root / 'wwwroot/private')
        with self.assertRaises(ValueError): state.environment(self.config, self.root / 'release')

    def test_profile_permissions_and_local_target(self):
        path = self.root / 'profile.json'
        state.private_json(path, self.config)
        self.assertEqual('demo_tests', state.profile(path)['database'])
        if os.name == 'posix':
            path.chmod(0o644)
            with self.assertRaises(ValueError): state.profile(path)
            path.chmod(0o600)
        self.config['host'] = 'remote.example'
        path.write_text(json.dumps(self.config))
        with self.assertRaises(ValueError): state.profile(path)

    def test_backup_requires_stopped_workers_before_any_dump(self):
        with patch.object(state, 'mysql_command') as command:
            with self.assertRaises(ValueError): state.backup(self.config, self.root / 'backup', False)
            command.assert_not_called()

    def test_valid_bundle_and_changed_missing_or_extra_files(self):
        bundle = self.bundle()
        self.assertEqual(1, state.verify_bundle(bundle)['version'])
        (bundle / 'database.sql').write_text('changed')
        with self.assertRaises(ValueError): state.verify_bundle(bundle)
        (bundle / 'database.sql').unlink()
        with self.assertRaises(ValueError): state.verify_bundle(bundle)

    def test_bundle_cannot_follow_links_outside_backup(self):
        bundle = self.bundle()
        (bundle / 'state/keys.json').unlink()
        (bundle / 'state/keys.json').symlink_to(self.data / 'keys.json')
        with self.assertRaises(ValueError): state.verify_bundle(bundle)

    def test_restore_refuses_source_live_or_unexpected_target_before_connection(self):
        bundle = self.bundle()
        for database, explicit in [('source_tests', 'source_tests'), ('onlinestore', 'onlinestore'), ('demo_restore', 'different')]:
            with self.subTest(database=database), patch.object(state, 'database') as connect:
                config = dict(self.config, database=database, dataRoot=str(self.root / 'restored'))
                with self.assertRaises(ValueError): state.restore(config, bundle, explicit)
                connect.assert_not_called()

    def test_restore_refuses_nonempty_state(self):
        with patch.object(state, 'database') as connect:
            with self.assertRaises(ValueError): state.restore(self.config, self.bundle(), 'demo_tests')
            connect.assert_not_called()

    def test_sql_client_password_is_not_a_process_argument(self):
        with patch.object(state.shutil, 'which', return_value='/usr/bin/mysql'):
            args, env = state.mysql_command(self.config, 'mysql')
            self.assertNotIn(self.config['password'], ' '.join(args))
            self.assertEqual(self.config['password'], env['MYSQL_PWD'])


if __name__ == '__main__': unittest.main()
