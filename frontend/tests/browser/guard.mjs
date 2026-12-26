/* Every browser test starts here: they create, change and delete things, so never near real data.
 * Start `uv run python -m tests.serve` in backend and `npm run dev:test` here first. */
const base = process.env.BASE_URL ?? 'http://localhost:5174';

export async function onlyTestData(address = base) {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${address}/`)) throw new Error('Only for a local app.');
  // Asked through the address itself, so the answer comes from the API that the test will use.
  const { test_data: allowed } = await (await fetch(`${address}/health`)).json();
  if (allowed !== true) throw new Error('This API does not use the TEST_ database and bucket. Stopped.');
}
