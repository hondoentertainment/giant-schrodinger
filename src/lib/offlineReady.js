/** Same-origin fetches pass through the service worker, which keeps a copy. */
function keepCopies(urls) {
    return Promise.allSettled(urls.map((url) => fetch(url)));
}

export function preloadImages(urls) {
    return keepCopies([...new Set(urls)].filter((url) => url && new URL(url, window.location.href).origin === window.location.origin));
}

/**
 * On a first visit the page's own files load before the service worker takes
 * over, so none of them are cached. Ask for them again once it is in charge.
 */
export async function keepAppForOffline(loadExtras = async () => {}) {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    await worker.ready;
    if (!worker.controller) {
        await new Promise((resolve) => worker.addEventListener('controllerchange', resolve, { once: true }));
    }
    await loadExtras();
    const files = performance.getEntriesByType('resource')
        .map(({ name }) => name)
        .filter((name) => new URL(name).origin === window.location.origin && /\.(js|css|woff2?)$/.test(new URL(name).pathname) && !name.endsWith('/sw.js'));
    await keepCopies([...new Set(files)]);
}
