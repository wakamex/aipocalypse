// Reviewed for bb.js 5.2.0, UltraHonk ZK, noir-recursive (no IPA accumulation).
// See PARAMETER_SIZE_TEST.md. Recheck sizing when the circuit or backend changes.
export const provingParameters = Object.freeze({
  bbVersion: '5.2.0',
  circuitSha256: '3596a5f0723e3c114e54619f611f70a69ac9ccbab7328b6dc9578b6e01cd876b',
  numGates: 21862,
  numPoints: 32768,
  g1Sha256: '50d2f4e9567be2b8e382cedfd078b96a3428a94597b7e88c4116e105d578ce77',
  verificationKeySha256: '95c7b954d03b80513834b9a87282c2ca159dd0946a06c1ef2b9ec19dec2af0e2',
});
export const g1Bytes = provingParameters.numPoints * 64;
export const verificationKeyBytes = 3680;
export const parameterBytes = g1Bytes + 128 + verificationKeyBytes;
export const g1Path = `/proving/g1-${provingParameters.g1Sha256}`;
export const verificationKeyPath = `/proving/vk-${provingParameters.verificationKeySha256}`;
