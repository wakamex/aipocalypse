// A public rendering projection. The signed envelope remains attached so readers
// can check content, tags, board and pseudonym instead of trusting these copies.
export function postView(row, threadId = null) {
  const { post, pseudonym } = row.envelope;
  return { id: row.id, text: post.text, board: post.board, threadId,
    disclosed: post.tags.reduce((mask, [, value]) => mask | value, 0), tripcode: pseudonym,
    created: row.acceptedAt, envelope: row.envelope };
}
