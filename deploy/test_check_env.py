"""Deployment isolation regression checks; no cloud resources or credentials used."""
import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import check_env


class IsolationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.patch = patch.object(check_env, 'ROOT', self.root)
        self.patch.start()
        self.environment = patch.dict(check_env.os.environ, {}, clear=True)
        self.environment.start()
        (self.root / 'frontend').mkdir()
        (self.root / 'backend').mkdir()
        self.frontend = {f'VITE_FIREBASE_{key}': 'test' for key in ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID']}
        self.frontend['VITE_FIREBASE_PROJECT_ID'] = 'trippups-webservice-202346113'
        self.backend = {'FIREBASE_PROJECT_ID': self.frontend['VITE_FIREBASE_PROJECT_ID'], 'TOUR_API_SERVICE_KEY': 'test', 'DATA_GO_KR_SERVICE_KEY': 'test'}
        self.deployment = {'TRIPPUPS_PROFILE': 'webservice', 'COMPOSE_PROJECT_NAME': 'trippups-webservice', 'TRIPPUPS_IMAGE_PREFIX': 'trippups-webservice', 'APP_HTTP_PORT': '8081', 'FIREBASE_CREDENTIALS_FILE': 'account.json'}

    def tearDown(self):
        self.environment.stop()
        self.patch.stop()
        self.directory.cleanup()

    def write(self, account_project=None):
        for path, values in [('frontend/.env.local', self.frontend), ('backend/.env', self.backend), ('.env.deploy', self.deployment)]:
            (self.root / path).write_text(''.join(f'{k}={v}\n' for k, v in values.items()), encoding='utf-8')
        (self.root / 'account.json').write_text(json.dumps({'type': 'service_account', 'project_id': account_project or self.backend['FIREBASE_PROJECT_ID']}), encoding='utf-8')

    def check(self):
        with contextlib.redirect_stdout(io.StringIO()):
            check_env.check('webservice')

    def test_valid_isolated_configuration(self):
        self.write()
        self.check()

    def test_rejects_legacy_project_port_and_image_names(self):
        for key, value in [('COMPOSE_PROJECT_NAME', 'trippups'), ('TRIPPUPS_IMAGE_PREFIX', 'trippups'), ('APP_HTTP_PORT', '80'), ('APP_HTTP_PORT', '7777')]:
            with self.subTest(key=key, value=value):
                original = self.deployment[key]
                self.deployment[key] = value
                self.write()
                with self.assertRaises(ValueError): self.check()
                self.deployment[key] = original
        self.frontend['VITE_FIREBASE_PROJECT_ID'] = self.backend['FIREBASE_PROJECT_ID'] = 'trippups'
        self.write()
        with self.assertRaisesRegex(ValueError, 'legacy Firebase'): self.check()

    def test_rejects_legacy_credentials_and_shell_overrides(self):
        self.write(account_project='trippups')
        with self.assertRaisesRegex(ValueError, 'Service account'): self.check()
        self.write()
        for key, value in [('COMPOSE_PROJECT_NAME', 'trippups'), ('APP_HTTP_PORT', '80'), ('VITE_FIREBASE_PROJECT_ID', 'trippups')]:
            with self.subTest(key=key), patch.dict(check_env.os.environ, {key: value}):
                with self.assertRaises(ValueError): self.check()


if __name__ == '__main__': unittest.main()
