import { connectDB } from "@/lib/db";
import { audioSignedUrl } from "@/lib/placement/audio";

/*
 * Placement test audio (public: the test needs no account): `/api/placement/audio/L1` → redirect to a
 * fresh signed URL of the current bank's file. Only the test's known keys are served.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  await connectDB();
  const url = await audioSignedUrl(decodeURIComponent(key));
  if (!url) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=600" } });
}
