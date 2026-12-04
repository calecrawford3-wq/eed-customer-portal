import React, { useState } from "react";
import { useShopRecordAutosave } from "@/hooks/useShopRecordAutosave";
import { TASK_AUTOSAVE_FIELDS } from "@/lib/shopRecordAutosave";
import ShopAutosaveStatus from "@/components/builds/ShopAutosaveStatus";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ListChecks, CheckCircle2, Circle, Clock, SkipForward, Pencil, Check, ShieldAlert, Camera, Timer, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { compressImage } from "@/lib/compressImage";
import { useDisplayImage } from "@/hooks/useDisplayImage";

// Renders a single task photo from a private file URI, handling signed URL creation and HEIC conversion.
function TaskPhoto({ uri, index }) {
  const { url, loading } = useDisplayImage(uri);
  return (
    <div className="w-16 h-16 rounded border border-slate-200 overflow-hidden flex items-center justify-center bg-slate-50">
      {loading ? (
        <span className="text-[10px] text-slate-400">…</span>
      ) : url ? (
        <img src={url} alt={`Task photo ${index + 1}`} className="w-16 h-16 object-cover" />
      ) : null}
    </div>
  );
}

// Format elapsed time since a timer start timestamp as "Xm" or "Xh Ym"
function formatElapsed(startedAt) {
  const ms = Date.now() - new Date(startedAt).getTime();
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${m}m`;
}
const STATUS_ICON = {
  pending: <Circle className="w-4 h-4 text-slate-300" />,
  in_progress: <Clock className="w-4 h-4 text-blue-500" />,
  complete: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
  skipped: <SkipForward className="w-4 h-4 text-amber-400" />,
};

export default function JobWorkflowTab({ job, build }) {
  const qc = useQueryClient();
  const [editingNote, setEditingNote] = useState(null);
  const [expandedTask, setExpandedTask] = useState(null);
  const [timeLogged, setTimeLogged] = useState("");

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["job-workflow-tasks", job.build_id],
    queryFn: () => base44.entities.BuildTask.filter({ build_id: job.build_id }, "sort_order", 200),
    enabled: !!job.build_id,
  });

  const taskList = tasks;
  const byStage = {};
  for (const t of taskList) {
    const s = t.stage || "Unstaged";
    if (!byStage[s]) byStage[s] = [];
    byStage[s].push(t);
  }
  const completed = taskList.filter(t => t.status === "complete").length;

  if (!build) {
    return <Card className="border-0 shadow-sm"><CardContent><p className="text-sm text-slate-400 py-8 text-center">No build linked — workflow is assigned after activation.</p></CardContent></Card>;
  }

  const setTaskStatus = async (task, status) => {
    const updates = { status };
    if (status === "complete") {
      updates.completed_at = new Date().toISOString();
      try { const me = await base44.auth.me(); updates.completed_by = me?.full_name || "Admin"; } catch {}
    } else if (status !== "complete") {
      updates.completed_at = "";
      updates.completed_by = "";
    }
    try {
      await base44.entities.BuildTask.update(task.id, updates);
      qc.invalidateQueries({ queryKey: ["job-workflow-tasks", job.build_id] });
    } catch (e) {
      toast.error("Failed to update task: " + e.message);
    }
  };

  const saveTimeLogged = async (taskId) => {
    const mins = parseFloat(timeLogged) || 0;
    try {
      await base44.entities.BuildTask.update(taskId, { time_logged_minutes: mins });
      qc.invalidateQueries({ queryKey: ["job-workflow-tasks", job.build_id] });
      toast.success("Time logged");
    } catch (e) {
      toast.error("Failed to save time");
    }
  };

  const toggleTimer = async (task) => {
    try {
      const me = await base44.auth.me();
      const userName = me?.full_name || "Admin";
      if (task.timer_started_at) {
        // Stop timer: commit elapsed minutes to time_logged_minutes
        const elapsedMs = Date.now() - new Date(task.timer_started_at).getTime();
        const elapsedMin = Math.max(0, Math.round(elapsedMs / 60000));
        const newTotal = (Number(task.time_logged_minutes) || 0) + elapsedMin;
        await base44.entities.BuildTask.update(task.id, {
          time_logged_minutes: newTotal,
          timer_started_at: "",
          timer_user: "",
        });
        toast.success(`Timer stopped — ${elapsedMin}m added (${newTotal}m total)`);
      } else {
        // Start timer
        await base44.entities.BuildTask.update(task.id, {
          timer_started_at: new Date().toISOString(),
          timer_user: userName,
          status: task.status === "pending" ? "in_progress" : task.status,
        });
        toast.success("Timer started");
      }
      qc.invalidateQueries({ queryKey: ["job-workflow-tasks", job.build_id] });
    } catch (e) {
      toast.error("Failed to toggle timer: " + e.message);
    }
  };

  const uploadPhoto = async (taskId, file) => {
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: compressed });
      const task = taskList.find(t => t.id === taskId);
      const photos = [...(task.photos || []), file_uri];
      await base44.entities.BuildTask.update(taskId, { photos });
      qc.invalidateQueries({ queryKey: ["job-workflow-tasks", job.build_id] });
      toast.success("Photo uploaded");
    } catch (e) {
      toast.error("Failed to upload photo");
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardContent className="py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-[#e20404]" />
              <span className="text-sm font-medium">{completed} of {taskList.length} tasks complete</span>
            </div>
            <Link to={`/BuildWorkflow?build=${build.id}`}><Button variant="outline" size="sm">Open Workflow</Button></Link>
          </div>
          {taskList.length > 0 && (
            <div className="w-full bg-slate-100 rounded-full h-2 mt-2">
              <div className="bg-[#e20404] h-2 rounded-full transition-all" style={{ width: `${(completed / taskList.length) * 100}%` }} />
            </div>
          )}
        </CardContent>
      </Card>

      {isLoading ? <p className="text-sm text-slate-400">Loading tasks...</p> : taskList.length === 0 ? (
        <Card className="border-0 shadow-sm"><CardContent><p className="text-sm text-slate-400 py-8 text-center">No workflow tasks assigned. Open the workflow page to assign a template.</p></CardContent></Card>
      ) : (
        Object.entries(byStage).map(([stage, stageTasks]) => (
          <Card key={stage} className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">{stage}</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              {stageTasks.map(t => (
                <div key={t.id} className="py-1">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="flex-shrink-0">{STATUS_ICON[t.status]}</span>
                    <span className={t.status === "complete" || t.status === "skipped" ? "text-slate-400 line-through" : "text-slate-700"}>{t.name}</span>
                    {t.is_required && <ShieldAlert className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />}
                    {t.status === "skipped" && <Badge variant="outline" className="text-xs">Skipped</Badge>}
                    {t.override_authorized_by && <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">Override: {t.override_authorized_by}</Badge>}
                    {t.time_logged_minutes > 0 && <span className="text-xs text-slate-400 flex items-center gap-0.5"><Timer className="w-3 h-3" />{t.time_logged_minutes}m</span>}
                    {t.timer_started_at && <span className="text-xs text-blue-600 flex items-center gap-0.5 animate-pulse"><Timer className="w-3 h-3" />{formatElapsed(t.timer_started_at)}</span>}
                    <div className="flex items-center gap-1 ml-auto">
                      {t.status === "pending" && (
                        <>
                          <button onClick={() => setTaskStatus(t, "in_progress")} className="text-xs px-1.5 py-0.5 rounded text-blue-600 hover:bg-blue-50 font-medium" title="Start task"><Play className="w-3 h-3 inline" /> Start</button>
                          <button onClick={() => setTaskStatus(t, "skipped")} className="text-xs px-1.5 py-0.5 rounded text-slate-400 hover:bg-slate-100 font-medium" title="Skip task">Skip</button>
                        </>
                      )}
                      {t.status === "in_progress" && (
                        <>
                          <button onClick={() => setTaskStatus(t, "complete")} className="text-xs px-1.5 py-0.5 rounded text-emerald-600 hover:bg-emerald-50 font-medium" title="Mark complete"><Check className="w-3 h-3 inline" /> Done</button>
                          <button onClick={() => setTaskStatus(t, "pending")} className="text-xs px-1.5 py-0.5 rounded text-slate-400 hover:bg-slate-100 font-medium" title="Reset to pending"><RotateCcw className="w-3 h-3 inline" /> Reset</button>
                        </>
                      )}
                      {t.status === "complete" && (
                        <button onClick={() => setTaskStatus(t, "in_progress")} className="text-xs px-1.5 py-0.5 rounded text-amber-600 hover:bg-amber-50 font-medium" title="Reopen task"><RotateCcw className="w-3 h-3 inline" /> Reopen</button>
                      )}
                      {t.status === "skipped" && (
                        <button onClick={() => setTaskStatus(t, "pending")} className="text-xs px-1.5 py-0.5 rounded text-amber-600 hover:bg-amber-50 font-medium" title="Reopen task"><RotateCcw className="w-3 h-3 inline" /> Reopen</button>
                      )}
                      <button onClick={() => toggleTimer(t)} className={`flex-shrink-0 p-0.5 rounded ${t.timer_started_at ? "text-blue-600 hover:bg-blue-50" : "text-slate-300 hover:text-slate-500"}`} title={t.timer_started_at ? "Stop timer" : "Start timer"}>
                        {t.timer_started_at ? <span className="text-xs font-bold">■</span> : <Timer className="w-3.5 h-3.5" />}
                      </button>
                      {t.completed_by && <span className="text-xs text-slate-400">by {t.completed_by}</span>}
                      <button onClick={() => { setEditingNote(editingNote === t.id ? null : t.id); }} className="flex-shrink-0">
                        <Pencil className={`w-3.5 h-3.5 ${t.notes ? "text-[#e20404]" : "text-slate-300 hover:text-slate-500"}`} />
                      </button>
                      <button onClick={() => { const exp = expandedTask === t.id ? null : t.id; setExpandedTask(exp); if (exp) { setTimeLogged(t.time_logged_minutes ? String(t.time_logged_minutes) : ""); } }} className="flex-shrink-0">
                        <Camera className={`w-3.5 h-3.5 ${expandedTask === t.id || (t.photos && t.photos.length) || t.measurements ? "text-[#e20404]" : "text-slate-300 hover:text-slate-500"}`} />
                      </button>
                    </div>
                  </div>
                  {editingNote === t.id && (
                    <div className="mt-1 ml-6">
                      <JobTaskTextEditor key={t.id + ":notes"} field="notes" task={t} job={job} onClose={() => setEditingNote(null)} />
                    </div>
                  )}
                  {t.notes && editingNote !== t.id && (
                    <p className="text-xs text-slate-400 ml-6 mt-0.5 italic">"{t.notes}"</p>
                  )}
                  {expandedTask === t.id && (
                    <div className="ml-6 mt-2 space-y-2 p-2 bg-slate-50 rounded-lg">
                      <div>
                        <p className="text-xs font-medium text-slate-600 mb-1">Measurements</p>
                        <JobTaskTextEditor key={t.id + ":measurements"} field="measurements" task={t} job={job} />
                      </div>
                      <div className="flex items-center gap-2">
                        <Timer className="w-3.5 h-3.5 text-slate-400" />
                        <Input type="number" value={timeLogged} onChange={e => setTimeLogged(e.target.value)} placeholder="Minutes" className="h-7 text-xs w-24" />
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => saveTimeLogged(t.id)}>Log time</Button>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-600 mb-1">Photos</p>
                        <div className="flex flex-wrap gap-2">
                          {(t.photos || []).map((uri, i) => (
                            <TaskPhoto key={i} uri={uri} index={i} />
                          ))}
                          <label className="w-16 h-16 flex items-center justify-center rounded border border-dashed border-slate-300 cursor-pointer hover:bg-slate-100">
                            <Camera className="w-4 h-4 text-slate-400" />
                            <input type="file" accept="image/*" className="hidden" onChange={e => uploadPhoto(t.id, e.target.files[0])} />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function JobTaskTextEditor({ field, task, job, onClose = undefined }) {
  const qc = useQueryClient();
  const editor = useShopRecordAutosave({
    entity: base44.entities.BuildTask,
    record: task.build_id === job.build_id ? task : null,
    kind: `job-task-${field}`, relation: { build_id: job.build_id },
    autoFields: TASK_AUTOSAVE_FIELDS,
    authorize: async () => {
      const current = await base44.entities.Job.get(job.id);
      if (current?.id !== job.id || current.build_id !== task.build_id) {
        throw new Error("This job's linked build changed. Reopen the workflow before saving.");
      }
    },
    onCommitted: () => {
      qc.invalidateQueries({ queryKey: ["job-workflow-tasks", task.build_id] });
      qc.invalidateQueries({ queryKey: ["build-tasks", task.build_id] });
      qc.invalidateQueries({ queryKey: ["book-tasks", task.build_id] });
    },
  });
  const fieldProps = {
    value: editor.value(field),
    onChange: event => editor.setField(field, event.target.value),
    "aria-label": field === "notes" ? "Task note" : "Task measurements",
  };
  return (
    <div className="space-y-1">
      {field === "notes" ? (
        <div className="flex items-center gap-2">
          <Input {...fieldProps} placeholder="Add a note…" className="h-7 text-xs"
            onKeyDown={event => {
              if (event.key === "Escape") onClose?.();
              if (event.key === "Enter") void editor.save();
            }} />
          <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
        </div>
      ) : <Textarea {...fieldProps} rows={2} placeholder="Clearance, torque, runout…" className="text-xs" />}
      <ShopAutosaveStatus editor={editor} />
    </div>
  );
}
