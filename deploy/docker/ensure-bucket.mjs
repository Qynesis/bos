// Creates the S3 bucket named by S3_BUCKET when it does not exist yet (fresh RustFS volume).
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

const bucket = process.env.S3_BUCKET;
if (!bucket) throw new Error("S3_BUCKET is not set.");
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || undefined,
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
});

for (let attempt = 1; ; attempt++) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`Storage bucket ${bucket} is ready.`);
    break;
  } catch (e) {
    const status = e?.$metadata?.httpStatusCode;
    if (status === 404) {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
      console.log(`Created storage bucket ${bucket}.`);
      break;
    }
    if (attempt >= 20) throw e;
    // Storage may still be starting.
    await new Promise((r) => setTimeout(r, 1500));
  }
}
