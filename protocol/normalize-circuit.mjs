// Nargo embeds absolute source paths. Normalize diagnostic paths before hashing
// or publishing the artifact; bytecode, ABI and source contents remain unchanged.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
const path = new URL('./circuit/target/direct_post.json', import.meta.url);
const circuit = JSON.parse(readFileSync(path));
for (const [id, file] of Object.entries(circuit.file_map || {})) {
  file.path = `source/${id}/${basename(file.path)}`;
}
writeFileSync(path, JSON.stringify(circuit));
