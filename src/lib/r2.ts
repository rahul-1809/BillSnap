import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  isAllowedMimeType,
  sanitizeDownloadFileName,
} from "@/lib/upload-validation";

let cachedClient: S3Client | null = null;

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error(
      "Cloudflare R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) must be configured"
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

function getR2Client(): { client: S3Client; bucketName: string } {
  const config = getR2Config();

  if (!cachedClient) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  return { client: cachedClient, bucketName: config.bucketName };
}

export async function uploadBillObject(
  key: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  const { client, bucketName } = getR2Client();

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "private, max-age=31536000, immutable",
    })
  );
}

export interface HeadBillObjectResult {
  contentType: string | null;
  contentLength: number;
}

export async function headBillObject(
  key: string
): Promise<HeadBillObjectResult | null> {
  const { client, bucketName } = getR2Client();

  try {
    const response = await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: key,
      })
    );
    return {
      contentType: response.ContentType?.trim().toLowerCase() ?? null,
      contentLength:
        typeof response.ContentLength === "number" ? response.ContentLength : 0,
    };
  } catch (err) {
    const status = (
      err as { $metadata?: { httpStatusCode?: number }; name?: string }
    );
    if (
      status?.name === "NotFound" ||
      status?.name === "NoSuchKey" ||
      status?.$metadata?.httpStatusCode === 404
    ) {
      return null;
    }
    throw err;
  }
}

export interface SignedBillUrlOptions {
  contentType?: string | null;
  fileName?: string | null;
  download?: boolean;
}

export async function getSignedBillUrl(
  key: string,
  expiresInSeconds = 300,
  options: SignedBillUrlOptions = {}
): Promise<string> {
  const { client, bucketName } = getR2Client();

  const safeContentType =
    options.contentType && isAllowedMimeType(options.contentType)
      ? options.contentType.trim().toLowerCase()
      : undefined;

  const safeFileName = options.fileName
    ? sanitizeDownloadFileName(options.fileName)
    : undefined;

  // Force attachment when explicitly downloading or when content type is unknown/non-standard
  const dispositionType =
    options.download || !safeContentType ? "attachment" : "inline";
  const responseContentDisposition = safeFileName
    ? `${dispositionType}; filename="${safeFileName}"`
    : dispositionType;

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
    ResponseContentType: safeContentType ?? "application/octet-stream",
    ResponseContentDisposition: responseContentDisposition,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

export async function getBillObjectBuffer(key: string): Promise<Buffer> {
  const { client, bucketName } = getR2Client();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    })
  );

  if (!response.Body) {
    throw new Error("Bill file body is empty");
  }

  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}
