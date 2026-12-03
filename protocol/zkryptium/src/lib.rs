//! Fixed application profile: SHA-256, six signer messages, no committed
//! application messages, and exactly one hidden pseudonym secret.
//! All group/scalar parsing and proof operations belong to ZKryptium.
use serde_json::json;
use wasm_bindgen::prelude::*;
use zkryptium::{
    bbsplus::{
        ciphersuites::{BbsCiphersuite, Bls12381Sha256},
        commitment::BlindFactor,
        generators::Generators,
        keys::{BBSplusPublicKey, BBSplusSecretKey},
        pseudonym::{BBSplusPseudonym, PseudonymSecret},
    },
    keys::pair::KeyPair,
    schemes::{
        algorithms::BBSplus,
        generics::{BlindSignature, Commitment, PoKSignature},
    },
};

type Suite = Bls12381Sha256;
type Scheme = BBSplus<Suite>;
const SIGNER_MESSAGES: usize = 6;
const NYMS: usize = 1;
type Result<T> = std::result::Result<T, JsValue>;
fn error(e: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&e.to_string())
}
fn bytes(value: &str) -> Result<Vec<u8>> {
    hex::decode(value).map_err(error)
}
fn scalar_bytes(value: &str) -> Result<[u8; 32]> {
    bytes(value)?
        .try_into()
        .map_err(|_| error("Expected 32 bytes"))
}
fn nym(value: &str) -> Result<PseudonymSecret> {
    PseudonymSecret::from_bytes(&scalar_bytes(value)?).map_err(error)
}
fn blind(value: &str) -> Result<BlindFactor> {
    BlindFactor::from_bytes(&scalar_bytes(value)?).map_err(error)
}
fn messages(value: &str) -> Result<Vec<Vec<u8>>> {
    let values: Vec<String> = serde_json::from_str(value).map_err(error)?;
    Ok(values.into_iter().map(String::into_bytes).collect())
}
fn full_messages(value: &str) -> Result<Vec<Vec<u8>>> {
    let result = messages(value)?;
    if result.len() != SIGNER_MESSAGES {
        return Err(error("Expected six signer messages"));
    }
    Ok(result)
}
fn indexes(value: &str) -> Result<Vec<usize>> {
    let result: Vec<usize> = serde_json::from_str(value).map_err(error)?;
    if result.first() != Some(&0)
        || result.iter().any(|i| *i >= SIGNER_MESSAGES)
        || result.windows(2).any(|pair| pair[0] >= pair[1])
    {
        return Err(error("Invalid disclosure layout"));
    }
    Ok(result)
}

#[wasm_bindgen]
pub fn new_issuer() -> Result<String> {
    Ok(hex::encode(
        KeyPair::<Scheme>::random()
            .map_err(error)?
            .private_key()
            .to_bytes(),
    ))
}

#[wasm_bindgen]
pub fn public_key(secret: &str) -> Result<String> {
    Ok(hex::encode(
        BBSplusSecretKey::from_bytes(&bytes(secret)?)
            .map_err(error)?
            .public_key()
            .to_bytes(),
    ))
}

#[wasm_bindgen]
pub fn validate_key(key: &str) -> Result<()> {
    BBSplusPublicKey::from_bytes(&bytes(key)?).map_err(error)?;
    Ok(())
}

#[wasm_bindgen]
pub fn new_request(secret: Option<String>) -> Result<String> {
    let holder = match secret {
        Some(s) => nym(&s)?,
        None => PseudonymSecret::random(),
    };
    let (commitment, blinding) =
        Commitment::<Scheme>::commit_with_nym(None, vec![holder.clone()]).map_err(error)?;
    Ok(json!({"secret": hex::encode(holder.to_bytes()), "blinding": hex::encode(blinding.to_bytes()),
        "commitment": hex::encode(commitment.to_bytes())}).to_string())
}

