const USERNAME_RE = /^[\p{L}\p{M}\p{N}._-]{3,20}$/u;

export function isValidUsername(value) {
  return typeof value === 'string' && USERNAME_RE.test(value);
}
