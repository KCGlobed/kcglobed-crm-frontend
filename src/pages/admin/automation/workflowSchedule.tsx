/**
 * Automation → Workflows: the scheduler parts of the editor. The Start's schedule (one time / recurring, its end,
 * the next runs), the live count of who its conditions let in, a Wait's "then at a time of day", and the
 * workflow's Rules (sending window, active dates, repeat, daily limit, gap, stop if).
 */
import { useEffect, useState } from "react";
import { CalendarClock, Users, X } from "lucide-react";
import { FormField, Input, Switch } from "../../../components/ui/fields";
import { SearchSelect } from "../../../components/ui/SearchSelect";
import { cn, formatDateTime } from "../../../lib/utils";
import { useFlowPreviewQuery } from "../../../services/messagingApi";
import type {
  FilterCondition,
  FlowAudience,
  FlowRecurrence,
  FlowRules,
  FlowSchedule,
  FlowScheduleEnd,
} from "../../../types/models";
import { DELAY_UNITS } from "../messaging/automationTime";
import {
  AUDIENCE_LOOK,
  STOP_RULE_LABELS,
  STOP_RULES,
  WEEKDAYS,
  type StepData,
} from "./workflowShared";

function useDebounced<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return shown;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An ISO time split into the local date (YYYY-MM-DD) and time (HH:MM) inputs */
function splitAt(iso: string | null): { date: string; time: string } {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { date: "", time: "" };
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

const todayInput = () => splitAt(new Date().toISOString()).date;

/** A row of day toggles (0 = Monday … 6 = Sunday) */
function DayPicker({
  days,
  onChange,
  label,
}: {
  days: number[];
  onChange: (next: number[]) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {WEEKDAYS.map((day, i) => {
        const on = days.includes(i);
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(
                on
                  ? days.filter((d) => d !== i)
                  : [...days, i].sort((a, b) => a - b),
              )
            }
            className={cn(
              "rounded-md border px-2 py-1 text-xs font-medium",
              on
                ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                : "border-slate-200 text-slate-600 hover:border-slate-300",
            )}
          >
            {day}
          </button>
        );
      })}
    </div>
  );
}

/** Two or three choices side by side */
function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            value === o.value
              ? "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200"
              : "text-slate-500 hover:text-slate-700",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const REPEATS: { value: Exclude<FlowRecurrence, "once">; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];
const ENDS: { value: FlowScheduleEnd; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "on", label: "On a date" },
  { value: "after", label: "After N runs" },
];

