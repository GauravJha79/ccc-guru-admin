import { hygraphRequest } from '../lib/hygraph';

export interface HygraphAssetUploadResult {
  id: string;
  url: string;
  fileName: string;
  size?: number;
  mimeType?: string;
  width?: number;
  height?: number;
}

interface S3UploadPostData {
  url: string;
  date: string;
  key: string;
  signature: string;
  algorithm: string;
  policy: string;
  credential: string;
  securityToken?: string | null;
}

interface CreateAssetResponse {
  createAsset: {
    id: string;
    url: string;
    upload?: {
      status: string;
      error?: {
        code: string;
        message: string;
      } | null;
      requestPostData?: S3UploadPostData | null;
    } | null;
  };
}

interface PublishAssetResponse {
  publishAsset: {
    id: string;
    url: string;
    fileName?: string;
    mimeType?: string;
    size?: number;
    stage?: string;
  };
}

/**
 * Sanitizes a filename to prevent S3 key encoding or special character issues.
 */
function sanitizeFileName(fileName: string, mimeType?: string): string {
  const parts = fileName.split('.');
  const ext = parts.length > 1 ? parts.pop() : '';
  const base = parts.join('.');
  const safeBase = base.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 50);
  let safeExt = (ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!safeExt) {
    if (mimeType === 'application/pdf') safeExt = 'pdf';
    else if (mimeType?.includes('png')) safeExt = 'png';
    else if (mimeType?.includes('jpeg') || mimeType?.includes('jpg')) safeExt = 'jpg';
    else if (mimeType?.includes('webp')) safeExt = 'webp';
    else safeExt = 'bin';
  }
  const defaultBase = safeExt === 'pdf' ? 'document' : 'asset';
  return `${Date.now()}-${safeBase || defaultBase}.${safeExt}`;
}

/**
 * Uploads a local File or Blob directly to Hygraph Assets.
 * Uses the modern Hygraph GraphQL Asset Creation + Signed S3 Multipart POST + Auto-Publish workflow.
 *
 * @param file The File or Blob to upload
 * @param customFileName Optional explicit file name (useful when uploading raw Blobs)
 * @returns HygraphAssetUploadResult containing asset ID and public graphassets CDN URL
 */
export async function uploadAssetToHygraph(
  file: File | Blob,
  customFileName?: string
): Promise<HygraphAssetUploadResult> {
  const originalName =
    customFileName ||
    (file instanceof File
      ? file.name
      : file.type === 'application/pdf'
      ? 'document.pdf'
      : 'asset.png');
  const safeFileName = sanitizeFileName(originalName, file.type);

  // Step 1: Request S3 upload signature from Hygraph Content API
  const createAssetMutation = `
    mutation CreateAssetEntry {
      createAsset(data: {}) {
        id
        url
        upload {
          status
          error {
            code
            message
          }
          requestPostData {
            url
            date
            key
            signature
            algorithm
            policy
            credential
            securityToken
          }
        }
      }
    }
  `;

  let createRes: CreateAssetResponse;
  try {
    createRes = await hygraphRequest<CreateAssetResponse>(createAssetMutation);
  } catch (err: any) {
    console.error('Hygraph createAsset mutation failed:', err);
    throw new Error(`Failed to initiate Hygraph asset upload: ${err.message || String(err)}`);
  }

  const asset = createRes.createAsset;
  const postData = asset.upload?.requestPostData;

  if (!postData || !postData.url) {
    const errorMsg = asset.upload?.error?.message || 'No upload signature returned by Hygraph.';
    throw new Error(`Hygraph asset initialization failed: ${errorMsg}`);
  }

  // Step 2: Upload file binary directly to signed AWS S3 destination
  const formData = new FormData();
  const s3Key = postData.key.replace('${filename}', safeFileName);

  formData.append('key', s3Key);
  formData.append('x-amz-algorithm', postData.algorithm);
  formData.append('x-amz-credential', postData.credential);
  formData.append('x-amz-date', postData.date);
  formData.append('policy', postData.policy);
  formData.append('x-amz-signature', postData.signature);

  if (postData.securityToken) {
    formData.append('x-amz-security-token', postData.securityToken);
  }

  // File blob MUST be appended last for AWS S3 multipart POST requests
  formData.append('file', file, safeFileName);

  const s3Response = await fetch(postData.url, {
    method: 'POST',
    body: formData,
  });

  if (!s3Response.ok && s3Response.status !== 204 && s3Response.status !== 201) {
    const errorText = await s3Response.text().catch(() => '');
    console.error('S3 direct upload failed:', s3Response.status, errorText);
    throw new Error(`Failed to upload asset binary to Hygraph storage (HTTP ${s3Response.status}).`);
  }

  // Step 3: Publish asset so it is immediately accessible on the global graphassets CDN
  let publishedUrl = asset.url;
  const publishMutation = `
    mutation PublishAssetEntry($id: ID!) {
      publishAsset(where: { id: $id }, to: [PUBLISHED]) {
        id
        url
        fileName
        mimeType
        size
        stage
      }
    }
  `;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      // Grace delay to allow Hygraph S3 ingestion worker to register file headers
      await new Promise((resolve) => setTimeout(resolve, attempt === 1 ? 1200 : attempt === 2 ? 2200 : 3500));
      const pubRes = await hygraphRequest<PublishAssetResponse>(publishMutation, { id: asset.id });
      if (pubRes?.publishAsset?.url) {
        publishedUrl = pubRes.publishAsset.url;
      }
      break;
    } catch (pubErr) {
      if (attempt === 3) {
        // Non-fatal: Asset is uploaded, even if publish stage takes an extra second
        console.warn('Hygraph asset auto-publish notice (draft URL active):', pubErr);
      }
    }
  }

  return {
    id: asset.id,
    url: publishedUrl || asset.url,
    fileName: safeFileName,
    size: file.size,
    mimeType:
      file.type ||
      (safeFileName.endsWith('.pdf') ? 'application/pdf' : 'image/png'),
  };
}

