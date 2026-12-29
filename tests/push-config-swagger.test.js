import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readServiceAccount } from '../src/config/firebase.js';
import { swaggerSpec } from '../src/config/swagger.js';

describe('Firebase credentials', () => {
  const json = JSON.stringify({ project_id: 'p', client_email: 'c@p.dev', private_key: 'a\\nb' });
  const expected = { projectId: 'p', clientEmail: 'c@p.dev', privateKey: 'a\nb' };

  it('accepts raw JSON, base64 JSON and separate variables', () => {
    assert.deepEqual(readServiceAccount({ FIREBASE_SERVICE_ACCOUNT: json }), expected);
    const base64 = Buffer.from(json).toString('base64');
    assert.deepEqual(readServiceAccount({ FIREBASE_SERVICE_ACCOUNT: base64 }), expected);
    assert.deepEqual(
      readServiceAccount({ FIREBASE_PROJECT_ID: 'p', FIREBASE_CLIENT_EMAIL: 'c@p.dev', FIREBASE_PRIVATE_KEY: 'a\\nb' }),
      expected,
    );
  });

  it('treats no variables as not configured, and never quotes a broken credential', () => {
    assert.equal(readServiceAccount({}), null);
    assert.throws(() => readServiceAccount({ FIREBASE_PROJECT_ID: 'p' }), /incomplete/);
    assert.throws(
      () => readServiceAccount({ FIREBASE_SERVICE_ACCOUNT: '{super-secret' }),
      (e) => !e.message.includes('super-secret'),
    );
  });
});

describe('OpenAPI document', () => {
  const endpoints = [
    ['post', '/api/device-tokens', [200, 400, 401]],
    ['post', '/api/messages', [201, 400, 401, 403, 404]],
    ['get', '/api/messages', [200, 400, 401, 403, 404]],
    ['post', '/api/announcements', [201, 400, 401, 403]],
    ['get', '/api/announcements', [200, 400, 401]],
    ['get', '/api/announcements/{id}', [200, 400, 401, 404]],
    ['put', '/api/announcements/{id}', [200, 400, 401, 403, 404, 409]],
    ['delete', '/api/announcements/{id}', [200, 400, 401, 403, 404, 409]],
    ['post', '/api/announcements/{id}/publish', [200, 400, 401, 403, 404, 409]],
    ['post', '/api/announcements/{id}/retry-delivery', [200, 400, 401, 403, 404, 409]],
  ];

  for (const [method, path, codes] of endpoints) {
    it(`documents ${method.toUpperCase()} ${path} with bearer auth`, () => {
      const op = swaggerSpec.paths[path]?.[method];
      assert.ok(op, 'operation is missing');
      assert.deepEqual(op.security, [{ bearerAuth: [] }]);
      for (const code of codes) assert.ok(op.responses[code], `response ${code} is missing`);
    });
  }

  it('has every requested schema and no broken references', () => {
    const { schemas } = swaggerSpec.components;
    for (const name of [
      'DeviceToken', 'RegisterDeviceTokenRequest', 'SendMessageRequest', 'MessageResponse', 'ChatMessagesResponse',
      'Announcement', 'CreateAnnouncementRequest', 'UpdateAnnouncementRequest', 'PublishAnnouncementResponse',
      'StandardErrorResponse',
    ]) assert.ok(schemas[name], `${name} is missing`);
    const documented = [endpoints.map(([method, path]) => swaggerSpec.paths[path][method]), schemas];
    for (const [, name] of JSON.stringify(documented).matchAll(/#\/components\/schemas\/(\w+)/g)) {
      assert.ok(schemas[name], `broken reference to ${name}`);
    }
  });
});
