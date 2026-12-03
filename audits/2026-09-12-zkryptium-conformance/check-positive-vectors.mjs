// Read-only, positive fixture checks. Does not construct malformed proofs.
// node check-positive-vectors.mjs ZKRYPTIUM_ROOT DIGITALBAZAAR_ROOT SPEC_ROOT
import {readFile, readdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const [zk, db, spec] = process.argv.slice(2).map(p => resolve(p));
if (!zk || !db || !spec) throw new Error('Supply three repository roots');
const moduleAt = path => import(pathToFileURL(join(db, path)).href);
const bbs = await moduleAt('lib/index.js');
const blind = await moduleAt('lib/bbs/blind/interface.js');
const {CIPHERSUITES} = await moduleAt('lib/bbs/ciphersuites.js');
const bytes = value => Uint8Array.from(Buffer.from(value ?? '', 'hex'));
const hex = value => Buffer.from(value).toString('hex');
const scalar = value => value == null ? 0n : BigInt(`0x${value}`);
const hash = value => createHash('sha256').update(value).digest('hex');
const records = [];
const provenance = [];

for (const [suite, name, ciphersuite] of [
  ['bls12-381-sha-256', 'BLS12-381-SHA-256', CIPHERSUITES.BLS12381_SHA256],
  ['bls12-381-shake-256', 'BLS12-381-SHAKE-256', CIPHERSUITES.BLS12381_SHAKE256]
]) {
  for (const family of ['fixture_data', 'fixture_data_blind']) {
    for (const kind of ['signature', 'proof']) {
      const directory = join(zk, 'fixture_data', family, suite, kind);
      for (const file of (await readdir(directory)).sort()) {
        if (!file.endsWith('.json')) continue;
        const raw = await readFile(join(directory, file));
        const f = JSON.parse(raw);
        if (f.result?.valid !== true) continue;
        const record = {family, suite, kind, file, fixtureSha256: hash(raw)};
        if (family === 'fixture_data') {
          try {
            const source = await readFile(join(spec, 'tooling/fixtures', family, suite, kind, file));
            provenance.push({suite, kind, file, byteIdentical: raw.equals(source),
              jsonIdentical: JSON.stringify(f) === JSON.stringify(JSON.parse(source)), sourceSha256: hash(source)});
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            provenance.push({suite, kind, file, missing: true});
          }
        }
        try {
          if (family === 'fixture_data' && kind === 'signature') {
            const args = {secretKey: bytes(f.signerKeyPair.secretKey), publicKey: bytes(f.signerKeyPair.publicKey),
              header: bytes(f.header), messages: f.messages.map(bytes), ciphersuite: name};
            record.generatedMatches = hex(await bbs.sign(args)) === f.signature;
            record.verified = await bbs.verifySignature({...args, signature: bytes(f.signature)});
          } else if (family === 'fixture_data') {
            record.verified = await bbs.verifyProof({publicKey: bytes(f.signerPublicKey), proof: bytes(f.proof),
              header: bytes(f.header), presentationHeader: bytes(f.presentationHeader),
              disclosedMessageIndexes: f.disclosedIndexes,
              disclosedMessages: f.disclosedIndexes.map(i => bytes(f.messages[i])), ciphersuite: name});
          } else if (kind === 'signature') {
            const args = {SK: scalar(f.signerKeyPair.secretKey), PK: bytes(f.signerKeyPair.publicKey),
              commitment_with_proof: bytes(f.commitmentWithProof), header: bytes(f.header),
              messages: f.messages.map(bytes), ciphersuite};
            record.generatedMatches = hex(await blind.BlindSign(args)) === f.signature;
            record.verified = await blind.BlindVerify({...args, signature: bytes(f.signature),
              committed_messages: (f.committedMessages ?? []).map(bytes), secret_prover_blind: scalar(f.proverBlind)});
          } else {
            const disclosed = Object.entries(f.revealedMessages ?? {}).sort((a,b) => Number(a[0])-Number(b[0]));
            const committed = Object.entries(f.revealedCommittedMessages ?? {}).sort((a,b) => Number(a[0])-Number(b[0]));
            record.verified = await blind.BlindProofVerify({PK: bytes(f.signerPublicKey), proof: bytes(f.proof),
              header: bytes(f.header), ph: bytes(f.presentationHeader), L: f.L,
              disclosed_messages: disclosed.map(([,v]) => bytes(v)), disclosed_indexes: disclosed.map(([i]) => Number(i)),
              disclosed_committed_messages: committed.map(([,v]) => bytes(v)),
              disclosed_committed_indexes: committed.map(([i]) => Number(i)), ciphersuite});
          }
        } catch (error) {
          record.error = error.message;
        }
        records.push(record);
      }
    }
  }
}
const failed = records.filter(r => r.error || r.verified !== true || r.generatedMatches === false);
console.log(JSON.stringify({summary: {positiveFixtures: records.length, failed: failed.length,
  baseSourceChecks: provenance.length, baseByteIdentical: provenance.filter(p => p.byteIdentical).length,
  signatureGenerations: records.filter(r => r.generatedMatches !== undefined).length}, provenance, records}, null, 2));
if (failed.length) process.exitCode = 1;
