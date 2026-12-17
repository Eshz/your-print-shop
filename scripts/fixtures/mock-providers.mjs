// Loaded only by the local integration test. No provider request leaves the machine.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === 'api.openai.com' || url.hostname === 'validator.test') {
    return originalFetch(new URL(url.pathname, process.env.LM_TEST_PROVIDER_URL), init);
  }
  return originalFetch(input, init);
};
