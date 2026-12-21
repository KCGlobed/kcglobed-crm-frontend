import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  Position,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Filter,
  Link2,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { FormField, Input, Switch } from "../../../components/ui/fields";
import { Skeleton } from "../../../components/ui/feedback";
import { SearchSelect } from "../../../components/ui/SearchSelect";
import { dltMarkers, LEAD_FIELD_LABELS } from "../../../lib/smsTemplate";
import {
  emailText,
  templatePreview,
  type PreviewPart,
} from "../../../lib/templatePreview";
import { cn, formatDateTime } from "../../../lib/utils";
import { useCpBulkOptionsQuery } from "../../../services/consultantsApi";
import {
  useFlowOptionsQuery,
  useListFlowRunsQuery,
  useListMessageTemplatesQuery,
  useMessagingOptionsQuery,
} from "../../../services/messagingApi";
import type {
  FilterField,
  FlowAudience,
  FlowBranch,
  FlowChannel,
  FlowNodeType,
  FlowNotification,
  FlowRunDoc,
  FlowRunStatus,
  FlowStartTrigger,
} from "../../../types/models";
import { DltVariableFields } from "../../leads/DltVariableFields";
import { describeCondition } from "../messaging/automationText";
import {
  ADDABLE,
  AUDIENCE_EVENTS,
  AUDIENCE_LOOK,
  CHANNEL_LOOK,
  eventLabel,
  FLOW_AUDIENCES,
  FLOW_CHANNELS,
  KIND_LOOK,
  NOTIFICATION_LOOK,
  linkBranch,
  linksIn,
  startSummary,
  waitLabel,
  WorkflowContext,
  type Side,
  type StepData,
  type StepNode,
} from "./workflowShared";
import { MatchCount, ScheduleFields, WaitFields } from "./workflowSchedule";

const SIDES: Side[] = ["top", "right", "bottom", "left"];
const HANDLE_POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};
/** where each + sits; the padding is a bridge so the pointer can travel from the card to the + without it hiding */
const PLUS_SPOT: Record<Side, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 pb-2",
  right: "left-full top-1/2 -translate-y-1/2 pl-3",
  bottom: "top-full left-1/2 -translate-x-1/2 pt-2",
  left: "right-full top-1/2 -translate-y-1/2 pr-3",
};
/** the menu opens away from the card */
const MENU_SPOT: Record<Side, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-1.5",
  right: "left-full top-1/2 -translate-y-1/2 ml-1.5",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-1.5",
  left: "right-full top-1/2 -translate-y-1/2 mr-1.5",
};
const BRANCH_LOOK: Record<FlowBranch, { label: string; tone: string }> = {
  yes: {
    label: "Yes",
    tone: "border-emerald-300 bg-emerald-50 text-emerald-700",
  },
  no: { label: "No", tone: "border-red-300 bg-red-50 text-red-700" },
};

/** One + on a side of a step card: "Connect to a step", or a new step of a chosen kind already linked. */
function AddButton({
  id,
  side,
  open,
  onOpen,
}: {
  id: string;
  side: Side;
  open: boolean;
  onOpen: (side: Side | null) => void;
}) {
  const { onAddStep, onStartLink } = useContext(WorkflowContext);
  const ref = useRef<HTMLDivElement>(null);
  // a press anywhere else closes the menu (capture: the canvas stops some events from bubbling)
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOpen(null);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open, onOpen]);
  const before = linksIn(side);
  // a Start only ever comes first: it can be added before a step, never after one
  const kinds: FlowNodeType[] = before ? ["start", ...ADDABLE] : ADDABLE;
  const item =
    "flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-brand-50 hover:text-brand-700";
  return (
    <div
      ref={ref}
      className={cn("nodrag nopan absolute z-[1]", PLUS_SPOT[side])}
    >
      <div className="relative">
        <button
          type="button"
          aria-label={`Add or connect a step ${before ? "before" : "after"} this one (${side})`}
          aria-expanded={open}
          title={
            before
              ? "Add or connect a step before this one"
              : "Add or connect a next step"
          }
          onClick={() => onOpen(open ? null : side)}
          className={cn(
            "flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border text-sm font-semibold shadow-sm transition-colors",
            open
              ? "border-brand-600 bg-brand-600 text-white"
              : "border-brand-300 bg-white text-brand-600 hover:bg-brand-600 hover:text-white",
          )}
        >
          +
        </button>
        {open && (
          <div
            role="menu"
            className={cn(
              "absolute z-10 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg",
              MENU_SPOT[side],
            )}
          >
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                onOpen(null);
                onStartLink(id, side);
              }}
            >
              <Link2 className="h-3.5 w-3.5 shrink-0 text-brand-600" />
              {before ? "Connect from a step" : "Connect to a step"}
            </button>
            <p className="px-2.5 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {before ? "Add a step before" : "Add a next step"}
            </p>
            {kinds.map((kind) => {
              const look = KIND_LOOK[kind];
              const Icon = look.icon;
              return (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() => {
                    onOpen(null);
                    onAddStep(id, side, kind);
                  }}
                >
                  <Icon className={cn("h-3.5 w-3.5 shrink-0", look.tint)} />
                  <span className="font-medium">{look.label}</span>
                  <span className="truncate text-[11px] text-slate-400">
                    {look.hint}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A link between two steps, with a × in its middle to remove it (for users who may edit). Out of an If / Else it
 * carries its answer, Yes (green) or No (red): click it to switch.
 */
export function LinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  selected,
  data,
}: EdgeProps) {
  const { editable, onRemoveLink, onFlipBranch } = useContext(WorkflowContext);
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const branch = linkBranch(data);
  const stroke = selected
    ? { stroke: "var(--color-brand-500)" }
    : branch === "yes"
      ? { stroke: "#10b981" }
      : branch === "no"
        ? { stroke: "#f87171" }
        : {};
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{ ...style, ...stroke }}
        interactionWidth={24}
      />
      {(editable || branch) && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan absolute flex items-center gap-1"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
          >
            {branch && (
              <button
                type="button"
                disabled={!editable}
                title={
                  editable
                    ? `If the answer is ${BRANCH_LOOK[branch].label}: click to switch to ${branch === "yes" ? "No" : "Yes"}`
                    : undefined
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onFlipBranch(id);
                }}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm",
                  BRANCH_LOOK[branch].tone,
                  editable && "cursor-pointer hover:brightness-95",
                )}
              >
                {BRANCH_LOOK[branch].label}
              </button>
            )}
            {editable && (
              <button
                type="button"
                title="Remove this link"
                aria-label="Remove this link"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveLink(id);
                }}
                className={cn(
                  "flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border bg-white shadow-sm transition-colors hover:border-red-500 hover:bg-red-500 hover:text-white",
                  selected
                    ? "border-red-400 text-red-600"
                    : "border-slate-300 text-slate-500",
                )}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** What a card says under its title: the Start's trigger, the If / Else question, the templates, the wait. */
