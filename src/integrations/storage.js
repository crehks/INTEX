// Photo storage. Photos stay out of the database; it stores only a key. Deployed, files go to a private S3 bucket through the app using the instance's IAM role,
// so no AWS keys reach a browser or the code. Locally a stub writes to ./.local-uploads/. S3 is used whenever S3_BUCKET is set.
// [extra, not from class: @aws-sdk/client-s3; class covered S3, IAM roles and instance profiles]
const fs = require('fs/promises');
const path = require('path');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const config = require('../config');

const LOCAL_DIR = path.join(__dirname, '..', '..', '.local-uploads');

const useS3 = Boolean(config.storage.bucket);
let s3;
const s3Client = () => (s3 = s3 || new S3Client({ region: config.storage.region }));

// Keys are made by the app ("field-photos/<uuid>.jpg"); refuse anything else.
function checkKey(key) {
  if (!/^[A-Za-z0-9._\/-]+$/.test(key) || key.includes('..') || key.startsWith('/')) throw new Error('Invalid storage key');
}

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
  if (useS3) {
    checkKey(key);
    await s3Client().send(new PutObjectCommand({ Bucket: config.storage.bucket, Key: key, Body: body, ContentType: contentType }));
    return { key, stubbed: false };
  }
  if (config.useStubs) {
    const target = localPath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    // The entry transaction serializes writes to this key; a retry can overwrite a partial file.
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
  if (useS3) {
    checkKey(key);
    try {
      const out = await s3Client().send(new GetObjectCommand({ Bucket: config.storage.bucket, Key: key }));
      return Buffer.from(await out.Body.transformToByteArray());
    } catch (err) {
      if (err.name === 'NoSuchKey') return null;
      throw err;
    }
  }
  if (!config.useStubs) throw new Error('storage.getObject: S3 integration not built yet (set USE_STUBS=true)');
  try {
    return await fs.readFile(localPath(key));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

module.exports = { putObject, getObject, bucket: config.storage.bucket };
