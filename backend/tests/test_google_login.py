import time
from types import SimpleNamespace
from unittest.mock import patch

import test_regressions as fixtures
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from app import cache
from app.config import settings
from app.google_login import approve_email
from app.models import User


class GoogleLogin(fixtures.Regressions):
    client_id = "test.apps.googleusercontent.com"
    origin = {"Origin": "http://localhost:3000"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def setUp(self):
        super().setUp()
        self.enterContext(patch.object(settings, 'GOOGLE_CLIENT_ID', self.client_id))
        self.enterContext(patch.object(settings, 'CORS_ORIGINS', [self.origin["Origin"]]))
        self.enterContext(patch("app.google_login._keys.get_signing_key_from_jwt",
                                return_value=SimpleNamespace(key=self.key.public_key())))
        self.nonces = {}
        cache._redis.setex.side_effect = lambda key, ttl, val: self.nonces.update({key: val})
        cache._redis.getdel.side_effect = lambda key: self.nonces.pop(key, None)

    def credential(self, **values):
        response = self.client.post('/api/auth/google/nonce', headers=self.origin)
        self.assertEqual(response.status_code, 200, response.text)
        nonce = response.json()['nonce']
        claims = dict(iss='https://accounts.google.com', sub='google-id', aud=self.client_id,
                      email='Member@gmail.com', email_verified=True, nonce=nonce,
                      iat=int(time.time()), exp=int(time.time())+300)
        claims.update(values)
        return {"credential": jwt.encode(claims, self.key, algorithm='RS256'), "nonce": nonce}

    def login_google(self, **claims):
        return self.client.post('/api/auth/google', json=self.credential(**claims), headers=self.origin)

    def test_binding_preserves_user_disables_pin_and_revokes_old_tokens(self):
        approve_email(self.db, self.user, 'member@gmail.com')
        old = self.headers(self.user)
        pin = {'nickname': 'Member', 'pin': '123456'}
        self.assertEqual(self.client.post('/api/auth/login', json=pin).status_code, 200)
        data = self.credential()
        response = self.client.post('/api/auth/google', json=data, headers=self.origin)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body['user']['user_token'], self.user.user_token)
        self.assertTrue(body['user']['google_linked'])
        self.assertFalse(body['user']['is_admin'])
        self.assertEqual(self.client.get('/api/auth/me', headers=old).status_code, 401)
        self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': 'Bearer '+body['access_token']}).status_code, 200)
        self.assertEqual(self.client.post('/api/auth/login', json=pin).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/google', json=data, headers=self.origin).status_code, 401)
        self.assertEqual(self.login_google(sub='another').status_code, 403)
        self.assertEqual(self.login_google(email='renamed@gmail.com').status_code, 200)

    def test_rejects_unapproved_or_invalid_google_credentials(self):
        self.assertEqual(self.login_google().status_code, 403)
        self.assertEqual(self.db.query(User).count(), 3)
        approve_email(self.db, self.user, 'member@gmail.com')
        for invalid in [dict(aud='another'), dict(iss='other'), dict(email_verified=False),
                        dict(exp=10), dict(nonce='other'), dict(azp='other'), dict(sub='')]:
            self.assertEqual(self.login_google(**invalid).status_code, 401, invalid)
        data = self.credential()
        data['credential'] = data['credential'].rsplit('.', 1)[0]+'.AAAA'
        self.assertEqual(self.client.post('/api/auth/google', json=data, headers=self.origin).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/google/nonce', headers={'Origin':'https://example.net'}).status_code, 403)
        self.db.refresh(self.user)
        self.assertFalse(self.user.google_linked)

    def test_only_google_admin_can_provision_users(self):
        path = '/api/auth/users/google'
        invitation = {'user_id': self.user.id, 'email': 'member@example.com'}
        self.assertEqual(self.client.post(path, json=invitation, headers=self.headers()).status_code, 403)
        approve_email(self.db, self.admin, 'admin@gmail.com')
        admin = self.login_google(sub='admin-id', email='admin@gmail.com').json()
        headers = {'Authorization': 'Bearer '+admin['access_token']}
        self.assertEqual(self.client.post(path, json=invitation, headers=headers).status_code, 200)
        self.assertEqual(self.login_google(email='member@example.com').status_code, 403)
        self.assertEqual(self.login_google(email='member@example.com', hd='example.com').status_code, 200)
        self.assertEqual(self.client.post(path, json=invitation, headers=headers).status_code, 409)
        new = {'nickname': 'Invited', 'email': 'invite@gmail.com'}
        self.assertEqual(self.client.post(path, json=new, headers=headers).status_code, 200)
        self.assertEqual(self.client.post('/api/auth/login', json={'nickname':'Invited','pin':'123456'}).status_code, 401)
        self.assertEqual(self.login_google(sub='invite-id', email=new['email']).status_code, 200)

    def test_google_only_mode_and_unconfigured_mode(self):
        with patch.object(settings, 'GOOGLE_CLIENT_ID', ''):
            self.assertEqual(self.client.get('/api/auth/providers').json(), {'pin':True,'google_client_id':None})
            self.assertEqual(self.client.post('/api/auth/google/nonce', headers=self.origin).status_code, 404)
        with patch.object(settings, 'SUPER_PIN', '654321'):
            self.assertEqual(self.client.post('/api/auth/login', json={'nickname':'Unknown','pin':'654321'}).status_code, 401)
        with patch.object(settings, 'GOOGLE_LOGIN_ONLY', True):
            self.assertFalse(self.client.get('/api/auth/providers').json()['pin'])
            self.assertEqual(self.client.get('/api/auth/me', headers=self.headers()).status_code, 401)
            self.assertEqual(self.client.post('/api/auth/login', json={'nickname':'Member','pin':'123456'}).status_code, 403)


for _name in fixtures.Regressions.__dict__:
    if _name.startswith("test_"):
        setattr(GoogleLogin, _name, None)
