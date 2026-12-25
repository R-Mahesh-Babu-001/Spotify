/* Every browser test starts here: they create, change and delete things, so never near real data. */
const base = process.env.BASE_URL ?? 'http://localhost:5173';

export async function onlyTestData(address = base) {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${address}/`)) throw new Error('Only for a local app.');
  // /ready goes through the same proxy as /api, but only /health says which kind of data it is.
  const api = process.env.API_URL ?? (address.includes(':5173') ? 'http://localhost:8000' : address);
  const { test_data: allowed } = await (await fetch(`${api}/health`)).json();
  if (!allowed) throw new Error('This API does not use the test database and bucket (ALLOW_TEST_DATA). Stopped.');
}
