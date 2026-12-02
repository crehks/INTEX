// Photo storage. Photos never go in the database (keeps RDS small and cheap); the
// database stores only a storage key. Deployed, files go to a PRIVATE S3 bucket
// through the app server using the Beanstalk instance's IAM role, so no AWS keys
// ever reach a browser. Locally the stub writes to ./.local-uploads/ (gitignored).
const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

const LOCAL_DIR = path.join(__dirname, '..', '..', '.local-uploads');

function localPath(key) {
  const target = path.resolve(LOCAL_DIR, key);
  if (!target.startsWith(LOCAL_DIR + path.sep)) throw new Error('Invalid storage key');
  return target;
}

/**
 * Store a file and return the key the database records in photo.storage_key.
 * @param {string} key  e.g. "entries/<entry uuid>/<photo uuid>.jpg"
 * @param {Buffer} body
 * @param {string} contentType
 * @returns {Promise<{ key: string, stubbed: boolean }>}
 */
async function putObject(key, body, contentType) {
  if (config.useStubs) {
    const target = localPath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    // The entry transaction serializes writes to this key. A retry can overwrite
    // a partial staging file left behind if the server stopped mid-write.
    const temporary = `${target}.tmp`;
    try {
      await fs.writeFile(temporary, body);
      await fs.rename(temporary, target);
    } catch (err) {
      await fs.rm(temporary, { force: true });
      throw err;
    }
    return { key, stubbed: true };
  }
  throw new Error('storage.putObject: S3 integration not built yet (set USE_STUBS=true)');
}

async function getObject(key) {
  if (!config.useStubs) throw new Error('storage.getObject: S3 integration not built yet (set USE_STUBS=true)');
  try {
    return await fs.readFile(localPath(key));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

module.exports = { putObject, getObject, bucket: config.storage.bucket };
