import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { password, filename, contentType, category } = body;

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return NextResponse.json(
        { error: "ADMIN_PASSWORD is not set on the server." },
        { status: 500 }
      );
    }
    if (!password || password !== adminPassword) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
    }

    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucketName = process.env.R2_BUCKET_NAME || "portfolio-videos";
    const publicUrlBase = (
      process.env.R2_PUBLIC_URL ||
      "https://pub-bb26d1a5a1e14861a106640cff2b318b.r2.dev"
    ).replace(/\/+$/, "");

    if (!accountId || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        {
          error:
            "R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) are not configured on the server.",
        },
        { status: 500 }
      );
    }

    if (!filename || !contentType) {
      return NextResponse.json(
        { error: "filename and contentType are required." },
        { status: 400 }
      );
    }

    const isVideo = ALLOWED_VIDEO_TYPES.has(contentType);
    const isImage = ALLOWED_IMAGE_TYPES.has(contentType);
    if (!isVideo && !isImage) {
      return NextResponse.json(
        { error: `Unsupported file type: ${contentType}` },
        { status: 400 }
      );
    }

    const categorySlug = slugify(category || "uploads") || "uploads";
    const rawExt = filename.split(".").pop()?.toLowerCase() || (isImage ? "jpg" : "mp4");
    const ext = rawExt.replace(/[^a-z0-9]/g, "") || (isImage ? "jpg" : "mp4");
    const baseName = slugify(filename.replace(/\.[^.]+$/, "")) || "video";
    const stamp = Date.now();
    const key = isImage
      ? `${categorySlug}/posters/${stamp}-${baseName}.${ext}`
      : `${categorySlug}/${stamp}-${baseName}.${ext}`;

    const s3 = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
    const publicUrl = `${publicUrlBase}/${key}`;

    return NextResponse.json({ uploadUrl, publicUrl, key });
  } catch (error) {
    console.error("Failed to create R2 presigned URL:", error);
    return NextResponse.json(
      { error: "Failed to prepare upload URL." },
      { status: 500 }
    );
  }
}
