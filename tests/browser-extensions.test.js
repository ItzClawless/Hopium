import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesExtensionPattern } from '../src/lib/lethe/browser-extensions.js';

test('supports all HTTP and HTTPS pages', () => {
	assert.equal(matchesExtensionPattern('<all_urls>', 'https://example.com/path'), true);
	assert.equal(matchesExtensionPattern('<all_urls>', 'file:///tmp/test.html'), false);
});

test('matches exact hosts and paths with wildcards', () => {
	assert.equal(matchesExtensionPattern('https://example.com/*', 'https://example.com/about'), true);
	assert.equal(matchesExtensionPattern('https://example.com/about', 'https://example.com/about#section'), true);
	assert.equal(matchesExtensionPattern('https://example.com/*', 'https://other.example.com/about'), false);
	assert.equal(matchesExtensionPattern('*://example.com/docs/*', 'http://example.com/docs/start'), true);
	assert.equal(matchesExtensionPattern('*://example.com/docs/*', 'https://example.com/blog/start'), false);
});

test('matches wildcard subdomains, including the base domain', () => {
	assert.equal(matchesExtensionPattern('https://*.example.com/*', 'https://example.com/'), true);
	assert.equal(matchesExtensionPattern('https://*.example.com/*', 'https://shop.example.com/item'), true);
	assert.equal(matchesExtensionPattern('https://*.example.com/*', 'https://example.net/'), false);
});

test('rejects unsupported or malformed patterns and URLs', () => {
	assert.equal(matchesExtensionPattern('file:///*', 'https://example.com/'), false);
	assert.equal(matchesExtensionPattern('https://example.com/*', 'not a URL'), false);
	assert.equal(matchesExtensionPattern('example.com', 'https://example.com/'), false);
});
