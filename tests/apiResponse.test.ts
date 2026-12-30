import assert from 'node:assert/strict';
import { test } from 'vitest';
import { readApiResponse, responseErrorMessage } from '../src/api/readApiResponse.ts';

test('empty API errors do not throw while parsing JSON', async () => {
  const response = new Response('', { status: 502, statusText: 'Bad Gateway' });
  const data = await readApiResponse(response);

  assert.equal(data, null);
  assert.equal(responseErrorMessage(response, data, 'Unable to sign in'), 'Unable to sign in (HTTP 502 Bad Gateway).');
});

test('malformed API error bodies fall back to the HTTP status', async () => {
  const response = new Response('<html>upstream unavailable</html>', {
    status: 503,
    statusText: 'Service Unavailable',
  });
  const data = await readApiResponse(response);

  assert.equal(data, null);
  assert.equal(
    responseErrorMessage(response, data, 'Unable to sign in'),
    'Unable to sign in (HTTP 503 Service Unavailable).',
  );
});

test('JSON API details remain the preferred error message', async () => {
  const response = new Response(JSON.stringify({ detail: 'Incorrect credentials' }), { status: 401 });
  const data = await readApiResponse(response);

  assert.equal(responseErrorMessage(response, data, 'Unable to sign in'), 'Incorrect credentials');
});