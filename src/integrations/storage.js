// Photo storage. Photos never go in the database (keeps RDS small and cheap); the
// database stores only a storage key. Deployed, files go to a PRIVATE S3 bucket
// through the app server using the Beanstalk instance's IAM role, so no AWS keys
// ever reach a browser. Locally the stub writes to ./.local-uploads/ (gitignored).
// Photo upload itself is a gated feature (after the Tuesday-night sync test).
const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

const LOCAL_DIR = path.join(__dirname, '..', '..', '.local-uploads');

/**
 * Store a file and return the key the database records in photo.storage_key.
 * @param {string} key  e.g. "entries/<entry uuid>/<photo uuid>.jpg"
 * @param {Buffer} body
 * @param {string} contentType
 * @returns {Promise<{ key: string, stubbed: boolean }>}
 */
async function putObject(key, body, contentType) {
  // Keys come from the app, but normalize anyway so a bad key can never climb out
  // of the uploads folder ("../").
  const safeKey = path.posix.normalize(key).replace(/^(\.\.(\/|$))+/, '');
  if (config.useStubs) {
    const target = path.join(LOCAL_DIR, safeKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
    console.log(`[storage:stub] wrote ${safeKey} (${contentType}, ${body.length} bytes)`);
    return { key: safeKey, stubbed: true };
  }
  throw new Error('storage.putObject: S3 integration not built yet (set USE_STUBS=true)');
}

module.exports = { putObject, bucket: config.storage.bucket };