/** Start → On a schedule: one time or recurring, the days, the time, when it starts and ends, the next runs */
export function ScheduleFields({
  schedule,
  onChange,
  error,
  audience,
  conditions,
}: {
  schedule: FlowSchedule;
  onChange: (next: FlowSchedule) => void;
  error?: string;
  audience: FlowAudience;
  conditions: FilterCondition[];
}) {
  const recurring = schedule.recurrence !== "once";
  const { date, time } = splitAt(schedule.at);
  const ends = schedule.ends ?? "never";
  const setAt = (nextDate: string, nextTime: string) => {
    const d = nextDate || todayInput();
    const t = nextTime || "10:00";
    const at = new Date(`${d}T${t}`);
    onChange({
      ...schedule,
      at: Number.isNaN(at.getTime()) ? null : at.toISOString(),
    });
  };
  const args = useDebounced(
    { audience, conditions, schedule: schedule.at ? schedule : null },
    450,
  );
  const { data, isFetching } = useFlowPreviewQuery(args, {
    skip: !args.schedule,
  });
  const preview = data?.data;
  return (
    <div className="space-y-3">
      <Segmented
        label="One time or recurring"
        value={recurring ? "recurring" : "once"}
        options={[
          { value: "once", label: "One time" },
          { value: "recurring", label: "Recurring" },
        ]}
        onChange={(v) =>
          onChange({
            ...schedule,
            recurrence:
              v === "once" ? "once" : recurring ? schedule.recurrence : "daily",
          })
        }
      />
      <div className="grid grid-cols-2 gap-3">
        {recurring && (
          <FormField label="Repeat">
            <SearchSelect
              ariaLabel="Repeat"
              options={REPEATS}
              value={schedule.recurrence}
              onChange={(v) =>
                onChange({ ...schedule, recurrence: v as FlowRecurrence })
              }
            />
          </FormField>
        )}
        <FormField label="Time">
          <Input
            type="time"
            aria-label="Time"
            value={time}
            onChange={(e) => setAt(date, e.target.value)}
          />
        </FormField>
        <FormField label={recurring ? "Starts" : "On"}>
          <Input
            type="date"
            aria-label={recurring ? "Starts" : "On"}
            value={date}
            min={todayInput()}
            onChange={(e) => setAt(e.target.value, time)}
          />
        </FormField>
      </div>
      {schedule.recurrence === "weekly" && (
        <FormField label="On days">
          <DayPicker
            label="Days of the week"
            days={schedule.weekdays}
            onChange={(weekdays) => onChange({ ...schedule, weekdays })}
          />
        </FormField>
      )}
      {schedule.recurrence === "monthly" && date && (
        <p className="text-[11px] text-slate-500">
          On day {Number(date.slice(8, 10))} of every month (the last day in a
          shorter month).
        </p>
      )}
      {recurring && (
        <FormField label="Ends">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="When the schedule ends"
              value={ends}
              options={ENDS}
              onChange={(v) =>
                onChange({
                  ...schedule,
                  ends: v,
                  endOn: v === "on" ? (schedule.endOn ?? null) : null,
                  endAfter: v === "after" ? (schedule.endAfter ?? 10) : null,
                })
              }
            />
            {ends === "on" && (
              <Input
                type="date"
                aria-label="Ends on"
                className="w-40"
                value={schedule.endOn ?? ""}
                min={date || todayInput()}
                onChange={(e) =>
                  onChange({ ...schedule, endOn: e.target.value || null })
                }
              />
            )}
            {ends === "after" && (
              <span className="flex items-center gap-1.5 text-xs text-slate-600">
                <Input
                  type="number"
                  min={1}
                  max={365}
                  aria-label="Number of runs"
                  className="w-20"
                  value={schedule.endAfter ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...schedule,
                      endAfter: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
                runs
              </span>
            )}
          </div>
        </FormField>
      )}
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
      {schedule.at && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <CalendarClock className="h-3.5 w-3.5" />
            {recurring ? "Next 3 runs" : "Runs"}
            {isFetching && <span className="text-slate-400">…</span>}
          </p>
          {preview?.scheduleError ? (
            <p className="text-[11px] text-amber-700">
              {preview.scheduleError}
            </p>
          ) : preview?.nextRuns.length ? (
            <div className="flex flex-wrap gap-1.5">
              {preview.nextRuns.map((r) => (
                <span
                  key={r}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                >
                  {formatDateTime(r)}
                </span>
              ))}
            </div>
          ) : null}
          <p className="text-[11px] text-slate-400">
            Who comes in is worked out again at every run.
          </p>
        </div>
      )}
    </div>
  );
}

/** Under the Start's conditions: how many of the audience they let in right now */
export function MatchCount({
  audience,
  conditions,
}: {
  audience: FlowAudience;
  conditions: FilterCondition[];
}) {
  const args = useDebounced({ audience, conditions }, 450);
  const { data, isFetching, isError } = useFlowPreviewQuery(args);
  const preview = data?.data;
  if (isError) return null;
  const noun = AUDIENCE_LOOK[audience].noun;
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
      <Users className="h-3.5 w-3.5 text-slate-400" />
      {preview?.conditionsError ? (
        <span className="text-amber-700">{preview.conditionsError}</span>
      ) : preview?.count == null ? (
        <span className="text-slate-400">Counting…</span>
      ) : (
        <span className={cn(isFetching && "opacity-60")}>
          <b>{preview.count.toLocaleString("en-IN")}</b> {noun}
          {preview.count === 1 ? "" : "s"}{" "}
          {conditions.length ? "match right now" : "in all right now"}
        </span>
      )}
    </p>
  );
}

