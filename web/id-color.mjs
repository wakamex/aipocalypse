// Use only the displayed ID: color must not reveal extra pseudonym bits.
export function postingIdClass(id) {
  const visible = id?.slice(0, 12);
  return /^[0-9a-f]{12}$/.test(visible || '') ? `id-color-${parseInt(visible, 16) % 8}` : '';
}
