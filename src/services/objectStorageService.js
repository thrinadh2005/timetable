const crypto = require('crypto');
const path = require('path');

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sanitizeFilename(name) {
  return path.basename(String(name || 'upload.bin')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getStorageProvider() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_STORAGE_BUCKET) {
    return 'supabase-storage';
  }
  if (process.env.S3_BUCKET && process.env.S3_ENDPOINT && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    return 's3-compatible';
  }
  return 'none';
}

function signAwsV4Headers({ method, endpointUrl, bucket, key, region, accessKey, secretKey, payloadHash, contentType }) {
  const url = new URL(endpointUrl);
  const host = url.host;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = `/${bucket}/${key}`.replace(/\/+/g, '/');

  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = [
    `content-type:${contentType}`,
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`
  ].join('\n') + '\n';

  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')
  ].join('\n');

  const kDate = crypto.createHmac('sha256', `AWS4${secretKey}`).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(region).digest();
  const kService = crypto.createHmac('sha256', kRegion).update('s3').digest();
  const kSigning = crypto.createHmac('sha256', kService).update('aws4_request').digest();
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    targetUrl: `${url.origin}${canonicalUri}`,
    headers: {
      'content-type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    }
  };
}

/**
 * Archives original timetable uploads to external object storage (Supabase Storage or S3).
 * Never stores files inside local container storage; returns metadata + SHA-256 even when bucket env vars are unset.
 */
async function archiveUploadedDocument(buffer, originalFilename, departmentId = 'CSE') {
  const sha256 = computeSha256(buffer);
  const safeName = sanitizeFilename(originalFilename);
  const dept = String(departmentId || 'CSE').trim().toUpperCase();
  const storageKey = `timetables/${dept}/${Date.now()}-${sha256.slice(0, 10)}-${safeName}`;
  const provider = getStorageProvider();
  const ext = path.extname(safeName).toLowerCase();
  const contentType = ext === '.pdf'
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  if (provider === 'supabase-storage') {
    const baseUrl = process.env.SUPABASE_URL.replace(/\/$/, '');
    const bucket = process.env.SUPABASE_STORAGE_BUCKET;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const uploadResp = await fetch(`${baseUrl}/storage/v1/object/${bucket}/${storageKey}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'content-type': contentType,
        'x-upsert': 'true'
      },
      body: buffer
    });

    if (!uploadResp.ok) {
      const errText = await uploadResp.text();
      throw new Error(`Supabase Storage archival failed (${uploadResp.status}): ${errText.slice(0, 180)}`);
    }

    let signedUrl = null;
    try {
      const signResp = await fetch(`${baseUrl}/storage/v1/object/sign/${bucket}/${storageKey}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ expiresIn: 3600 })
      });
      if (signResp.ok) {
        const signJson = await signResp.json();
        signedUrl = signJson.signedURL ? `${baseUrl}/storage/v1${signJson.signedURL}` : null;
      }
    } catch {
      signedUrl = null;
    }

    return {
      stored: true,
      provider,
      bucket,
      storageKey,
      sha256,
      bytes: buffer.length,
      signedUrl
    };
  }

  if (provider === 's3-compatible') {
    const bucket = process.env.S3_BUCKET;
    const region = process.env.S3_REGION || 'us-east-1';
    const { targetUrl, headers } = signAwsV4Headers({
      method: 'PUT',
      endpointUrl: process.env.S3_ENDPOINT,
      bucket,
      key: storageKey,
      region,
      accessKey: process.env.AWS_ACCESS_KEY_ID,
      secretKey: process.env.AWS_SECRET_ACCESS_KEY,
      payloadHash: sha256,
      contentType
    });

    const putResp = await fetch(targetUrl, { method: 'PUT', headers, body: buffer });
    if (!putResp.ok) {
      throw new Error(`S3 object upload failed (${putResp.status})`);
    }
    return {
      stored: true,
      provider,
      bucket,
      storageKey,
      sha256,
      bytes: buffer.length,
      signedUrl: targetUrl
    };
  }

  return {
    stored: false,
    provider: 'memory-only',
    bucket: null,
    storageKey,
    sha256,
    bytes: buffer.length,
    signedUrl: null
  };
}

module.exports = {
  getStorageProvider,
  archiveUploadedDocument
};
