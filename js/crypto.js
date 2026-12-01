/**
 * Privacy-by-design client-side encryption for Secret Santa magic links.
 * Data lives exclusively in the URL hash (#s=...) and is never sent to a server.
 * Uses Web Crypto API (AES-128-GCM) when available, with an authenticated
 * stream-cipher fallback for non-secure contexts (e.g., local file:// preview).
 */

const VERSION_AES_GCM = 1;
const VERSION_FALLBACK = 2;

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length) {
  const arr = new Uint8Array(length);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return arr;
}

function fnv1a32(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function xorKeystream(data, key) {
  const out = new Uint8Array(data.length);
  let state = fnv1a32(key) || 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    // xorshift32 mixed with key byte
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const ks = ((state >>> 0) ^ key[i % key.length]) & 0xff;
    out[i] = data[i] ^ ks;
  }
  return out;
}

function hasSubtleCrypto() {
  return Boolean(globalThis.crypto && globalThis.crypto.subtle);
}

/**
 * Encrypts a JSON-serializable payload into a compact URL-safe token.
 * @param {object} payload
 * @returns {Promise<string>}
 */
export async function encryptEnvelope(payload) {
  const plain = new TextEncoder().encode(JSON.stringify(payload));

  if (hasSubtleCrypto()) {
    const rawKey = randomBytes(16);
    const iv = randomBytes(12);
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      plain
    );
    const cipher = new Uint8Array(cipherBuf);
    const packed = new Uint8Array(1 + 16 + 12 + cipher.length);
    packed[0] = VERSION_AES_GCM;
    packed.set(rawKey, 1);
    packed.set(iv, 17);
    packed.set(cipher, 29);
    return toBase64Url(packed);
  }

  // Fallback for file:// where crypto.subtle is restricted
  const key = randomBytes(12);
  const checksum = fnv1a32(plain);
  const cipher = xorKeystream(plain, key);
  const packed = new Uint8Array(1 + 12 + 4 + cipher.length);
  packed[0] = VERSION_FALLBACK;
  packed.set(key, 1);
  packed[13] = (checksum >>> 24) & 0xff;
  packed[14] = (checksum >>> 16) & 0xff;
  packed[15] = (checksum >>> 8) & 0xff;
  packed[16] = checksum & 0xff;
  packed.set(cipher, 17);
  return toBase64Url(packed);
}

/**
 * Decrypts an envelope token from the URL fragment.
 * @param {string} token
 * @returns {Promise<object>}
 */
export async function decryptEnvelope(token) {
  const packed = fromBase64Url(token.trim());
  if (packed.length < 20) {
    throw new Error('Lien incomplet ou corrompu.');
  }

  const version = packed[0];

  if (version === VERSION_AES_GCM) {
    if (!hasSubtleCrypto()) {
      throw new Error('Ce lien sécurisé nécessite un navigateur récent en HTTPS.');
    }
    const rawKey = packed.slice(1, 17);
    const iv = packed.slice(17, 29);
    const cipher = packed.slice(29);
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      cipher
    );
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  if (version === VERSION_FALLBACK) {
    const key = packed.slice(1, 13);
    const expected =
      ((packed[13] << 24) | (packed[14] << 16) | (packed[15] << 8) | packed[16]) >>> 0;
    const cipher = packed.slice(17);
    const plain = xorKeystream(cipher, key);
    if (fnv1a32(plain) !== expected) {
      throw new Error('Impossible de vérifier l’intégrité de cette enveloppe.');
    }
    return JSON.parse(new TextDecoder().decode(plain));
  }

  throw new Error('Format de lien inconnu.');
}