function CardBody({ data }: { data: StepData }) {
  const { templates, fields, audience } = useContext(WorkflowContext);
  const line = "flex items-center gap-1.5 text-xs";
  if (data.kind === "start") {
    const look = AUDIENCE_LOOK[audience];
    const Who = look.icon;
    return (
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Who className="h-3.5 w-3.5 text-emerald-600" /> {look.label}
        </p>
        {data.conditions.slice(0, 3).map((c, i) => (
          <p
            key={i}
            className="truncate rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-900"
            title={describeCondition(c, fields)}
          >
            {i > 0 && <span className="font-semibold">and </span>}
            {describeCondition(c, fields)}
          </p>
        ))}
        {data.conditions.length > 3 && (
          <p className="text-[11px] text-slate-500">
            +{data.conditions.length - 3} more
          </p>
        )}
        <p className="text-[11px] leading-4 text-slate-500">
          {startSummary(data, audience)}
        </p>
      </div>
    );
  }
  if (data.kind === "wait") {
    const label = waitLabel(data);
    return (
      <p className="text-sm font-semibold text-slate-800">
        {label || "Set the wait"}
      </p>
    );
  }
  if (data.kind === "condition") {
    const shown = data.conditions.slice(0, 3);
    const checks = [
      data.sameStage && "Stage didn’t change since the last message",
      data.noWork && "Nobody worked the lead since the last message",
    ].filter(Boolean);
    if (!shown.length && !checks.length)
      return <p className="text-xs text-slate-400">Add a condition</p>;
    return (
      <div className="space-y-1">
        {shown.map((c, i) => (
          <p
            key={i}
            className="truncate rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900"
            title={describeCondition(c, fields)}
          >
            {i > 0 && <span className="font-semibold">and </span>}
            {describeCondition(c, fields)}
          </p>
        ))}
        {data.conditions.length > shown.length && (
          <p className="text-[11px] text-slate-500">
            +{data.conditions.length - shown.length} more
          </p>
        )}
        {checks.map((text) => (
          <p
            key={text as string}
            className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
          >
            {text}
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {audience === "counsellors" && (
        <p className={line}>
          <NOTIFICATION_LOOK.icon
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              data.notification.title
                ? NOTIFICATION_LOOK.tint
                : "text-slate-300",
            )}
          />
          <span
            className={cn(
              "truncate",
              data.notification.title ? "text-slate-700" : "text-slate-400",
            )}
          >
            {data.notification.title || "No notification"}
          </span>
        </p>
      )}
      {FLOW_CHANNELS.map((channel) => {
        const look = CHANNEL_LOOK[channel];
        const Icon = look.icon;
        const template = data[channel].template
          ? templates[channel].get(data[channel].template)
          : undefined;
        return (
          <p key={channel} className={line}>
            <Icon
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                data[channel].template ? look.tint : "text-slate-300",
              )}
            />
            <span
              className={cn(
                "truncate",
                data[channel].template ? "text-slate-700" : "text-slate-400",
              )}
            >
              {data[channel].template
                ? (template?.name ?? "Template")
                : `No ${look.label}`}
            </span>
          </p>
        );
      })}
    </div>
  );
}

/** The footer of a card: what the step has done so far */
function CardStats({ data }: { data: StepData }) {
  const s = data.stats;
  if (!s || !s.runs) return null;
  const parts =
    data.kind === "condition"
      ? [`${s.yes} yes`, `${s.no} no`]
      : data.kind === "wait"
        ? [`${s.runs} passed`, s.waiting ? `${s.waiting} waiting now` : null]
        : data.kind === "send"
          ? [
              `${s.sent + s.delivered} sent`,
              s.scheduled ? `${s.scheduled} held` : null,
            ]
          : [`${s.runs} lead${s.runs === 1 ? "" : "s"} in`];
  return (
    <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
      {parts.filter(Boolean).join(" · ")}
      {data.kind === "send" && s.failed ? (
        <span className="text-red-600"> · {s.failed} failed</span>
      ) : null}
    </div>
  );
}

