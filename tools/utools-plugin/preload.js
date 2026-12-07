'use strict';

const ALLOWED_ORIGIN = 'https://fanpanba.com';

function sanitizePublicUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin !== ALLOWED_ORIGIN) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

window.fanpanbaBridge = {
  openExternal(rawUrl) {
    const safeUrl = sanitizePublicUrl(rawUrl);
    if (!safeUrl) return false;
    if (window.utools && typeof window.utools.shellOpenExternal === 'function') {
      window.utools.shellOpenExternal(safeUrl);
      if (typeof window.utools.hideMainWindow === 'function') {
        window.utools.hideMainWindow();
      }
      return true;
    }
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
    return true;
  },
};
