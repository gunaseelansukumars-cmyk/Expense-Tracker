'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_UPLOADS_DIR = path.join(__dirname, '..', 'data', 'uploads');

const RECEIPT_TYPES = {
  'image/jpeg': {
    ext: '.jpg',
    mime: 'image/jpeg',
    check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: '.png',
    mime: 'image/png',
    check: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  'image/webp': {
    ext: '.webp',
    mime: 'image/webp',
    check: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'application/pdf': {
    ext: '.pdf',
    mime: 'application/pdf',
    check: (b) => b.length >= 5 && b.subarray(0, 5).toString('ascii') === '%PDF-',
  },
};

function validateReceiptUpload(contentType, buffer) {
  const normalizedType = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const typeInfo = RECEIPT_TYPES[normalizedType];
  if (!typeInfo) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Allowed types: JPG, PNG, WEBP, or PDF.',
    };
  }
  if (!buffer || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }
  if (!typeInfo.check(buffer)) {
    return {
      ok: false,
      status: 400,
      error: 'File contents do not match the declared image or PDF format.',
    };
  }
  return { ok: true, typeInfo };
}

function signCloudinaryParams(params, apiSecret) {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex');
}

function extractCloudinaryPublicId(receiptUrl) {
  // Matches https://res.cloudinary.com/<cloud>/<resource_type>/upload/(v123/)?<public_id>.<ext>
  const match = receiptUrl.match(
    /https?:\/\/res\.cloudinary\.com\/[^/]+\/(image|raw)\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i
  );
  if (!match) return null;
  return { resourceType: match[1].toLowerCase(), publicId: match[2] };
}