#[wasm_bindgen]
pub fn validate_request(commitment: &str) -> Result<()> {
    let commitment = bytes(commitment)?;
    // Draft serialization: G1 commitment + blind response + one nym response + challenge.
    if commitment.len() != 48 + 3 * 32 {
        return Err(error("Expected one hidden nym and no committed messages"));
    }
    let generators =
        Generators::create::<Suite>(NYMS + 1, Some(&[b"BLIND_", Suite::API_ID_NYM].concat()));
    Commitment::<Scheme>::deserialize_and_validate_commit(
        Some(&commitment),
        &generators,
        Some(Suite::API_ID_NYM),
    )
    .map_err(error)?;
    Ok(())
}

#[wasm_bindgen]
pub fn issue(
    secret: &str,
    commitment: &str,
    entropy: Option<String>,
    header: &str,
    known: &str,
) -> Result<String> {
    validate_request(commitment)?;
    let sk = BBSplusSecretKey::from_bytes(&bytes(secret)?).map_err(error)?;
    let entropy = match entropy {
        Some(s) => nym(&s)?,
        None => PseudonymSecret::random(),
    };
    let signature = BlindSignature::<Scheme>::blind_sign_with_nym(
        &sk,
        &sk.public_key(),
        Some(&bytes(commitment)?),
        NYMS,
        Some(header.as_bytes()),
        &entropy,
        Some(&full_messages(known)?),
    )
    .map_err(error)?;
    Ok(json!({"signature": hex::encode(signature.to_bytes()), "issuerEntropy": hex::encode(entropy.to_bytes())}).to_string())
}

#[wasm_bindgen]
pub fn finish(
    key: &str,
    signature: &str,
    secret: &str,
    blinding: &str,
    entropy: &str,
    header: &str,
    known: &str,
) -> Result<String> {
    let pk = BBSplusPublicKey::from_bytes(&bytes(key)?).map_err(error)?;
    let signature = BlindSignature::<Scheme>::from_bytes(
        &bytes(signature)?
            .try_into()
            .map_err(|_| error("Expected 80-byte signature"))?,
    )
    .map_err(error)?;
    let secrets = signature
        .verify_finalize_with_nym(
            &pk,
            Some(header.as_bytes()),
            Some(&full_messages(known)?),
            None,
            vec![nym(secret)?],
            Some(&nym(entropy)?),
            Some(&blind(blinding)?),
        )
        .map_err(error)?;
    Ok(hex::encode(secrets[0].to_bytes()))
}

#[wasm_bindgen]
pub fn present(
    key: &str,
    signature: &str,
    nym_secret: &str,
    blinding: &str,
    header: &str,
    presentation_header: &str,
    context: &str,
    known: &str,
    disclosed_indexes: &str,
) -> Result<String> {
    let pk = BBSplusPublicKey::from_bytes(&bytes(key)?).map_err(error)?;
    let (proof, pseudonym) = PoKSignature::<Scheme>::proof_gen_with_nym(
        &pk,
        &bytes(signature)?,
        Some(header.as_bytes()),
        Some(presentation_header.as_bytes()),
        &vec![nym(nym_secret)?],
        context.as_bytes(),
        Some(&full_messages(known)?),
        None,
        Some(&indexes(disclosed_indexes)?),
        None,
        Some(&blind(blinding)?),
    )
    .map_err(error)?;
    Ok(json!({"proof": hex::encode(proof.to_bytes()), "pseudonym": hex::encode(pseudonym.to_bytes())}).to_string())
}

#[wasm_bindgen]
pub fn verify(
    key: &str,
    proof: &str,
    pseudonym: &str,
    header: &str,
    presentation_header: &str,
    context: &str,
    disclosed: &str,
    disclosed_indexes: &str,
) -> Result<()> {
    let pk = BBSplusPublicKey::from_bytes(&bytes(key)?).map_err(error)?;
    let proof = PoKSignature::<Scheme>::from_bytes(&bytes(proof)?).map_err(error)?;
    let pseudonym = BBSplusPseudonym::from_bytes(&bytes(pseudonym)?).map_err(error)?;
    proof
        .proof_verify_with_nym(
            &pk,
            Some(header.as_bytes()),
            Some(presentation_header.as_bytes()),
            &pseudonym,
            context.as_bytes(),
            NYMS,
            Some(SIGNER_MESSAGES),
            Some(&messages(disclosed)?),
            None,
            Some(&indexes(disclosed_indexes)?),
            None,
        )
        .map_err(error)
}
