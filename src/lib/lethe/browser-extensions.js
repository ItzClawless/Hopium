/** Match the useful subset of Chrome-style match patterns used by Hopium extensions. */
export function matchesExtensionPattern(pattern, rawUrl) {
	if (typeof pattern !== 'string' || typeof rawUrl !== 'string') return false;
	let url;
	try {
		url = new URL(rawUrl);
	} catch {
		return false;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
	if (pattern === '<all_urls>') return true;

	const match = /^(\*|https?):\/\/([^/]+)(\/.*)$/.exec(pattern.trim());
	if (!match) return false;
	const [, protocol, hostPattern, pathPattern] = match;
	if (protocol !== '*' && `${protocol}:` !== url.protocol) return false;

	const host = url.hostname.toLowerCase();
	const wantedHost = hostPattern.toLowerCase();
	if (wantedHost !== '*') {
		if (wantedHost.startsWith('*.')) {
			const base = wantedHost.slice(2);
			if (host !== base && !host.endsWith(`.${base}`)) return false;
		} else if (host !== wantedHost) {
			return false;
		}
	}

	const escapedPath = pathPattern
		.split('*')
		.map((part) => part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&'))
		.join('.*');
	// URL fragments are not part of a browser extension match pattern.
	return new RegExp(`^${escapedPath}$`).test(`${url.pathname}${url.search}`);
}

function matchingScripts(extensions, url) {
	const result = [];
	for (const extension of extensions ?? []) {
		for (const [index, script] of (extension.contentScripts ?? []).entries()) {
			const patterns = Array.isArray(script.matches) ? script.matches : [];
			if (patterns.some((pattern) => matchesExtensionPattern(pattern, url))) {
				result.push({ extension, script, index });
			}
		}
	}
	return result;
}

/**
 * Apply enabled extension content scripts to a same-origin proxied page.
 * Scripts are user-installed code and intentionally run in the website's page world.
 */
export function applyBrowserExtensions(targetWindow, extensions, pageUrl) {
	if (!targetWindow?.document || !pageUrl) return;

	const doc = targetWindow.document;
	const cleanups = (targetWindow.__hopiumExtensionCleanups ??= new Map());
	const previousUrl = targetWindow.__hopiumExtensionPageUrl;
	if (previousUrl && previousUrl !== pageUrl) {
		for (const cleanup of cleanups.values()) {
			try {
				cleanup?.();
			} catch (error) {
				console.warn('Hopium extension cleanup failed:', error);
			}
		}
		cleanups.clear();
	}
	targetWindow.__hopiumExtensionPageUrl = pageUrl;
	const active = matchingScripts(extensions, pageUrl);
	const activeKeys = new Set(active.map(({ extension, index }) => `${extension.id}:${index}`));

	// Remove styles and returned cleanup functions for extensions that were switched off
	// or no longer match the current page.
	for (const [key, cleanup] of cleanups) {
		if (!activeKeys.has(key)) {
			try {
				cleanup?.();
			} catch (error) {
				console.warn('Hopium extension cleanup failed:', error);
			}
			cleanups.delete(key);
		}
	}
	for (const style of doc.querySelectorAll('style[data-hopium-extension]')) {
		if (!activeKeys.has(style.dataset.hopiumExtension)) style.remove();
	}

	for (const { extension, script, index } of active) {
		const key = `${extension.id}:${index}`;
		if (cleanups.has(key)) continue;

		if (typeof script.css === 'string' && script.css.trim()) {
			let style = [...doc.querySelectorAll('style[data-hopium-extension]')].find((node) => node.dataset.hopiumExtension === key);
			if (!style) {
				style = doc.createElement('style');
				style.dataset.hopiumExtension = key;
				style.textContent = script.css;
				(doc.head ?? doc.documentElement).appendChild(style);
			}
		}

		// Mark before executing. Inline script execution is synchronous in the target page.
		cleanups.set(key, null);
		if (typeof script.js === 'string' && script.js.trim()) {
			const element = doc.createElement('script');
			element.dataset.hopiumExtension = key;
			const label = String(extension.name).replace(/[\\'\n\r]/g, '');
			element.textContent = `(() => {\ntry {\nconst cleanup = (() => {\n${script.js}\n})();\nif (typeof cleanup === 'function') window.__hopiumExtensionCleanups?.set(${JSON.stringify(key)}, cleanup);\n} catch (error) { console.error('[Hopium extension: ${label}]', error); }\n})();`;
			(doc.head ?? doc.documentElement).appendChild(element);
			element.remove();
		}
	}
}
