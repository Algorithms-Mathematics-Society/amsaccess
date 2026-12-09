/** Upload a Polygon package straight to storage, then make it a version.
 *
 * A package with real tests is routinely tens of megabytes, far past what
 * this site's API routes accept in one request. So the browser asks for a
 * presigned POST, sends the zip to the bucket itself (with progress, since
 * that can take a while), and then asks the API to adopt the object.
 */
import type { ProblemVersion } from "@/lib/orgTypes";

type UploadTicket = { url: string; fields: Record<string, string>; key: string; max_bytes: number };

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

function post(url: string, form: FormData, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Storage refused the upload (${xhr.status}).`));
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and retry."));
    xhr.send(form);
  });
}

export async function uploadPolygonPackage(
  problemUid: string,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<ProblemVersion> {
  const ticket = await json<UploadTicket>(
    await fetch(`/api/org/problems/${problemUid}/versions/upload-url`, { method: "POST" }),
  );
  if (file.size > ticket.max_bytes) {
    throw new Error(`Package is larger than ${Math.round(ticket.max_bytes / 1048576)} MB.`);
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
  // S3 requires the file to be the last field.
  form.append("file", new Blob([file], { type: "application/zip" }), file.name);
  await post(ticket.url, form, onProgress);
  onProgress(1);
  return json<ProblemVersion>(
    await fetch(`/api/org/problems/${problemUid}/versions/from-upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: ticket.key }),
    }),
  );
}

/** Small enough to send through the site's own API route for a dry run. */
export const INSPECTABLE_BYTES = 4 * 1024 * 1024;
