import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { contentMediaUrl } from "@/lib/media";
import { Course } from "@/models";

/*
 * Course picture uploaded in Admin → Courses: redirects to a short-lived signed storage URL. Open to
 * everyone (course cards, the Shop, enrolment emails) but only for a picture a course really uses —
 * any other media id gets a 404.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ mediaId: string }> }) {
  const { mediaId } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  if (!Types.ObjectId.isValid(mediaId)) return notFound();
  await connectDB();
  if (!(await Course.exists({ imageUrl: `/api/course-image/${mediaId}` }))) return notFound();
  const url = await contentMediaUrl(mediaId);
  if (!url) return notFound();
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "public, max-age=900" } });
}
