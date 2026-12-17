// No worker or image processing on ordinary new tabs, URL edits or imports.
globalThis.AuraWallpaperUpload = (() => {
  let cancelActive;
  function cancel() { cancelActive?.(); }
  function convert(file) {
    cancel();
    if (!['image/png', 'image/jpeg'].includes(file.type) || typeof Worker !== 'function') return file;
    return new Promise(resolve => {
      let worker, timer;
      function finish(result) {
        if (cancelActive !== stop) return;
        cancelActive = null;
        clearTimeout(timer);
        worker?.terminate();
        resolve(result);
      }
      const stop = () => finish(null);
      cancelActive = stop;
      try {
        worker = new Worker('scripts/wallpaper/wallpaper-worker.js');
        worker.onmessage = ({ data }) => finish(data || file);
        worker.onerror = event => { event.preventDefault(); finish(file); };
        worker.onmessageerror = () => finish(file);
        timer = setTimeout(() => finish(file), 30000);
        worker.postMessage(file);
      } catch { finish(file); }
    });
  }
  return { convert, cancel };
})();
