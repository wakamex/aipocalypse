export const BOARDS = {
  agi: { name: 'Artificial General Intelligence', tagline: 'Pushing the frontier' },
  mnm: { name: 'Make No Mistakes', tagline: 'Progress in AI safety.' },
  puc: { name: 'Permanent Underclass', tagline: 'How will AI reshape society?' },
  off: { name: 'Off-topic', tagline: 'Everything else.' },
};
export const validBoard = board => typeof board === 'string' && Object.hasOwn(BOARDS, board);
export const postBoard = post => post.board ?? 'off';