/** Wait: for a while, or some days and then until a time of day */
export function WaitFields({
  data,
  errors,
  onChange,
}: {
  data: StepData;
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
}) {
  const atTime = !!data.atTime;
  return (
    <div className="space-y-3">
      <Segmented
        label="How to wait"
        value={atTime ? "time" : "delay"}
        options={[
          { value: "delay", label: "For a while" },
          { value: "time", label: "Until a time of day" },
        ]}
        onChange={(v) =>
          onChange(
            v === "time"
              ? {
                  atTime: "11:00",
                  unit: 1440,
                  amount: data.unit === 1440 ? data.amount : 1,
                }
              : { atTime: "" },
          )
        }
      />
      {atTime ? (
        <FormField
          label="Wait"
          error={errors.delayMinutes || errors.atTime}
          hint="0 days = today at that time (or tomorrow once it has passed). Up to 30 days."
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Input
              type="number"
              min={0}
              max={30}
              aria-label="Days"
              className="w-20"
              value={data.amount}
              onChange={(e) =>
                onChange({ amount: Number(e.target.value), unit: 1440 })
              }
            />
            <span>days, then at</span>
            <Input
              type="time"
              aria-label="Time of day"
              className="w-32"
              value={data.atTime}
              onChange={(e) => onChange({ atTime: e.target.value || "11:00" })}
            />
          </div>
        </FormField>
      ) : (
        <FormField
          label="Wait for"
          error={errors.delayMinutes}
          hint="At least 1 minute, up to 30 days. The lead then goes on to the next step."
        >
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              aria-label="Wait"
              value={data.amount}
              onChange={(e) => onChange({ amount: Number(e.target.value) })}
              className="w-24"
            />
            <SearchSelect
              ariaLabel="Unit"
              options={DELAY_UNITS.map((u) => ({
                value: String(u.value),
                label: u.label,
              }))}
              value={String(data.unit)}
              onChange={(v) => onChange({ unit: Number(v) })}
            />
          </div>
        </FormField>
      )}
    </div>
  );
}