/** The canvas card of one step: its kind (colour + icon), what it does, and what it has done. */
export function StepCard({ id, data, selected }: NodeProps<StepNode>) {
  const { errors, editable, linkingFrom, onDeleteStep } =
    useContext(WorkflowContext);
  const [menu, setMenu] = useState<Side | null>(null);
  const look = KIND_LOOK[data.kind];
  const Icon = look.icon;
  const problems = errors[id];
  const off = data.kind === "send" && !data.isActive;
  const pickable = linkingFrom !== null && linkingFrom !== id;
  return (
    <div className="group relative">
      {/* the + buttons: on hover, while the card is selected, or while one of their menus is open */}
      {editable && linkingFrom === null && (
        <div
          className={cn(
            "invisible group-hover:visible",
            (selected || menu) && "visible",
          )}
        >
          {/* nothing links into a Start, so it has no + for a step before it */}
          {SIDES.filter((side) => data.kind !== "start" || !linksIn(side)).map(
            (side) => (
              <AddButton
                key={side}
                id={id}
                side={side}
                open={menu === side}
                onOpen={setMenu}
              />
            ),
          )}
        </div>
      )}
      <div
        className={cn(
          "w-60 overflow-hidden rounded-xl border bg-white text-left shadow-sm transition-shadow",
          selected
            ? "border-brand-500 shadow-md ring-2 ring-brand-500/40"
            : "border-slate-200",
          problems && "border-red-400 ring-2 ring-red-300/60",
          off && "opacity-60",
          pickable &&
            "cursor-pointer hover:border-brand-500 hover:ring-2 hover:ring-brand-400/60",
          linkingFrom === id &&
            "border-dashed border-brand-500 ring-2 ring-brand-300/60",
        )}
      >
        <div
          className="flex items-center gap-1.5 px-3 py-1.5"
          style={{
            background: `${look.color}14`,
            borderTop: `4px solid ${look.color}`,
          }}
        >
          <Icon
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: look.color }}
          />
          <span
            className="truncate text-xs font-bold uppercase tracking-wide"
            style={{ color: look.color }}
          >
            {look.label}
          </span>
          {off && (
            <span className="ml-auto rounded bg-slate-100 px-1.5 text-[10px] font-medium text-slate-500">
              Off
            </span>
          )}
          {problems && (
            <AlertTriangle
              className="ml-auto h-3.5 w-3.5 shrink-0 text-red-500"
              aria-label="Needs attention"
            />
          )}
          {editable && linkingFrom === null && (
            <button
              type="button"
              title="Delete this step"
              aria-label="Delete this step"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteStep(id);
              }}
              className={cn(
                "nodrag invisible -mr-1 shrink-0 cursor-pointer rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 group-hover:visible",
                !problems && !off && "ml-auto",
                selected && "visible",
              )}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="px-3 py-2">
          <CardBody data={data} />
        </div>
        <CardStats data={data} />
      </div>
      {/* a link point on every side, its id the side name: links leave and meet a card where its + was used
          (the canvas runs in loose mode, so any point can start or end a link) */}
      {SIDES.map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={HANDLE_POSITION[side]}
          className="!z-10 !h-3 !w-3 !border-2 !border-white !bg-brand-500"
        />
      ))}
    </div>
  );
}

/** The template's text with each variable marked by what fills it: a lead field, typed text, or still missing. */
function MessagePreview({ parts }: { parts: PreviewPart[] }) {
  const chip =
    "mx-0.5 inline-flex items-baseline gap-1 rounded px-1.5 py-px text-[12px] font-medium";
  const num = (slot?: number) =>
    slot === undefined ? null : (
      <span className="text-[10px] font-semibold opacity-60">{slot + 1}</span>
    );
  return (
    <div className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] leading-6 text-slate-700">
      {parts.map((p, i) =>
        p.kind === "text" ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === "field" ? (
          <span
            key={i}
            className={cn(chip, "bg-brand-100 text-brand-700")}
            title={
              p.slot === undefined
                ? "Lead field"
                : `Variable ${p.slot + 1}: the lead's ${p.label}`
            }
          >
            {num(p.slot)}
            {p.label}
          </span>
        ) : p.kind === "typed" ? (
          <span
            key={i}
            className={cn(chip, "bg-emerald-100 text-emerald-800")}
            title={`Variable ${p.slot + 1}: this text`}
          >
            {num(p.slot)}
            {p.text}
          </span>
        ) : (
          <span
            key={i}
            className={cn(chip, "bg-red-100 text-red-700")}
            title={`Variable ${p.slot + 1} is not set yet`}
          >
            {num(p.slot)}
            not set
          </span>
        ),
      )}
    </div>
  );
}

/** One channel of a step: the template, a preview of the message as it will go out, and its variables. */
function ChannelField({
  channel,
  value,
  onChange,
  errors,
  audience,
}: {
  channel: FlowChannel;
  value: { template: string; variables?: string[] };
  onChange: (next: { template: string; variables: string[] }) => void;
  errors: Record<string, string>;
  audience: FlowAudience;
}) {
  // a student workflow sends student templates, a partner one Channel Partners templates, a counsellor one any template
  const { data } = useListMessageTemplatesQuery({
    channel,
    active: true,
    ...(audience === "counsellors" ? {} : { useFor: audience }),
  });
  const { data: options } = useMessagingOptionsQuery();
  const { data: partnerOptions } = useCpBulkOptionsQuery(undefined, {
    skip: audience !== "partners",
  });
  const { data: flowOptions } = useFlowOptionsQuery(undefined, {
    skip: audience !== "counsellors",
  });
  // what a variable can be filled with: the audience's own fields (undefined = the student lead fields)
  const ownFields =
    audience === "partners"
      ? (partnerOptions?.data.fields ?? []).map((f) => ({
          value: f.key,
          label: f.label,
        }))
      : audience === "counsellors"
        ? (flowOptions?.data.staffValues ?? [])
        : undefined;
  const look = CHANNEL_LOOK[channel];
  const chosen = data?.data.find((t) => t._id === value.template);
  const variables = value.variables ?? [];
  const slots =
    channel !== "email" && chosen
      ? Array.from(
          { length: chosen.variableCount ?? 0 },
          (_, i) => variables[i] ?? "",
        )
      : [];
  const promo =
    channel === "sms" &&
    (chosen?.dltType === "promo" || chosen?.dltType === "explicit");
  // lead field labels: the live list (custom fields too), else the fixed ones
  const labels = new Map<string, string>([
    ...Object.entries(LEAD_FIELD_LABELS),
    ...(ownFields ?? options?.data.leadFields ?? []).map(
      (f) => [f.value, f.label] as [string, string],
    ),
  ]);
  const parts = chosen
    ? templatePreview(
        channel === "email" ? emailText(chosen.body) : chosen.body,
        variables,
        channel,
        (f) => labels.get(f),
      )
    : [];
  return (
    <div className="space-y-4">
      <FormField label={`${look.label} template`} error={errors.template}>
        <SearchSelect
          ariaLabel={`${look.label} template`}
          emptyOption={`Don't send ${look.label}`}
          searchPlaceholder={`Search ${look.label} templates…`}
          invalid={!!errors.template}
          options={[
            ...(value.template && !chosen
              ? [{ value: value.template, label: "(current template)" }]
              : []),
            // the search also matches the message text, shown as a hint line
            ...(data?.data ?? []).map((t) => ({
              value: t._id,
              label: t.name,
              hint: (channel === "email" ? t.subject : t.body)
                ?.replace(/\s+/g, " ")
                .slice(0, 120),
            })),
          ]}
          value={value.template}
          onChange={(v) => {
            const next = data?.data.find((t) => t._id === v);
            onChange({
              template: v,
              variables: Array.from(
                { length: next?.variableCount ?? 0 },
                () => "",
              ),
            });
          }}
        />
      </FormField>

      {!value.template && (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
          No {look.label} from this step. Pick a template to send one.
        </p>
      )}

      {chosen && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Message preview
          </p>
          {channel === "email" && (
            <p className="text-xs text-slate-600">
              <span className="text-slate-400">Subject:</span>{" "}
              <span className="font-medium text-slate-800">
                {chosen.subject || "(no subject)"}
              </span>
            </p>
          )}
          <MessagePreview parts={parts} />
          {slots.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-brand-200" /> lead field
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-emerald-200" /> typed
                text
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-red-200" /> not set
              </span>
            </p>
          )}
        </div>
      )}

      {slots.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Variables · {slots.filter((s) => s.trim()).length} of {slots.length}{" "}
            set
          </p>
          <DltVariableFields
            columns={1}
            searchable
            variables={slots}
            errors={errors}
            perRecipient
            leadFields={ownFields}
            savedTexts={
              audience === "partners"
                ? (partnerOptions?.data.savedTexts ?? [])
                : audience === "counsellors"
                  ? []
                  : undefined
            }
            markers={channel === "sms" ? dltMarkers(chosen?.body) : undefined}
            onChange={(i, v) =>
              onChange({
                template: value.template,
                variables: slots.map((s, j) => (j === i ? v : s)),
              })
            }
          />
        </div>
      )}
      {promo && (
        <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          Promotional SMS: outside the bulk window it waits until the window
          opens.
        </p>
      )}
    </div>
  );
}

