import { Types } from "mongoose";
import { readCurrentUser } from "@/lib/auth/dal";
import { can } from "@/lib/admin/permissions";
import { connectDB } from "@/lib/db";
import { conversationEngine } from "@/lib/ai";
import { PlacementAttempt } from "@/models";

/*
 * The recording of a placement test's Team Ish call, for staff: streamed from ElevenLabs (the call
 * is kept there; visitors have no account to own a stored copy).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await readCurrentUser();
  if (!me || !can.viewPlacement({ id: me.id, role: me.role })) return new Response("Forbidden", { status: 403 });
  const { id } = await ctx.params;
  if (!Types.ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  await connectDB();
  const d = await PlacementAttempt.findById(id).select("call.providerConversationId").lean();
  const engine = conversationEngine();
  const convId = d?.call?.providerConversationId;
  if (!convId || !engine) return new Response("Not found", { status: 404 });
  const audio = await engine.fetchAudio(convId).catch(() => null);
  if (!audio) return new Response("Not ready", { status: 404 });
  return new Response(audio.data as BodyInit, { headers: { "Content-Type": audio.mime, "Cache-Control": "private, no-store" } });
}
