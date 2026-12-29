import { revalidatePath } from "next/cache";
import { userRoute } from "@/lib/actions/run";
import { UserFacingError } from "@/lib/cv/extract";
import { env } from "@/lib/env";
import { consumeLimit } from "@/lib/limits";
import { createCvUpload } from "@/lib/services/cv";

export const maxDuration = 60;

/** multipart/form-data: file (PDF or DOCX), optional cvId (adds a new version to an existing CV). */
export async function POST(request: Request) {
  return userRoute("cv.upload", async (user) => {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > (env.maxUploadMb + 1) * 1024 * 1024) throw new UserFacingError(`The file is larger than ${env.maxUploadMb} MB.`);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new UserFacingError("The upload could not be read. Please try again.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserFacingError("Choose a PDF or DOCX file to upload.");
    await consumeLimit(user.id, "cv_upload", 20, undefined, "You have uploaded many files today. Please try again tomorrow.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const cvId = form.get("cvId");
    const result = await createCvUpload(user.id, { fileName: file.name, mime: file.type, bytes, cvId: typeof cvId === "string" && cvId ? cvId : null });
    revalidatePath("/dashboard", "layout");
    return result;
  });
}
