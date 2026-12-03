fn main(
    root_packed: pub [u128; 2],
    scope_packed: pub [u128; 2],
    post_hash_packed: pub [u128; 2],
    disclosed: pub u32,
    show_tripcode: pub bool,
    scalar: Field,
    claims: u32,
    index: u32,
    siblings: [[u8; 32]; 10],
    trip_secret: [u8; 32],
) -> pub [[u128; 2]; 3] {
    let root = unpack(root_packed);
    let scope = unpack(scope_packed);
    let post_hash = unpack(post_hash_packed);
    // Retain the tested nonzero canonical secret range.
    assert(scalar != 0);
    let scalar_bytes: [u8; 32] = scalar.to_le_bytes();
    let mut lo: u128 = 0;
    let mut hi: u128 = 0;
    for i in 0..16 {
        lo = lo | ((scalar_bytes[i] as u128) << ((i * 8) as u128));
        hi = hi | ((scalar_bytes[i + 16] as u128) << ((i * 8) as u128));
    }
    assert(hi < 0x10000000000000000000000000000000
        | ((hi == 0x10000000000000000000000000000000) & (lo < 0x14def9dea2f79cd65812631a5cf5d3ed)));
    assert(index < 1024);
    assert((disclosed & claims) == disclosed);
    // Posting-core control: secret commitment already admitted to a tree.
    // No SSH account-control relation is established by this variant.
    let mut commitment_input = [0; 33];
    commitment_input[0] = 6;
    for i in 0..32 { commitment_input[i + 1] = scalar_bytes[i]; }
    let key = digest(commitment_input);
    let mut leaf = [0; 37];
    leaf[0] = 1;
    for i in 0..32 { leaf[i + 1] = key[i]; }
    for i in 0..4 { leaf[33 + i] = (claims >> ((i * 8) as u32)) as u8; }
    let mut node = digest(leaf);
    for level in 0..10 {
        let right = ((index >> (level as u32)) & 1) == 1;
        let mut pair = [0; 65];
        pair[0] = 2;
        for i in 0..32 {
            pair[i + 1] = if right { siblings[level][i] } else { node[i] };
            pair[i + 33] = if right { node[i] } else { siblings[level][i] };
        }
        node = digest(pair);
    }
    assert(node == root);
    let secret: [u8; 32] = scalar.to_le_bytes();
    let mut quota_input = [0; 65];
    quota_input[0] = 3;
    let mut trip_input = [0; 65];
    trip_input[0] = 4;
    for i in 0..32 {
        quota_input[i + 1] = secret[i];
        quota_input[i + 33] = scope[i];
        trip_input[i + 1] = secret[i];
        trip_input[i + 33] = trip_secret[i];
    }
    let nullifier = digest(quota_input);
    let tripcode = if show_tripcode { digest(trip_input) } else { [0; 32] };
    // Explicitly constrain every post digest byte in the proved statement.
    let mut binding = [0; 65];
    binding[0] = 5;
    for i in 0..32 {
        binding[i + 1] = nullifier[i];
        binding[i + 33] = post_hash[i];
    }
    [pack(nullifier), pack(tripcode), pack(digest(binding))]
}

fn digest<let N: u32>(bytes: [u8; N]) -> [u8; 32] {
    // Length and exact 16-byte limbs prevent padding collisions or field reduction.
    let mut fields: [Field; (N + 15) / 16 + 1] = [0; (N + 15) / 16 + 1];
    fields[0] = N as Field;
    for i in 0..N {
        fields[i / 16 + 1] += (bytes[i] as Field) * (256 as Field).pow_32((i % 16) as Field);
    }
    poseidon::poseidon2::Poseidon2::hash(fields, (N + 15) / 16 + 1).to_le_bytes()
}

fn unpack(packed: [u128; 2]) -> [u8; 32] {
    let mut bytes = [0; 32];
    for i in 0..32 { bytes[i] = (packed[i / 16] >> (((i % 16) * 8) as u128)) as u8; }
    bytes
}
fn pack(bytes: [u8; 32]) -> [u128; 2] {
    let mut packed: [u128; 2] = [0; 2];
    for i in 0..32 { packed[i / 16] = packed[i / 16] | ((bytes[i] as u128) << (((i % 16) * 8) as u128)); }
    packed
}