function hmacSha256(key, data, encoding) {
  const h = crypto.createHmac('sha256', key).update(data);
  return encoding ? h.digest(encoding) : h.digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function buildS3SignedHeaders({
  method,
  endpointUrl,
  objectKey,
  region,
  accessKeyId,
  secretAccessKey,
  contentType,
  payloadHash,
  now = new Date(),
}) {
  const parsed = new URL(endpointUrl);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const basePath = parsed.pathname.replace(/\/$/, '');
  const canonicalUri = `${basePath}/${objectKey}`.replace(/\/+/g, '/');

  const headersMap = {
    host: parsed.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headersMap['content-type'] = contentType;
  }

  const sortedKeys = Object.keys(headersMap).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersMap[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign, 'hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `${parsed.origin}${canonicalUri}`,
    headers: {
      ...headersMap,
      Authorization: authorization,
    },
  };
}

/**
 * Creates a receipt storage adapter supporting Cloudinary, AWS S3 (or compatible), and local disk fallback.
 * @param {{ uploadsDir?: string, env?: object, fetchImpl?: typeof fetch }} [options]
 */
function createReceiptStorage(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const uploadsDir = options.uploadsDir || env.EXPENSE_UPLOADS_DIR || DEFAULT_UPLOADS_DIR;

  const hasCloudinary = Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
  const hasS3 = Boolean(
    env.S3_BUCKET && env.S3_REGION && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
  );

  const provider = hasCloudinary ? 'cloudinary' : hasS3 ? 's3' : 'local';
  if (provider === 'local') {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const s3EndpointBase = hasS3
    ? (env.S3_ENDPOINT || `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com`).replace(
        /\/$/,
        ''
      )
    : '';
  const s3PublicBase = hasS3
    ? (env.S3_PUBLIC_URL || s3EndpointBase).replace(/\/$/, '')
    : '';

  async function uploadReceipt({ userId, buffer, contentType, originalName }) {
    const check = validateReceiptUpload(contentType, buffer);
    if (!check.ok) {
      const err = new Error(check.error);
      err.statusCode = check.status;
      throw err;
    }

    const { typeInfo } = check;
    const safeName = path.basename(originalName || `receipt${typeInfo.ext}`).slice(0, 120);

    if (provider === 'cloudinary') {
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `expense-tracker/user-${userId}`;
      const publicId = crypto.randomUUID();
      const resourceType = typeInfo.mime === 'application/pdf' ? 'raw' : 'image';
      const signature = signCloudinaryParams(
        { folder, public_id: publicId, timestamp },
        env.CLOUDINARY_API_SECRET
      );

      const form = new FormData();
      form.append('file', new Blob([buffer], { type: typeInfo.mime }), safeName);
      form.append('api_key', env.CLOUDINARY_API_KEY);
      form.append('timestamp', String(timestamp));
      form.append('folder', folder);
      form.append('public_id', publicId);
      form.append('signature', signature);

      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        env.CLOUDINARY_CLOUD_NAME
      )}/${resourceType}/upload`;
      const res = await fetchImpl(endpoint, { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.secure_url) {
        const err = new Error(data.error?.message || 'Cloudinary upload failed.');
        err.statusCode = 502;
        throw err;
      }

      return {
        receipt_url: data.secure_url,
        receipt_name: safeName,
        size: buffer.length,
        provider: 'cloudinary',
      };
    }

    if (provider === 's3') {
      const objectKey = `receipts/user-${userId}/${crypto.randomUUID()}${typeInfo.ext}`;
      const payloadHash = sha256Hex(buffer);
      const signed = buildS3SignedHeaders({
        method: 'PUT',
        endpointUrl: s3EndpointBase,
        objectKey,
        region: env.S3_REGION,
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        contentType: typeInfo.mime,
        payloadHash,
      });

      const res = await fetchImpl(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: buffer,
      });
      if (!res.ok) {
        const err = new Error(`S3 upload failed (${res.status}).`);
        err.statusCode = 502;
        throw err;
      }

      return {
        receipt_url: `${s3PublicBase}/${objectKey}`,
        receipt_name: safeName,
        size: buffer.length,
        provider: 's3',
      };
    }

    // Local disk storage
    fs.mkdirSync(uploadsDir, { recursive: true });
    const storedName = `${userId}-${crypto.randomUUID()}${typeInfo.ext}`;
    fs.writeFileSync(path.join(uploadsDir, storedName), buffer);

    return {
      receipt_url: `/api/receipts/${storedName}`,
      receipt_name: safeName,
      size: buffer.length,
      provider: 'local',
    };
  }

  async function deleteReceipt(receiptUrl) {
    if (!receiptUrl) return;

    if (receiptUrl.startsWith('/api/receipts/')) {
      const filename = path.basename(receiptUrl);
      if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return;
      const target = path.join(uploadsDir, filename);
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // ignore cleanup failure
        }
      }
      return;
    }

    if (provider === 'cloudinary') {
      const parsed = extractCloudinaryPublicId(receiptUrl);
      if (!parsed) return;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signCloudinaryParams(
        { public_id: parsed.publicId, timestamp },
        env.CLOUDINARY_API_SECRET
      );
      const form = new FormData();
      form.append('public_id', parsed.publicId);
      form.append('api_key', env.CLOUDINARY_API_KEY);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);

      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        env.CLOUDINARY_CLOUD_NAME
      )}/${parsed.resourceType}/destroy`;
      await fetchImpl(endpoint, { method: 'POST', body: form }).catch(() => {});
      return;
    }

    if (provider === 's3' && receiptUrl.startsWith(s3PublicBase + '/')) {
      const objectKey = receiptUrl.slice(s3PublicBase.length + 1);
      if (!objectKey) return;
      const signed = buildS3SignedHeaders({
        method: 'DELETE',
        endpointUrl: s3EndpointBase,
        objectKey,
        region: env.S3_REGION,
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        payloadHash: sha256Hex(''),
      });
      await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers }).catch(() => {});
    }
  }

  function resolveLocalFile(filename) {
    if (!/^\d+-[a-f0-9-]+\.(jpg|png|webp|pdf)$/i.test(filename)) {
      return null;
    }
    const filePath = path.join(uploadsDir, filename);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    return filePath;
  }

  return {
    provider,
    uploadsDir,
    uploadReceipt,
    deleteReceipt,
    resolveLocalFile,
  };
}

module.exports = {
  RECEIPT_TYPES,
  validateReceiptUpload,
  signCloudinaryParams,
  buildS3SignedHeaders,
  createReceiptStorage,
};
