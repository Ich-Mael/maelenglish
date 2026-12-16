import { AlertTriangle, AudioLines, CheckCircle2, Copy, History, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import type { ActivityDoc } from "@/models";
import { conversationEngine } from "@/lib/ai";
import { audioOutdated, contentHash, editTargets, listSnapshots, suggestVoices } from "@/lib/studio/service";
import { CEFR_LEVELS } from "@/lib/lab/meta";
import { COUNTRY_NAME, SETTINGS, SETTING_LABEL, VARIETIES, VARIETY_LABEL } from "@/lib/studio/charter";
import { ACCENTS, ACCENT_LABEL, REVISE_ACTIONS, REVISE_LABEL, STEP_LABEL, isStudioType, type CheckIssue, type StudioInfo } from "@/lib/studio/types";
import { Card, Input, Select, TextArea } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { applyFixAction, generateAudioAction, ignoreAction, recheckAction, restoreAction, reviseAction, saveContextAction, saveScriptAction, saveSpeakersAction, variantAction } from "@/app/admin/studio/actions";
import { cn } from "cn";

/**
 * Content Studio panel on a Lab activity page (types the Studio writes): context tags, the automatic
 * checks (fix in one click or ignore — ignoring is recorded), and for listening / dictation the
 * script, a voice per speaker and « Generate the audio ».
 */
export async function StudioPanel({ activity }: { activity: ActivityDoc }) {
  if (!isStudioType(activity.type)) return null;
  const id = String(activity._id);
  const st = (activity.studio ?? null) as StudioInfo | null;
  const ctx = (activity.context ?? {}) as { setting?: string; country?: string; city?: string; variety?: string; topic?: string };
  const checks = st?.checks ?? null;
  const ignored = new Set((st?.ignored ?? []).map((i) => i.id));
  const open = (checks?.issues ?? []).filter((i) => !ignored.has(i.id));
  const stale = !!checks && checks.hash !== contentHash(activity);
  const hasAudio = (activity.type === "listen_choose" || activity.type === "dictation") && !!st?.speakers.length;
  const voices = hasAudio ? await (conversationEngine()?.listVoices() ?? Promise.resolve([])).catch(() => []) : [];
  const speakers = hasAudio ? suggestVoices(st!.speakers, voices) : [];
  const outdated = audioOutdated(activity);
  const hidden = <input type="hidden" name="activityId" value={id} />;
  const targets = editTargets(activity);
  const history = await listSnapshots(id);
  const live = activity.status === "ready";
  const when = (d: Date | string) => new Date(d).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });

  return (
    <Card title="Content Studio" description={st?.generatedAt ? `Written by the AI on ${new Date(st.generatedAt).toLocaleDateString("en-GB")} with charter v${st.charterVersion}. Read it, fix it, then set it « Ready » above.` : "Context tags and automatic checks for this activity."}>
      <div id="studio" className="grid scroll-mt-6 gap-6">
        {/* Checks */}
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-heading font-extrabold text-brand-deep">Checks</h3>
            {checks ? <span className="text-sm text-muted-foreground">{new Date(checks.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</span> : <span className="text-sm text-muted-foreground">Not run yet.</span>}
            <AdminForm action={recheckAction} className="ml-auto">
              {hidden}
              <Submit variant="secondary">
                <RefreshCw className="size-4" aria-hidden /> {checks ? "Run the checks again" : "Run the checks"}
              </Submit>
            </AdminForm>
          </div>
          {stale && <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-deep">The activity changed since these checks: run them again before setting it ready.</p>}
          {checks && (
            <ul className="grid gap-1.5 text-sm">
              <Line ok={!checks.schema} label={STEP_LABEL.schema} text={checks.schema ?? "Complete."} />
              {checks.audio && <Line ok={false} label={STEP_LABEL.audio} text={`${checks.audio} Use « Generate the audio » below.`} />}
              {checks.level && <Line ok={!checks.level.warn} label={STEP_LABEL.level} text={`Target ${checks.level.target || "—"}, estimated ${checks.level.estimated}. ${checks.level.note}`} />}
              {(["forbidden", "context", "answers"] as const).map((step) =>
                checks.skipped.includes(step) ? (
                  <Line key={step} ok label={STEP_LABEL[step]} text="Not applicable to this type." />
                ) : checks.failed.some((f) => f.step === step) ? (
                  <Line key={step} ok={false} label={STEP_LABEL[step]} text={`Couldn't run: ${checks.failed.find((f) => f.step === step)!.error}`} />
                ) : (
                  <Line key={step} ok={!open.some((i) => i.step === step)} label={STEP_LABEL[step]} text={open.filter((i) => i.step === step).length ? `${open.filter((i) => i.step === step).length} warning(s) below.` : "Nothing to report."} />
                ),
              )}
            </ul>
          )}
          {open.length > 0 && (
            <ul className="grid gap-2">
              {open.map((i) => (
                <IssueRow key={i.id} issue={i} activityId={id} />
              ))}
            </ul>
          )}
          {(st?.ignored ?? []).length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-primary">{st!.ignored.length} ignored warning(s)</summary>
              <ul className="mt-2 grid gap-2">
                {st!.ignored.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2">
                    <span className="flex-1">
                      <strong>{g.issue.item}:</strong> {g.issue.problem} <span className="text-muted-foreground">· ignored {new Date(g.at).toLocaleDateString("en-GB")}</span>
                    </span>
                    <AdminForm action={ignoreAction}>
                      {hidden}
                      <input type="hidden" name="issueId" value={g.id} />
                      <input type="hidden" name="undo" value="1" />
                      <Submit variant="secondary">Restore</Submit>
                    </AdminForm>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {/* AI edits (spec §4.2) */}
        <section className="grid gap-3 border-t border-border pt-5">
          <h3 className="font-heading font-extrabold text-brand-deep">Edit with the AI</h3>
          {live ? (
            <p className="text-sm text-muted-foreground">This activity is live: untick « Ready » and save to edit it with the AI, or create a variant below.</p>
          ) : (
            <AdminForm action={reviseAction}>
              {hidden}
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="On" name="target" defaultValue="" options={targets} />
                <Select label="What" name="action" defaultValue="regenerate" options={REVISE_ACTIONS.map((a) => ({ value: a, label: REVISE_LABEL[a] }))} />
              </div>
              <TextArea
                label="Instruction (optional, required for « Follow my instruction »)"
                name="text"
                rows={2}
                placeholder="E.g. replace London by Accra · add a distractor on since / for · the partner is Nigerian"
                hint="The AI changes only what you ask, keeps the rest, and the checks run again. The version before goes into the history below."
              />
              <div className="flex flex-wrap items-center gap-3">
                <Submit>
                  <Sparkles className="size-4" aria-hidden /> Ask the AI
                </Submit>
                <span className="text-sm text-muted-foreground">About 30 seconds · one AI run.</span>
              </div>
            </AdminForm>
          )}
        </section>

        {/* Script and voices */}
        {hasAudio && (
          <section className="grid gap-3 border-t border-border pt-5">
            <h3 className="font-heading font-extrabold text-brand-deep">Audio</h3>
            {outdated && <p className="rounded-xl border-2 border-coral bg-white p-3 text-sm font-semibold text-coral-dark">The script changed since the audio was made: generate it again (the activity can&apos;t be set ready until then).</p>}
            {activity.type === "listen_choose" && (
              <AdminForm action={saveScriptAction}>
                {hidden}
                <TextArea label="Script" name="script" rows={Math.min(16, st!.script.length + 2)} defaultValue={st!.script.map((l) => `${l.speaker}: ${l.text}`).join("\n")} hint="One line per turn: « Name: what they say ». Edit it here, not in the transcript above." />
                <Submit variant="secondary">Save the script</Submit>
              </AdminForm>
            )}
            <AdminForm action={saveSpeakersAction}>
              {hidden}
              {voices.length === 0 && <p className="text-sm text-muted-foreground">No ElevenLabs voices available (ELEVENLABS_API_KEY).</p>}
              <div className="grid gap-3">
                {speakers.map((s) => (
                  <div key={s.name} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_1fr_2fr] sm:items-end">
                    <input type="hidden" name="speaker" value={s.name} />
                    <p className="font-semibold">
                      {s.name}
                      {s.role && <span className="block text-xs font-normal text-muted-foreground">{s.role}</span>}
                    </p>
                    <Select label="Accent" name={`accent_${s.name}`} defaultValue={s.accent} options={ACCENTS.map((a) => ({ value: a, label: ACCENT_LABEL[a] }))} />
                    <div className="grid gap-1">
                      <Select
                        label="Voice"
                        name={`voice_${s.name}`}
                        defaultValue={s.voiceId ? `${s.voiceId}|${s.voiceName}` : ""}
                        options={[{ value: "", label: "— choose —" }, ...voices.map((v) => ({ value: `${v.id}|${v.name}`, label: `${v.name}${v.accent ? ` · ${v.accent}` : ""}${v.gender ? ` · ${v.gender}` : ""}` }))]}
                      />
                      {s.match === "none" && <span className="text-xs font-semibold text-coral-dark">No {ACCENT_LABEL[s.accent]} voice in your ElevenLabs account: pick the closest one yourself (or add one in ElevenLabs).</span>}
                      {s.match === "accent" && <span className="text-xs text-muted-foreground">Suggested from the accent: save to keep it.</span>}
                    </div>
                  </div>
                ))}
              </div>
              <Submit variant="secondary">Save the voices</Submit>
            </AdminForm>
            <AdminForm action={generateAudioAction}>
              {hidden}
              <Submit>
                <AudioLines className="size-4" aria-hidden /> {activity.type === "dictation" ? "Generate the sentences' audio" : st!.audioHash ? "Generate the audio again" : "Generate the audio"}
              </Submit>
            </AdminForm>
          </section>
        )}

        {/* Context tags */}
        <section className="grid gap-3 border-t border-border pt-5">
          <h3 className="font-heading font-extrabold text-brand-deep">Context</h3>
          <AdminForm action={saveContextAction}>
            {hidden}
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Setting" name="setting" defaultValue={ctx.setting ?? ""} options={[{ value: "", label: "—" }, ...SETTINGS.map((s) => ({ value: s, label: SETTING_LABEL[s] }))]} />
              <Select label="English variety" name="variety" defaultValue={ctx.variety ?? ""} options={[{ value: "", label: "—" }, ...VARIETIES.map((v) => ({ value: v, label: VARIETY_LABEL[v] }))]} />
              <Select label="Country" name="country" defaultValue={ctx.country ?? ""} options={[{ value: "", label: "—" }, ...Object.entries(COUNTRY_NAME).map(([k, n]) => ({ value: k, label: n }))]} />
              <Input label="City" name="city" defaultValue={ctx.city ?? ""} />
            </div>
            <Input label="Topic" name="topic" defaultValue={ctx.topic ?? ""} />
            <Submit variant="secondary">Save the context</Submit>
          </AdminForm>
        </section>

        {/* Variant (spec §4.1) */}
        <section className="grid gap-3 border-t border-border pt-5">
          <details>
            <summary className="cursor-pointer font-heading font-extrabold text-brand-deep">Create a variant</summary>
            <p className="mt-2 text-sm text-muted-foreground">The same activity (same type, language point and number of items) in another context or at another level, as a new draft. This one doesn&apos;t change.</p>
            <AdminForm action={variantAction} className="mt-3">
              {hidden}
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Setting" name="setting" defaultValue="" options={[{ value: "", label: "Let the Studio choose (least used at this level)" }, ...SETTINGS.map((s) => ({ value: s, label: SETTING_LABEL[s] }))]} />
                <Select label="English variety" name="variety" defaultValue="" options={[{ value: "", label: "Let the AI choose" }, ...VARIETIES.map((v) => ({ value: v, label: VARIETY_LABEL[v] }))]} />
                <Select label="Country" name="country" defaultValue="" options={[{ value: "", label: "Let the AI choose" }, ...Object.entries(COUNTRY_NAME).map(([k, n]) => ({ value: k, label: n }))]} />
                <Input label="City (optional)" name="city" />
                <Select label="CEFR level" name="level" defaultValue={activity.level || "B1"} options={CEFR_LEVELS.map((l) => ({ value: l, label: l }))} />
                <Select
                  label="Difficulty"
                  name="difficulty"
                  defaultValue="standard"
                  options={[
                    { value: "easier", label: "Easier" },
                    { value: "standard", label: "Standard" },
                    { value: "harder", label: "Harder" },
                  ]}
                />
              </div>
              <TextArea label="Anything else (optional)" name="text" rows={2} placeholder="E.g. the client is a Ghanaian hotel manager" />
              <div className="flex flex-wrap items-center gap-3">
                <Submit variant="secondary">
                  <Copy className="size-4" aria-hidden /> Create the variant
                </Submit>
                <span className="text-sm text-muted-foreground">About a minute · opens the new draft.</span>
              </div>
            </AdminForm>
          </details>
        </section>

        {/* Draft history (spec §4.2) */}
        <section className="grid gap-3 border-t border-border pt-5">
          <details>
            <summary className="cursor-pointer font-heading font-extrabold text-brand-deep">
              <History className="mr-1 inline size-4 align-[-2px]" aria-hidden />
              History ({history.length})
            </summary>
            {history.length ? (
              <ul className="mt-3 grid gap-2 text-sm">
                {history.map((h) => (
                  <li key={String(h._id)} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border p-2">
                    <span className="flex-1">
                      <strong>{h.label}</strong>
                      <span className="block text-xs text-muted-foreground">
                        {when(h.createdAt)}
                        {h.by ? ` · ${`${h.by.firstName ?? ""} ${h.by.lastName ?? ""}`.trim()}` : ""} · « {(h.data as { title?: string })?.title ?? ""} »
                      </span>
                    </span>
                    {!live && (
                      <AdminForm action={restoreAction}>
                        {hidden}
                        <input type="hidden" name="snapshotId" value={String(h._id)} />
                        <Submit variant="secondary" confirm="Put the activity back as it was then? The current version stays in the history.">
                          Restore
                        </Submit>
                      </AdminForm>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Each change (AI edit, suggestion, script, audio, save in the Lab) keeps the version before it here.</p>
            )}
          </details>
        </section>
      </div>
    </Card>
  );
}

function Line({ ok, label, text }: { ok: boolean; label: string; text: string }) {
  return (
    <li className="flex gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-coral-dark" aria-hidden />}
      <span>
        <strong>{label}:</strong> {text}
      </span>
    </li>
  );
}

function IssueRow({ issue, activityId }: { issue: CheckIssue; activityId: string }) {
  return (
    <li className={cn("grid gap-2 rounded-xl border-2 p-3 text-sm", issue.step === "answers" ? "border-coral/60" : "border-border")}>
      <p>
        <span className="mr-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-primary">{STEP_LABEL[issue.step]}</span>
        <strong>{issue.item}:</strong> {issue.problem}
      </p>
      {issue.quote && (
        <p className="text-muted-foreground" lang="en">
          « {issue.quote} »{issue.suggestion && <> → « <span className="text-ink">{issue.suggestion}</span> »</>}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {issue.quote && issue.suggestion && (
          <AdminForm action={applyFixAction}>
            <input type="hidden" name="activityId" value={activityId} />
            <input type="hidden" name="issueId" value={issue.id} />
            <Submit variant="secondary">
              <Wand2 className="size-4" aria-hidden /> Apply the suggestion
            </Submit>
          </AdminForm>
        )}
        <AdminForm action={ignoreAction}>
          <input type="hidden" name="activityId" value={activityId} />
          <input type="hidden" name="issueId" value={issue.id} />
          <Submit variant="secondary">Ignore</Submit>
        </AdminForm>
      </div>
    </li>
  );
}

