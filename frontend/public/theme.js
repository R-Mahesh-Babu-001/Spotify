// Runs before the first paint so a saved light theme never flashes dark.
try {
  if (localStorage.getItem('lowtide-theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
  }
} catch {
  // Storage is blocked: keep the default dark theme.
}