/** The workflow's Rules, in the side panel */
export function RulesPanel({
  rules,
  onChange,
  errors,
  audience,
  editable,
  onClose,
}: {
  rules: FlowRules;
  onChange: (next: FlowRules) => void;
  errors: Record<string, string>;
  audience: FlowAudience;
  editable: boolean;
  onClose: () => void;
}) {
  const noun = AUDIENCE_LOOK[audience].noun;
  const section = "space-y-3 rounded-xl border border-slate-200 bg-white p-3.5";
  const heading =
    "text-[11px] font-semibold uppercase tracking-wide text-slate-500";
  const set = (patch: Partial<FlowRules>) => onChange({ ...rules, ...patch });
  const win = rules.window;
  const err = (key: string) =>
    errors[key] ? (
      <p className="text-[11px] font-medium text-red-600">{errors[key]}</p>
    ) : null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800">Rules</p>
          <p className="text-xs text-slate-500">
            They hold for every step of this workflow.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <fieldset
        disabled={!editable}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-3 py-3"
      >
        <div className={section}>
          <div className="flex items-center gap-2">
            <p className={heading}>Sending window</p>
            <Switch
              className="ml-auto"
              checked={win.enabled}
              onChange={(enabled) => set({ window: { ...win, enabled } })}
              label="Sending window"
            />
          </div>
          {win.enabled ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <Input
                  type="time"
                  aria-label="Window opens"
                  className="w-32"
                  value={win.from}
                  onChange={(e) =>
                    set({ window: { ...win, from: e.target.value } })
                  }
                />
                <span>to</span>
                <Input
                  type="time"
                  aria-label="Window closes"
                  className="w-32"
                  value={win.to}
                  onChange={(e) =>
                    set({ window: { ...win, to: e.target.value } })
                  }
                />
              </div>
              <DayPicker
                label="Window days"
                days={win.days}
                onChange={(days) => set({ window: { ...win, days } })}
              />
              <FormField label="Reached outside the window">
                <Segmented
                  label="Reached outside the window"
                  value={rules.outside}
                  options={[
                    { value: "next", label: "Send in the next window" },
                    { value: "skip", label: "Skip that message" },
                  ]}
                  onChange={(outside) => set({ outside })}
                />
              </FormField>
            </>
          ) : (
            <p className="text-xs text-slate-500">
              Off: messages go any time (promotional SMS still wait for the
              bulk-send hours).
            </p>
          )}
          {err("rules.window")}
        </div>

        <div className={section}>
          <p className={heading}>Active dates</p>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Active from" error={errors["rules.activeFrom"]}>
              <Input
                type="date"
                aria-label="Active from"
                value={rules.activeFrom ?? ""}
                onChange={(e) => set({ activeFrom: e.target.value || null })}
              />
            </FormField>
            <FormField
              label="Active till"
              error={errors["rules.activeTill"]}
              hint={rules.activeTill ? undefined : "No end date"}
            >
              <Input
                type="date"
                aria-label="Active till"
                value={rules.activeTill ?? ""}
                min={rules.activeFrom ?? undefined}
                onChange={(e) => set({ activeTill: e.target.value || null })}
              />
            </FormField>
          </div>
          <p className="text-[11px] text-slate-500">
            Nobody comes in outside these dates; a {noun} still in the workflow
            after the end date stops at their next step.
          </p>
        </div>

        <div className={section}>
          <p className={heading}>Limits</p>
          <FormField label={`Same ${noun} comes in again?`}>
            <Segmented
              label={`Same ${noun} comes in again`}
              value={rules.repeat}
              options={[
                { value: "every", label: "Every time it starts" },
                { value: "once", label: "Only the first time" },
              ]}
              onChange={(repeat) => set({ repeat })}
            />
          </FormField>
          <FormField
            label={`Daily limit per ${noun}`}
            error={errors["rules.dailyLimit"]}
            hint="Messages (Send steps) this workflow sends one person in a day. Empty = no limit."
          >
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Input
                type="number"
                min={1}
                max={50}
                aria-label="Daily limit"
                className="w-20"
                value={rules.dailyLimit ?? ""}
                onChange={(e) =>
                  set({
                    dailyLimit: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
              messages a day
            </div>
          </FormField>
          <FormField
            label="Same message not again for"
            error={errors["rules.gapHours"]}
            hint="One Send step reaches the same person at most once in this time. 0 = no check."
          >
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Input
                type="number"
                min={0}
                max={720}
                aria-label="Hours between the same message"
                className="w-20"
                value={rules.gapHours}
                onChange={(e) =>
                  set({ gapHours: Math.max(0, Number(e.target.value) || 0) })
                }
              />
              hours
            </div>
          </FormField>
        </div>

        {audience !== "counsellors" && (
          <div className={section}>
            <p className={heading}>Stop the workflow for a {noun} if</p>
            <div className="space-y-1.5">
              {STOP_RULES.map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-emerald-600"
                    checked={rules.stopIf.includes(key)}
                    onChange={(e) =>
                      set({
                        stopIf: e.target.checked
                          ? [...rules.stopIf, key]
                          : rules.stopIf.filter((k) => k !== key),
                      })
                    }
                  />
                  {STOP_RULE_LABELS[key]}
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Checked before every message and when a Wait ends.
            </p>
          </div>
        )}
        <p className="px-1 text-[11px] text-slate-400">
          Save the workflow to keep the rules.
        </p>
      </fieldset>
    </div>
  );
}