/** What a channel tab says about its channel: sends, has a problem, or sends nothing */
function channelState(
  template: string,
  variables: string[] | undefined,
  errors: Record<string, string>,
) {
  if (Object.keys(errors).length) return "error";
  if (!template) return "off";
  return (variables ?? []).some((v) => !v.trim()) ? "incomplete" : "ready";
}

/** A counsellor's CRM notification: a title and a text, with {first_name}, {lead_name} … filled per counsellor. */
function NotificationField({
  value,
  onChange,
  errors,
}: {
  value: FlowNotification;
  onChange: (next: FlowNotification) => void;
  errors: Record<string, string>;
}) {
  const { data } = useFlowOptionsQuery();
  const values = data?.data.staffValues ?? [];
  return (
    <div className="space-y-3">
      <FormField label="Title" error={errors["notification.title"]}>
        <Input
          value={value.title}
          maxLength={150}
          placeholder="e.g. New lead: {lead_name}"
          onChange={(e) => onChange({ ...value, title: e.target.value })}
        />
      </FormField>
      <FormField label="Message" error={errors["notification.text"]}>
        <textarea
          value={value.text}
          maxLength={1000}
          rows={4}
          placeholder="e.g. Hi {first_name}, call {lead_name} on {lead_mobile} today."
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
        />
      </FormField>
      {values.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] text-slate-500">
            Click to add a value, filled for each counsellor:
          </p>
          <div className="flex flex-wrap gap-1">
            {values.map((v) => (
              <button
                key={v.value}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    text: `${value.text}${value.text && !value.text.endsWith(" ") ? " " : ""}{${v.value}}`,
                  })
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:border-brand-300 hover:text-brand-700"
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-[11px] leading-4 text-slate-500">
        It shows in the counsellor’s bell in the CRM. The lead values work when
        the Start is “A student lead is assigned to them”.
      </p>
    </div>
  );
}

/** Picks the errors of one channel out of a step's errors: "sms.variables.0" → "variables.0" */
const channelErrors = (errors: Record<string, string>, channel: FlowChannel) =>
  Object.fromEntries(
    Object.entries(errors)
      .filter(([k]) => k.startsWith(`${channel}.`))
      .map(([k, v]) => [k.slice(channel.length + 1), v]),
  );

/** A step linked to the selected one, as the panel lists it */
export interface LinkItem {
  edgeId: string;
  /** the other step */
  id: string;
  label: string;
  /** out of an If / Else: the answer the link follows */
  branch: FlowBranch | null;
}

/** "Comes from" / "Leads to" of the step panel: the linked steps, each with Open and Remove. */
function LinkList({
  title,
  links,
  editable,
  onOpen,
  onUnlink,
  empty,
}: {
  title: string;
  links: LinkItem[];
  editable: boolean;
  onOpen: (id: string) => void;
  onUnlink: (edgeId: string) => void;
  empty: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-700">{title}</p>
      {links.length ? (
        <ul className="space-y-1">
          {links.map((l) => (
            <li
              key={l.edgeId}
              className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-700"
            >
              {l.branch ? (
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-1.5 text-[10px] font-bold",
                    BRANCH_LOOK[l.branch].tone,
                  )}
                >
                  {BRANCH_LOOK[l.branch].label}
                </span>
              ) : (
                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
              )}
              <span className="min-w-0 truncate">{l.label}</span>
              <button
                type="button"
                onClick={() => onOpen(l.id)}
                className="ml-auto flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-brand-600 hover:bg-brand-50"
                title="Open this step"
              >
                Open <ArrowUpRight className="h-3 w-3" />
              </button>
              {editable && (
                <button
                  type="button"
                  onClick={() => onUnlink(l.edgeId)}
                  className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Remove the link with ${l.label}`}
                  title="Remove this link"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">{empty}</p>
      )}
    </div>
  );
}

const TRIGGERS: { value: FlowStartTrigger; label: string; hint: string }[] = [
  {
    value: "event",
    label: "When something happens",
    hint: "A new lead, a stage change, a re-enquiry",
  },
  {
    value: "schedule",
    label: "On a schedule",
    hint: "Every live lead, once or on repeat",
  },
  {
    value: "manual",
    label: "When I press Run now",
    hint: "Every live lead, right away",
  },
];

/** Start: how leads come into the workflow */
/** Who the workflow is for: picked on the Start; it decides the events, conditions and templates on offer */
function AudiencePicker({
  audience,
  onAudience,
}: {
  audience: FlowAudience;
  onAudience: (next: FlowAudience) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-700">
        Who is this workflow for?
      </p>
      <div
        className="grid grid-cols-3 gap-1.5"
        role="radiogroup"
        aria-label="Who the workflow is for"
      >
        {FLOW_AUDIENCES.map((a) => {
          const look = AUDIENCE_LOOK[a];
          const Icon = look.icon;
          const on = audience === a;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => !on && onAudience(a)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center text-xs transition-colors",
                on
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 text-slate-600 hover:border-slate-300",
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="font-semibold">{look.label}</span>
              <span className="text-[10px] leading-3 opacity-70">
                {look.hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Start: who the workflow is for, and how they come in */
function StartSettings({
  data,
  errors,
  onChange,
  audience,
  onAudience,
  fields,
  onEditConditions,
}: {
  data: StepData;
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
  audience: FlowAudience;
  onAudience: (next: FlowAudience) => void;
  fields: FilterField[];
  onEditConditions: () => void;
}) {
  const whenErrors = !!(errors.trigger || errors.events || errors.schedule);
  // the "when" is set last: folded away until opened, or until it needs fixing
  const [whenOpen, setWhenOpen] = useState(whenErrors);
  const schedule = data.schedule;
  const noun = AUDIENCE_LOOK[audience].noun;
  const everyone =
    audience === "leads"
      ? "Every live lead comes in (not Junk or other no-automation stages, not blocked numbers; opted-out channels are skipped at Send)."
      : audience === "partners"
        ? "Every partner lead comes in (not deleted, not a blocked number; opted-out channels are skipped at Send)."
        : "Every active CRM user comes in.";
  return (
    <div className="space-y-3">
      <AudiencePicker audience={audience} onAudience={onAudience} />
      {errors.audience && (
        <p className="text-[11px] font-medium text-red-600">
          {errors.audience}
        </p>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-700">Who comes in?</p>
        {data.conditions.length ? (
          <div className="flex flex-wrap gap-1.5">
            {data.conditions.map((c, i) => (
              <span
                key={i}
                className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-900 ring-1 ring-emerald-200"
              >
                {describeCondition(c, fields)}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Every {noun}. Add conditions to let in only some (e.g. gender is
            Male, age at least 20, program is AEIAP).
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEditConditions}
        >
          <Filter className="h-3.5 w-3.5" />{" "}
          {data.conditions.length ? "Change conditions" : "Add conditions"}
        </Button>
        {errors.conditions && (
          <p className="text-[11px] font-medium text-red-600">
            {errors.conditions}
          </p>
        )}
        <MatchCount audience={audience} conditions={data.conditions} />
        {audience === "leads" &&
          data.trigger === "event" &&
          data.conditions.length > 0 &&
          (data.events.includes("stage_changed") ||
            data.events.includes("lead_updated")) && (
            <p className="rounded-md bg-sky-50 px-2.5 py-1.5 text-[11px] leading-4 text-sky-800">
              On a stage change or a details update, these conditions check
              the lead as it was <b>before</b> the change (e.g. Stage is
              Untouched = it was Untouched). The If / Else steps after the
              Start check it as it is <b>after</b> the change.
            </p>
          )}
      </div>

      <div className="rounded-lg border border-slate-200">
        <button
          type="button"
          aria-expanded={whenOpen}
          onClick={() => setWhenOpen((v) => !v)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs"
        >
          <span className="font-medium text-slate-700">
            When does it start?
          </span>
          <span
            className={cn(
              "truncate",
              whenErrors ? "font-medium text-red-600" : "text-slate-400",
            )}
          >
            {whenErrors
              ? "needs setting before switching on"
              : `${startSummary(data, audience)} · set this last`}
          </span>
          <ChevronDown
            className={cn(
              "ml-auto h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform",
              whenOpen && "rotate-180",
            )}
          />
        </button>
        {whenOpen && (
          <div className="space-y-3 border-t border-slate-100 px-3 py-3">
            <div
              className="space-y-1.5"
              role="radiogroup"
              aria-label={`How ${noun}s come in`}
            >
              <p className="text-xs font-medium text-slate-700">
                When does it start?
              </p>
              {TRIGGERS.map((t) => (
                <label
                  key={t.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs",
                    data.trigger === t.value
                      ? "border-emerald-400 bg-emerald-50/60"
                      : "border-slate-200 hover:border-slate-300",
                  )}
                >
                  <input
                    type="radio"
                    className="mt-0.5 accent-emerald-600"
                    checked={data.trigger === t.value}
                    onChange={() => onChange({ trigger: t.value })}
                  />
                  <span>
                    <span className="block font-medium text-slate-800">
                      {t.label}
                    </span>
                    <span className="block text-slate-500">
                      {t.value === "event"
                        ? t.hint
                        : t.hint.replace("lead", noun)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {errors.trigger && (
              <p className="text-[11px] font-medium text-red-600">
                {errors.trigger}
              </p>
            )}

            {data.trigger === "event" && (
              <FormField label="Which events" error={errors.events}>
                <div className="space-y-1.5">
                  {AUDIENCE_EVENTS[audience].map((e) => (
                    <label
                      key={e}
                      className="flex items-center gap-2 text-xs text-slate-700"
                    >
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-emerald-600"
                        checked={data.events.includes(e)}
                        onChange={(ev) =>
                          onChange({
                            events: ev.target.checked
                              ? [...data.events, e]
                              : data.events.filter((x) => x !== e),
                          })
                        }
                      />
                      {eventLabel(e, audience)}
                    </label>
                  ))}
                </div>
              </FormField>
            )}

            {data.trigger === "event" && data.events.includes("lead_updated") && (
              <WatchedFields
                value={data.fields}
                onChange={(fields) => onChange({ fields })}
                error={errors.fields}
              />
            )}

            {data.trigger === "schedule" && (
              <div className="space-y-2">
                <ScheduleFields
                  schedule={schedule}
                  onChange={(next) => onChange({ schedule: next })}
                  error={errors.schedule}
                  audience={audience}
                  conditions={data.conditions}
                />
                {data.nextRunAt && (
                  <p className="text-[11px] text-slate-500">
                    Next run (saved): {formatDateTime(data.nextRunAt)}
                  </p>
                )}
              </div>
            )}

            {data.trigger !== "event" && (
              <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] leading-4 text-amber-800">
                {everyone} The conditions above pick the {noun}s you want.
                {data.trigger === "manual"
                  ? " Save and switch the workflow on, then press Run now in the top bar."
                  : audience === "counsellors"
                    ? ""
                    : " It runs inside the bulk-send hours only."}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** If / Else: the conditions and, for leads, the checks since the last message */
function ConditionSettings({
  data,
  fields,
  errors,
  onChange,
  onEditConditions,
  audience,
}: {
  data: StepData;
  fields: FilterField[];
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
  onEditConditions: () => void;
  audience: FlowAudience;
}) {
  const noun = AUDIENCE_LOOK[audience].noun;
  const examples =
    audience === "leads"
      ? "stage, gender, program, age, city, source… any lead-list filter works"
      : audience === "partners"
        ? "stage, business type, partner status, city, owner… any Partner Leads filter works"
        : "role, team, designation, reporting manager…";
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-700">
          The {noun} matches all of these
        </p>
        {data.conditions.length ? (
          <div className="flex flex-wrap gap-1.5">
            {data.conditions.map((c, i) => (
              <span
                key={i}
                className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200"
              >
                {describeCondition(c, fields)}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No condition yet: {examples}.
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEditConditions}
        >
          <Filter className="h-3.5 w-3.5" />{" "}
          {data.conditions.length ? "Change conditions" : "Add conditions"}
        </Button>
      </div>
      {audience !== "counsellors" && (
        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2.5">
          <p className="text-xs font-medium text-slate-700">
            And since the {noun}’s last message in this workflow
          </p>
          <label className="flex items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 h-3.5 w-3.5 accent-amber-600"
              checked={data.sameStage}
              onChange={(e) => onChange({ sameStage: e.target.checked })}
            />
            its stage and sub-stage didn’t change
          </label>
          <label className="flex items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 h-3.5 w-3.5 accent-amber-600"
              checked={data.noWork}
              onChange={(e) => onChange({ noWork: e.target.checked })}
            />
            nobody worked on it (a call, a note, a stage change, an edit)
          </label>
          <p className="text-[11px] leading-4 text-slate-500">
            Before any message, these count from when it came into the workflow.
            Put a Wait before this step to give it time.
          </p>
        </div>
      )}
      {errors.conditions && (
        <p className="text-[11px] font-medium text-red-600">
          {errors.conditions}
        </p>
      )}
      <p className="text-[11px] leading-4 text-slate-500">
        Those that match go down the{" "}
        <span className="font-semibold text-emerald-700">Yes</span> link, the
        others down the <span className="font-semibold text-red-700">No</span>{" "}
        link. Click Yes / No on a link to switch it. No link for an answer =
        they stop here.
      </p>
    </div>
  );
}

type SendTab = FlowChannel | "notification";

/** Send: one channel at a time, each tab saying whether it sends, misses a variable, or sends nothing */
function SendSettings({
  data,
  errors,
  onChange,
  audience,
}: {
  data: StepData;
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
  audience: FlowAudience;
}) {
  const { gapHours } = useContext(WorkflowContext);
  const tabs: SendTab[] =
    audience === "counsellors"
      ? ["notification", ...FLOW_CHANNELS]
      : FLOW_CHANNELS;
  const noteErrors = Object.fromEntries(
    Object.entries(errors).filter(([k]) => k.startsWith("notification.")),
  );
  // open on the first channel that sends something (or has a problem), else the first tab
  const [tab, setTab] = useState<SendTab>(
    () =>
      FLOW_CHANNELS.find((c) => Object.keys(channelErrors(errors, c)).length) ??
      (audience === "counsellors" &&
      (Object.keys(noteErrors).length || data.notification.title)
        ? "notification"
        : undefined) ??
      FLOW_CHANNELS.find((c) => data[c].template) ??
      tabs[0],
  );
  const state = (t: SendTab) =>
    t === "notification"
      ? Object.keys(noteErrors).length
        ? "error"
        : data.notification.title.trim()
          ? "ready"
          : "off"
      : channelState(
          data[t].template,
          t === "email" ? undefined : data[t].variables,
          channelErrors(errors, t),
        );
  return (
    <div className="space-y-3">
      {errors.templates && (
        <p className="text-[11px] font-medium text-red-600">
          {errors.templates}
        </p>
      )}
      <div
        className={cn(
          "grid gap-1 rounded-lg bg-slate-100 p-1",
          tabs.length === 4 ? "grid-cols-4" : "grid-cols-3",
        )}
        role="tablist"
      >
        {tabs.map((t) => {
          const look =
            t === "notification" ? NOTIFICATION_LOOK : CHANNEL_LOOK[t];
          const Icon = look.icon;
          const s = state(t);
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-medium transition-colors",
                tab === t
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-700",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5 shrink-0", look.tint)} />
              <span className="truncate">
                {t === "notification" ? "Bell" : look.label}
              </span>
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  s === "ready"
                    ? "bg-emerald-500"
                    : s === "incomplete"
                      ? "bg-amber-500"
                      : s === "error"
                        ? "bg-red-500"
                        : "bg-slate-300",
                )}
              />
            </button>
          );
        })}
      </div>
      {tab === "notification" ? (
        <NotificationField
          value={data.notification}
          onChange={(next) => onChange({ notification: next })}
          errors={noteErrors}
        />
      ) : (
        <ChannelField
          key={tab}
          channel={tab}
          audience={audience}
          value={data[tab]}
          onChange={(next) => onChange({ [tab]: next } as Partial<StepData>)}
          errors={channelErrors(errors, tab)}
        />
      )}
      <label className="flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-700">
        <Switch
          checked={data.isActive}
          onChange={(v) => onChange({ isActive: v })}
          label="Step switched on"
        />{" "}
        {data.isActive ? "Sends" : "Off: passed without a message"}
      </label>
      <p className="text-[11px] leading-4 text-slate-500">
        {gapHours
          ? `This step sends to the same ${AUDIENCE_LOOK[audience].noun} no more than once in ${gapHours} hours: if they reach it again sooner, it is skipped`
          : `This step may send to the same ${AUDIENCE_LOOK[audience].noun} every time they reach it`}
        {audience === "counsellors"
          ? ' (counted per lead, for "a lead is assigned to them")'
          : ""}
        . Change it in Rules. Opted-out channels and missing addresses are
        skipped.
      </p>
    </div>
  );
}

/** The side panel of the selected step. */
export function StepPanel({
  node,
  fields,
  incoming,
  outgoing,
  errors,
  editable,
  onChange,
  onDelete,
  onUnlink,
  onOpenStep,
  onClose,
  onEditConditions,
  flowId,
  audience,
  onAudience,
}: {
  node: StepNode;
  fields: FilterField[];
  /** the steps that lead into this one */
  incoming: LinkItem[];
  /** the steps this one leads to */
  outgoing: LinkItem[];
  errors: Record<string, string>;
  editable: boolean;
  onChange: (patch: Partial<StepData>) => void;
  onDelete: () => void;
  onUnlink: (edgeId: string) => void;
  /** Open on a linked step: selects it */
  onOpenStep: (id: string) => void;
  onClose: () => void;
  onEditConditions: () => void;
  flowId: string;
  /** who the workflow is for (changed on the Start) */
  audience: FlowAudience;
  onAudience: (next: FlowAudience) => void;
}) {
  const data = node.data;
  const look = KIND_LOOK[data.kind];
  const Icon = look.icon;
  const [view, setView] = useState<"settings" | "leads">("settings");
  const section = "space-y-3 rounded-xl border border-slate-200 bg-white p-3.5";
  const heading =
    "text-[11px] font-semibold uppercase tracking-wide text-slate-500";
  const yes = outgoing.filter((l) => l.branch === "yes");
  const no = outgoing.filter((l) => l.branch === "no");
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 px-4 pt-3">
        <div className="flex items-start gap-2">
          <span
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            style={{ background: `${look.color}1f` }}
          >
            <Icon className="h-4 w-4" style={{ color: look.color }} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800">{look.label}</p>
            <p className="truncate text-xs text-slate-500">{look.hint}</p>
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
        <div className="mt-2 flex gap-4 text-xs font-medium" role="tablist">
          {(
            [
              ["settings", "Settings"],
              ["leads", "Recent leads"],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={cn(
                "-mb-px border-b-2 pb-2 transition-colors",
                view === key
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-slate-500 hover:text-slate-700",
              )}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      {view === "leads" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {data.id ? (
            <RunsList flowId={flowId} nodeId={data.id} />
          ) : (
            <p className="text-xs text-slate-500">
              Save the workflow first: leads show here once this step is live.
            </p>
          )}
        </div>
      ) : (
        <fieldset
          disabled={!editable}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-3 py-3"
        >
          <div className={section}>
            {data.kind === "start" && (
              <>
                <p className={heading}>Who comes in, and when</p>
                <StartSettings
                  data={data}
                  errors={errors}
                  onChange={onChange}
                  audience={audience}
                  onAudience={onAudience}
                  fields={fields}
                  onEditConditions={onEditConditions}
                />
              </>
            )}
            {data.kind === "condition" && (
              <>
                <p className={heading}>
                  If the {AUDIENCE_LOOK[audience].noun}…
                </p>
                <ConditionSettings
                  data={data}
                  fields={fields}
                  errors={errors}
                  onChange={onChange}
                  onEditConditions={onEditConditions}
                  audience={audience}
                />
              </>
            )}
            {data.kind === "send" && (
              <>
                <p className={heading}>Messages</p>
                <SendSettings
                  data={data}
                  errors={errors}
                  onChange={onChange}
                  audience={audience}
                />
              </>
            )}
            {data.kind === "wait" && (
              <>
                <p className={heading}>Wait</p>
                <WaitFields data={data} errors={errors} onChange={onChange} />
              </>
            )}
            {errors.step && (
              <p className="text-[11px] font-medium text-red-600">
                {errors.step}
              </p>
            )}
          </div>

          <div className={section}>
            {data.kind !== "start" && (
              <LinkList
                title="Comes from"
                links={incoming}
                editable={editable}
                onOpen={onOpenStep}
                onUnlink={onUnlink}
                empty="Nothing leads here yet. Link a step into this one."
              />
            )}
            {data.kind === "condition" ? (
              <>
                <LinkList
                  title="If Yes, go to"
                  links={yes}
                  editable={editable}
                  onOpen={onOpenStep}
                  onUnlink={onUnlink}
                  empty="Nothing: those that answer Yes stop here."
                />
                <LinkList
                  title="If No, go to"
                  links={no}
                  editable={editable}
                  onOpen={onOpenStep}
                  onUnlink={onUnlink}
                  empty="Nothing: those that answer No stop here."
                />
              </>
            ) : (
              <LinkList
                title="Then"
                links={outgoing}
                editable={editable}
                onOpen={onOpenStep}
                onUnlink={onUnlink}
                empty={
                  data.kind === "start"
                    ? "Link the Start to the first step (its + on the right)."
                    : "Nothing: the way ends here."
                }
              />
            )}
          </div>

          {editable && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDelete}
                className="text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete step
              </Button>
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}

const RUN_LOOK: Record<FlowRunStatus, { label: string; tone: string }> = {
  running: { label: "Running", tone: "bg-brand-50 text-brand-700" },
  waiting: { label: "Waiting", tone: "bg-amber-50 text-amber-700" },
  done: { label: "Done", tone: "bg-emerald-50 text-emerald-700" },
  stopped: { label: "Stopped", tone: "bg-slate-100 text-slate-600" },
};

const MESSAGE_TONE = (status: string) =>
  ["sent", "delivered", "read"].includes(status)
    ? "text-emerald-700"
    : ["scheduled", "queued", "sending"].includes(status)
      ? "text-amber-700"
      : ["failed", "undelivered", "bounced"].includes(status)
        ? "text-red-700"
        : "text-slate-500";

/** A step of a run in words: "If / Else → Yes", "Send → sent", "Wait → until 16 Dec 10:00" */
const RESULT_TEXT: Record<string, string> = {
  started: "came in",
  yes: "Yes",
  no: "No",
  sent: "sent",
  scheduled: "held for the bulk window",
  skipped: "nothing sent",
  failed: "failed",
  repeat: "skipped",
  off: "skipped",
  waiting: "waiting",
  waited: "wait over",
  held: "waiting for the sending window",
  outside: "outside the sending window, not sent",
  limit: "daily limit reached, not sent",
  stopped: "stopped by a rule",
};

/** Where to open the one who went through a run (and the lead a counsellor's run is about) */
function RunLinks({ run }: { run: FlowRunDoc }) {
  const link = "inline-block font-medium text-brand-600 hover:underline";
  const { _id, kind, leadNo } = run.lead;
  return (
    <div className="flex flex-wrap gap-x-3">
      {_id && kind === "leads" && (
        <Link to={`/app/leads/${_id}`} className={link}>
          Open lead {leadNo}
        </Link>
      )}
      {_id && kind === "partners" && (
        <Link to={`/app/consultants/leads/${_id}`} className={link}>
          Open partner lead {leadNo}
        </Link>
      )}
      {run.aboutLead && (
        <Link to={`/app/leads/${run.aboutLead._id}`} className={link}>
          Open lead {run.aboutLead.leadNo}
        </Link>
      )}
    </div>
  );
}

function RunRow({ run }: { run: FlowRunDoc }) {
  const [open, setOpen] = useState(false);
  const look = RUN_LOOK[run.status] ?? RUN_LOOK.done;
  return (
    <li className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-800">
            {run.lead.name || run.lead.leadNo}
          </span>
          {run.aboutLead && (
            <span className="block truncate text-[11px] text-slate-500">
              About lead {run.aboutLead.name || run.aboutLead.leadNo}
            </span>
          )}
          <span className="block truncate text-slate-500">
            {run.eventLabel}
            {run.toStage
              ? ` · ${run.fromStage ? `${run.fromStage} → ` : ""}${run.toStage}`
              : ""}
            {run.isBranch ? " · branch" : ""}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
            look.tone,
          )}
        >
          {look.label}
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2">
          <p className="text-slate-500">
            {formatDateTime(run.createdAt)}
            {run.actor ? ` · by ${run.actor}` : ""}
            {run.status === "waiting" && run.dueAt
              ? ` · goes on ${formatDateTime(run.dueAt)}`
              : ""}
          </p>
          {run.stopReason && (
            <p className="text-slate-600">Stopped: {run.stopReason}</p>
          )}
          <ol className="space-y-0.5 border-l-2 border-slate-100 pl-2">
            {run.steps.map((s, i) => {
              const kind = s.type ? KIND_LOOK[s.type] : null;
              return (
                <li key={i} className="text-slate-600">
                  <span className="font-medium" style={{ color: kind?.color }}>
                    {kind?.label ?? "Deleted step"}
                  </span>{" "}
                  → {RESULT_TEXT[s.result] ?? s.result}
                  {s.note && s.result !== "started" ? (
                    <span className="text-slate-400"> · {s.note}</span>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {run.messages.map((m) => {
            const look =
              m.channel === "notification"
                ? NOTIFICATION_LOOK
                : CHANNEL_LOOK[m.channel];
            const Icon = look.icon;
            return (
              <p key={m._id} className="flex items-start gap-1.5">
                <Icon
                  className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", look.tint)}
                />
                <span className="min-w-0">
                  <span className="text-slate-700">
                    {m.template ?? look.label}
                  </span>{" "}
                  <span className={cn("font-medium", MESSAGE_TONE(m.status))}>
                    {m.status}
                  </span>
                  {m.status === "scheduled" && m.scheduledAt ? (
                    <span className="text-slate-500">
                      {" "}
                      for {formatDateTime(m.scheduledAt)}
                    </span>
                  ) : null}
                  {m.error ? (
                    <span className="block text-slate-500">{m.error}</span>
                  ) : null}
                </span>
              </p>
            );
          })}
          <RunLinks run={run} />
        </div>
      )}
    </li>
  );
}

/** The latest leads that went through the workflow (or one step), newest first; a row opens to show its way. */
export function RunsList({
  flowId,
  nodeId,
}: {
  flowId: string;
  nodeId?: string;
}) {
  const { data, isLoading } = useListFlowRunsQuery(
    { id: flowId, node: nodeId },
    { pollingInterval: 30000 },
  );
  const runs = useMemo(() => data?.data ?? [], [data]);
  if (isLoading) return <Skeleton className="h-20 w-full" />;
  if (!runs.length)
    return (
      <p className="text-xs text-slate-500">
        No leads yet. Leads show here as they{" "}
        {nodeId ? "pass this step" : "come into the workflow"}.
      </p>
    );
  return (
    <ul className="space-y-1.5">
      {runs.map((run) => (
        <RunRow key={run._id} run={run} />
      ))}
    </ul>
  );
}

/**
 * Start on "Lead details updated": which lead fields it watches. None ticked = any field; a change to a field it
 * does not watch brings nobody in. Custom lead fields come from Masters.
 */
function WatchedFields({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (fields: string[]) => void;
  error?: string;
}) {
  const { data } = useFlowOptionsQuery();
  const options = data?.data.leadUpdateFields ?? [];
  const toggle = (key: string, on: boolean) =>
    onChange(on ? [...value, key] : value.filter((k) => k !== key));
  return (
    <FormField
      label="Which fields"
      error={error}
      hint={
        value.length
          ? `Only a change to ${value.length === 1 ? "this field" : "one of these fields"} brings the lead in.`
          : "None ticked: a change to any field brings the lead in. A stage change has its own event."
      }
    >
      <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border border-slate-200 p-2">
        {options.length === 0 && (
          <p className="text-xs text-slate-500">Loading fields…</p>
        )}
        {options.map((f) => (
          <label
            key={f.value}
            className="flex items-center gap-2 text-xs text-slate-700"
          >
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-emerald-600"
              checked={value.includes(f.value)}
              onChange={(ev) => toggle(f.value, ev.target.checked)}
            />
            {f.label}
          </label>
        ))}
      </div>
      {value.length > 0 && (
        <button
          type="button"
          className="mt-1 text-[11px] font-medium text-brand-600 hover:underline"
          onClick={() => onChange([])}
        >
          Clear: watch any field
        </button>
      )}
    </FormField>
  );
}
