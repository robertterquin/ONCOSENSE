// Clear the in-memory localStorage polyfill between tests so persisted Zustand stores
// never leak state across tests in the same worker.
afterEach(() => {
  localStorage.clear();
});
