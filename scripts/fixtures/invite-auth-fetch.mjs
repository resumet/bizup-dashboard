// Redirect Supabase requests from the local verification server to its fixture.
const upstream = process.env.INVITE_TEST_SUPABASE_ORIGIN;
const fixture = process.env.INVITE_TEST_FIXTURE_ORIGIN;
if (!upstream || !fixture || new URL(fixture).hostname !== "127.0.0.1") {
  throw new Error("Invite auth test requires a local fixture server.");
}
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== upstream) {
    if (process.env.INVITE_TEST_LOCAL_ONLY === "1" && url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      throw new Error("External requests are disabled for this fixture.");
    }
    return originalFetch(input, init);
  }
  const replacement = new URL(url.pathname + url.search, fixture);
  return originalFetch(input instanceof Request ? new Request(replacement, input) : replacement, init);
};
