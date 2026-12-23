// Runs before the first paint so a saved light theme never flashes dark.
try {
  if (localStorage.getItem('lowtide-theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
    document.querySelector('meta[name="theme-color"]').content = '#f3f5f8';
  }
} catch {
  // Storage is blocked: keep the default dark theme.
}
