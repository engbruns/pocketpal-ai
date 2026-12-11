export function workspacePath(value: unknown, root = false): string {
  if (root && (value === undefined || value === '.')) return '';
  if (typeof value !== 'string' || !value || value.length > 240) {
    throw new Error('Expected a relative workspace path.');
  }
  const parts = value.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || p.startsWith('.') ||
      /[\\:\u0000-\u001f\u007f]/.test(p) || p.trim() !== p)) {
    throw new Error('Invalid workspace path.');
  }
  return parts.join('/');
}