/**
 * Uploads a base64 encoded image string (or data: URL) to Hygraph Assets.
 */
export async function uploadBase64ImageToHygraph(
  base64Data: string,
  fileNameHint: string = 'ai-banner'
): Promise<HygraphAssetUploadResult> {
  let mime = 'image/png';
  let cleanBase64 = base64Data;

  const dataUriMatch = base64Data.match(/^data:([^;]+);base64,(.+)$/);
  if (dataUriMatch) {
    mime = dataUriMatch[1];
    cleanBase64 = dataUriMatch[2];
  }

  const byteCharacters = atob(cleanBase64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: mime });

  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
  const file = new File([blob], `${fileNameHint}.${ext}`, { type: mime });

  return uploadAssetToHygraph(file);
}

/**
 * Uploads an image from an external public URL into Hygraph Assets.
 */
export async function uploadRemoteImageToHygraph(
  remoteUrl: string,
  fileNameHint: string = 'remote-image'
): Promise<HygraphAssetUploadResult> {
  const response = await fetch(remoteUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch remote image from ${remoteUrl} (HTTP ${response.status})`);
  }

  const blob = await response.blob();
  const contentType = response.headers.get('content-type') || 'image/jpeg';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';

  const file = new File([blob], `${fileNameHint}.${ext}`, { type: contentType });
  return uploadAssetToHygraph(file);
}


export async function ensureExternalImageUrl(
  imageUrl: string,
  fileNameHint: string = 'blog-banner'
): Promise<string> {
  if (!imageUrl || !imageUrl.trim()) return '';
  const trimmed = imageUrl.trim();

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  if (trimmed.startsWith('data:image/')) {
    try {
      const res = await uploadBase64ImageToHygraph(trimmed, fileNameHint);
      return res.url;
    } catch (err: any) {
      console.error('Failed to convert Base64 image to Hygraph asset:', err);
      throw new Error(
        `Failed to upload banner image to CDN: ${err.message || String(err)}. Base64 images cannot be saved directly to Hygraph due to the 30KB request limit.`
      );
    }
  }

  return trimmed;
}

export async function processAndUploadContentImages(content: string): Promise<string> {
  if (!content || !content.includes('data:image/')) {
    return content;
  }

  const dataUriRegex = /data:image\/[a-zA-Z0-9.+_-]+;base64,[A-Za-z0-9+/=]+/g;
  const matches = content.match(dataUriRegex);
  if (!matches || matches.length === 0) {
    return content;
  }

  let updatedContent = content;
  const uniqueMatches = Array.from(new Set(matches));

  for (let i = 0; i < uniqueMatches.length; i++) {
    const dataUri = uniqueMatches[i];
    try {
      const uploadRes = await uploadBase64ImageToHygraph(
        dataUri,
        `content-img-${Date.now()}-${i + 1}`
      );
      updatedContent = updatedContent.split(dataUri).join(uploadRes.url);
    } catch (err: any) {
      console.error(`Failed to upload inline content image ${i + 1}:`, err);
      throw new Error(
        `Failed to upload pasted image in article content to Hygraph Assets: ${err.message || String(err)}. Please remove the pasted image and use the Image Upload button instead.`
      );
    }
  }

  return updatedContent;
}
