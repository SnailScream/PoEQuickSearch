'use strict';

const RELEASES_API =
  'https://api.github.com/repos/SnailScream/PoEQuickSearch/releases/latest';
const RELEASES_URL = 'https://github.com/SnailScream/PoEQuickSearch/releases/latest';

function parseVersion(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);
  if (!match) return null;
  return [Number(match[1]) || 0, Number(match[2]) || 0, Number(match[3]) || 0];
}

function isNewer(currentVersion, latestVersion) {
  const current = parseVersion(currentVersion);
  const latest = parseVersion(latestVersion);
  if (!current || !latest) return false;

  for (let index = 0; index < 3; index += 1) {
    if (latest[index] !== current[index]) return latest[index] > current[index];
  }
  return false;
}

function safeReleaseUrl(value) {
  try {
    const url = new URL(String(value ?? ''));
    if (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      url.pathname.startsWith('/SnailScream/PoEQuickSearch/releases/')
    ) {
      return url.toString();
    }
  } catch {
    // Fall back to the canonical releases page.
  }
  return RELEASES_URL;
}

async function checkForUpdates(currentVersion) {
  const response = await fetch(RELEASES_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `PoEQuickSearch/${String(currentVersion ?? '0.0.0')}`,
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}.`);
  }

  const release = await response.json();
  const latest = String(release?.tag_name ?? '').trim();
  if (!latest) throw new Error('Release response did not include a version.');

  return {
    available: isNewer(currentVersion, latest),
    current: String(currentVersion ?? ''),
    latest,
    url: safeReleaseUrl(release?.html_url ?? RELEASES_URL),
  };
}

module.exports = {
  RELEASES_URL,
  checkForUpdates,
  isNewer,
  safeReleaseUrl,
};
