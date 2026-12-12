if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/Atlas-ia/service-worker.js")
      .then(() => console.log("E.L.IO. Service Worker registered"))
      .catch(error => console.error("E.L.IO. Service Worker error:", 
error));
  });
}
