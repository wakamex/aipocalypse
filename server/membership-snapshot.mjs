import { tree } from '../protocol/shared.mjs';

// SQLite remains authoritative. Reuse hashing only while the ordered rows match.
export function membershipSnapshot(store, hash, onExpire) {
  let previousRows, previousSnapshot;
  return () => {
    if (store.expire()) onExpire();
    const members = store.members(), rows = JSON.stringify(members);
    if (rows !== previousRows) {
      const root = tree(members, hash).root;
      previousSnapshot = { members, root };
      previousRows = rows;
    }
    return previousSnapshot;
  };
}
