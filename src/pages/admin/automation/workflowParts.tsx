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
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Filter,
  Link2,
  Plus,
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
import { useMasterBootstrapQuery } from "../../../services/mastersApi";
import {
  useFlowOptionsQuery,
  useListFlowRunsQuery,
  useListMessageTemplatesQuery,
  useMessagingOptionsQuery,
} from "../../../services/messagingApi";
import type {
  FilterCondition,
  FilterField,
  FlowAudience,
  FlowBranch,
  FlowChannel,
  FlowNodeType,
  FlowNotification,
  FlowRunDoc,
  FlowRunStatus,
  FlowSplitBranch,
  FlowStartTrigger,
} from "../../../types/models";
import { DltVariableFields } from "../../leads/DltVariableFields";
import { describeCondition } from "../messaging/automationText";
import { DELAY_UNITS } from "../messaging/automationTime";
import {
  addableFor,
  answerOf,
  AUDIENCE_EVENTS,
  AUDIENCE_LOOK,
  CHANNEL_LOOK,
  eventLabel,
  fieldLabel,
  FLOW_AUDIENCES,
  FLOW_CHANNELS,
  KIND_LOOK,
  NOTIFICATION_LOOK,
  linkBranch,
  linksIn,
  newBranchKey,
  outputsOf,
  SPLIT_MAX_BRANCHES,
  STAGE_AUDIENCES,
  startSummary,
  waitChangeLabel,
  waitLabel,
  waitMinutes,
  WorkflowContext,
  type LinkData,
  type Side,
  type StepData,
  type StepNode,
  type StepOutput,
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
/** How a link's answer looks: its label chip and the colour of the link */
const TONE_LOOK: Record<StepOutput["tone"], { chip: string; stroke: string }> = {
  removed: { chip: "border-red-300 bg-red-50 text-red-700", stroke: "#f87171" },
  branch: { chip: "border-cyan-300 bg-cyan-50 text-cyan-800", stroke: "#06b6d4" },
  else: { chip: "border-slate-300 bg-slate-50 text-slate-600", stroke: "#94a3b8" },
  moved: { chip: "border-violet-300 bg-violet-50 text-violet-700", stroke: "#8b5cf6" },
  still: { chip: "border-amber-300 bg-amber-50 text-amber-800", stroke: "#f59e0b" },
};
/** A Split branch's checks since the last message, in words */
const CHECK_TEXT = {
  sameStage: "stage didn’t change since the last message",
  noWork: "nobody worked on it since the last message",
};

/** A Split branch in a line: "Stage is Interested and City is Pune · the update changed Mobile or Email" */
const branchText = (b: FlowSplitBranch, fields: FilterField[]) =>
  [
    b.conditions.map((c) => describeCondition(c, fields)).join(" and "),
    b.changed.length
      ? `the update changed ${b.changed.map(fieldLabel).join(" or ")}`
      : "",
    b.sameStage ? CHECK_TEXT.sameStage : "",
    b.noWork ? CHECK_TEXT.noWork : "",
  ]
    .filter(Boolean)
    .join(" · ");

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
  const { onAddStep, onStartLink, audience } = useContext(WorkflowContext);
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
  // a Start only ever comes first: it can be added before a step, never after one (listed last, so it is not
  // picked by mistake)
  const kinds: FlowNodeType[] = before
    ? [...addableFor(audience), "start"]
    : addableFor(audience);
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
 * A link between two steps, with a × in its middle to remove it (for users who may edit). Out of a Split or a Wait
 * for stage change it carries the answer it follows: click it to switch (Branch 1 ⇄ Otherwise, Changed ⇄ No
 * change), or out of a bigger Split to pick the branch from a menu.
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
  const { editable, onRemoveLink, onSetBranch } = useContext(WorkflowContext);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [menu]);
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const branch = linkBranch(data);
  const outputs = (data as LinkData | undefined)?.outputs ?? [];
  const answer = branch ? answerOf(branch, outputs) : null;
  const stroke = selected
    ? { stroke: "var(--color-brand-500)" }
    : answer
      ? { stroke: TONE_LOOK[answer.tone].stroke }
      : {};
  // two answers: a click switches to the other one; more (a Split): a click opens the list
  const other =
    branch && outputs.length === 2
      ? outputs.find((o) => o.key !== branch)
      : undefined;
  const pick = () => {
    if (!branch) return;
    if (other) onSetBranch(id, other.key);
    else if (outputs.length) setMenu((v) => !v);
  };
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{ ...style, ...stroke }}
        interactionWidth={24}
      />
      {(editable || answer) && (
        <EdgeLabelRenderer>
          <div
            ref={ref}
            className="nodrag nopan absolute flex items-center gap-1"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
              zIndex: menu ? 20 : undefined,
            }}
          >
            {branch && answer && (
              <button
                type="button"
                disabled={!editable}
                aria-expanded={other ? undefined : menu}
                title={
                  editable
                    ? other
                      ? `Follows ${answer.label}: click to switch to ${other.label}`
                      : `Follows ${answer.label}: click to pick another branch`
                    : undefined
                }
                onClick={(e) => {
                  e.stopPropagation();
                  pick();
                }}
                className={cn(
                  "flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm",
                  TONE_LOOK[answer.tone].chip,
                  editable && "cursor-pointer hover:brightness-95",
                )}
              >
                {answer.label}
                {editable && !other && outputs.length > 0 && (
                  <ChevronDown className="h-2.5 w-2.5" />
                )}
              </button>
            )}
            {menu && (
              <div
                role="menu"
                className="absolute left-1/2 top-full z-20 mt-1 max-h-60 w-36 -translate-x-1/2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
              >
                {outputs.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={o.key === branch}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(false);
                      if (o.key !== branch) onSetBranch(id, o.key);
                    }}
                    className={cn(
                      "flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] hover:bg-slate-50",
                      o.key === branch
                        ? "font-semibold text-slate-900"
                        : "text-slate-600",
                    )}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: TONE_LOOK[o.tone].stroke }}
                    />
                    {o.label}
                  </button>
                ))}
              </div>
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

/** What a card says under its title: the Start's trigger, the Split's branches, the templates, the wait. */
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
  if (data.kind === "wait_change") {
    return (
      <div className="space-y-0.5">
        <p className="text-sm font-semibold text-slate-800">
          Until the stage changes
        </p>
        <p className="text-[11px] leading-4 text-slate-500">
          {waitChangeLabel(data)}
          {data.fromStageEntry && waitMinutes(data)
            ? ", counted from when it entered its stage"
            : ""}
        </p>
      </div>
    );
  }
  if (data.kind === "split") {
    const shown = data.branches.slice(0, 5);
    return (
      <div className="space-y-1">
        {shown.map((b, i) => (
          <p
            key={b.key}
            className="truncate rounded bg-cyan-50 px-1.5 py-0.5 text-[11px] text-cyan-900"
            title={branchText(b, fields)}
          >
            <span className="font-semibold">{i + 1}. </span>
            {branchText(b, fields) || (
              <span className="text-cyan-700/60">Add a condition</span>
            )}
          </p>
        ))}
        {data.branches.length > shown.length && (
          <p className="text-[11px] text-slate-500">
            +{data.branches.length - shown.length} more
          </p>
        )}
        <p className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
          Otherwise
        </p>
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
  const went = s.branches ?? {};
  const parts =
    data.kind === "split"
      ? [
          ...data.branches.map((b, i) => `${went[b.key] ?? 0} → ${i + 1}`),
          `${went.else ?? 0} → otherwise`,
        ]
      : data.kind === "wait_change"
        ? [
            `${went.moved ?? 0} changed`,
            `${went.still ?? 0} no change`,
            s.waiting ? `${s.waiting} waiting now` : null,
          ]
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
  /** out of a Split or a Wait for stage change: the answer the link follows */
  branch: FlowBranch | null;
  /** that answer as its step names it ("Branch 2", "Otherwise", "Changed") */
  answer: Pick<StepOutput, "label" | "tone"> | null;
}

/** "Comes from" / "Leads to" of the step panel: the linked steps, each with Open and Remove. */
function LinkList({
  title,
  links,
  editable,
  onOpen,
  onUnlink,
  empty,
  single = false,
}: {
  title: string;
  links: LinkItem[];
  editable: boolean;
  onOpen: (id: string) => void;
  onUnlink: (edgeId: string) => void;
  empty: string;
  /** one answer's links: only one may be there */
  single?: boolean;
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
              {l.answer ? (
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-1.5 text-[10px] font-bold",
                    TONE_LOOK[l.answer.tone].chip,
                  )}
                >
                  {l.answer.label}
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
      {single && links.length > 1 && (
        <p className="text-[11px] font-medium text-red-600">
          {ONE_LINK_PER_ANSWER}
        </p>
      )}
    </div>
  );
}

/** As the server says it when an answer has two links */
const ONE_LINK_PER_ANSWER =
  "Each answer links to one step only: to do two things, link them one after the other. Remove one of these links.";

/** The panel's "go to" title and empty text for each answer of a step */
function outputText(
  kind: FlowNodeType,
  o: StepOutput,
  noun: string,
): { title: string; empty: string } {
  if (kind === "wait_change")
    return o.key === "moved"
      ? {
          title: "If the stage or sub-stage changes, go to",
          empty: `Nothing: a ${noun} whose stage changes stops here.`,
        }
      : {
          title: "If time is up with no change, go to",
          empty: `Nothing: a ${noun} with no change stops here.`,
        };
  return {
    title: o.key === "else" ? "Otherwise, go to" : `${o.label}, go to`,
    empty: `Nothing: ${o.key === "else" ? "those that match no branch" : "those that match it"} stop here.`,
  };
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
        className="grid grid-cols-2 gap-1.5"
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
        {data.trigger === "event" &&
          data.conditions.length > 0 &&
          (data.events.includes("stage_changed") ||
            data.events.includes("lead_updated") ||
            data.events.includes("partner_stage_changed")) && (
            <p className="rounded-md bg-sky-50 px-2.5 py-1.5 text-[11px] leading-4 text-sky-800">
              On a stage change{audience === "leads" ? " or a details update" : ""},
              these conditions check the {noun} as it was <b>before</b> the
              change (e.g. Stage is Untouched = it was Untouched). The Split
              steps after the Start check it as it is <b>after</b> the change.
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

/** Split → a branch's "only when the update changed": lead fields picked one by one (any of them counts) */
function ChangedFields({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  const { data } = useFlowOptionsQuery();
  const options = data?.data.leadUpdateFields ?? [];
  const label = (key: string) =>
    options.find((f) => f.value === key)?.label ?? fieldLabel(key);
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-slate-600">
        Only when the “details updated” change was to
        {value.length ? " one of:" : " (optional):"}
      </p>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((key) => (
            <span
              key={key}
              className="flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-[11px] text-slate-700 ring-1 ring-slate-200"
            >
              {label(key)}
              <button
                type="button"
                aria-label={`Remove ${label(key)}`}
                onClick={() => onChange(value.filter((k) => k !== key))}
                className="rounded text-slate-400 hover:text-red-600"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <SearchSelect
        ariaLabel="Add a lead field"
        placeholder="Add a field…"
        searchPlaceholder="Search lead fields…"
        invalid={!!error}
        options={options
          .filter((f) => !value.includes(f.value))
          .map((f) => ({ value: f.value, label: f.label }))}
        value=""
        onChange={(key) => key && onChange([...value, key])}
      />
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
    </div>
  );
}

/** A stage with its sub-stages, as the branch helper offers them */
type StageChoice = { _id: string; name: string; subStages: { _id: string; name: string }[] };

/**
 * A partner lead's stages from its filter fields: the Stage options, each with the Sub-stage options named
 * "<stage> › <sub-stage>" (the Partner Leads filter's own list, so no Channel Partner permission is needed).
 */
function partnerStages(fields: FilterField[]): StageChoice[] {
  const stages = fields.find((f) => f.key === "stage")?.options ?? [];
  const subs = fields.find((f) => f.key === "subStage")?.options ?? [];
  return stages.map((s) => ({
    _id: s.value,
    name: s.label,
    subStages: subs
      .filter((x) => x.label.startsWith(`${s.label} › `))
      .map((x) => ({ _id: x.value, name: x.label.slice(s.label.length + 3) })),
  }));
}

/**
 * Split → "Add a branch per sub-stage": a stage's sub-stages (or the stage, when it has none), or every stage, each
 * becomes a branch of its own, for a template per stage or sub-stage. Student or partner lead stages, by audience.
 */
function BranchHelper({
  branches,
  onAdd,
  audience,
  fields,
}: {
  branches: FlowSplitBranch[];
  onAdd: (conditions: FilterCondition[][]) => string;
  audience: FlowAudience;
  fields: FilterField[];
}) {
  const { data } = useMasterBootstrapQuery(undefined, { skip: audience !== "leads" });
  const [note, setNote] = useState("");
  const stages: StageChoice[] =
    audience === "leads"
      ? (data?.data.stages ?? [])
          .filter((s) => s.isActive)
          .map((s) => ({
            _id: s._id,
            name: s.name,
            subStages: (s.subStages ?? []).filter((x) => x.isActive),
          }))
      : partnerStages(fields);
  const ALL = "__every_stage";
  // a branch that asks exactly this already: not added twice
  const asked = new Set(
    branches
      .filter((b) => b.conditions.length === 1 && !b.changed.length && !b.sameStage && !b.noWork)
      .map((b) => `${b.conditions[0].field}:${String(b.conditions[0].value)}`),
  );
  const pick = (value: string) => {
    if (!value) return;
    const wanted: FilterCondition[] =
      value === ALL
        ? stages.map((s) => ({ field: "stage", op: "is", value: s._id }))
        : (() => {
            const subs = stages.find((s) => s._id === value)?.subStages ?? [];
            return subs.length
              ? subs.map((x) => ({ field: "subStage", op: "is", value: x._id }))
              : [{ field: "stage", op: "is", value }];
          })();
    const fresh = wanted.filter(
      (c) => !asked.has(`${c.field}:${String(c.value)}`),
    );
    setNote(fresh.length ? onAdd(fresh.map((c) => [c])) : "Those branches are already there.");
  };
  return (
    <div className="space-y-1 rounded-lg bg-cyan-50/60 p-2.5">
      <p className="text-[11px] font-medium text-cyan-900">
        Add a branch per sub-stage
      </p>
      <SearchSelect
        ariaLabel="Add a branch per sub-stage"
        placeholder="Pick a stage…"
        searchPlaceholder="Search stages…"
        options={[
          { value: ALL, label: "Every stage (a branch each)" },
          ...stages.map((s) => {
            const subs = s.subStages;
            return {
              value: s._id,
              label: s.name,
              hint: subs.length
                ? `${subs.length} sub-stage branch${subs.length === 1 ? "" : "es"}: ${subs.map((x) => x.name).join(", ")}`
                : "one branch: no sub-stages",
            };
          }),
        ]}
        value=""
        onChange={pick}
      />
      {note && <p className="text-[11px] text-cyan-900">{note}</p>}
    </div>
  );
}

/** Split: its branches in order (the first the lead matches wins), Otherwise for the rest */
function SplitSettings({
  data,
  fields,
  errors,
  onChange,
  onEditBranch,
  watchesUpdates,
  audience,
}: {
  data: StepData;
  fields: FilterField[];
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
  onEditBranch: (key: string) => void;
  /** a Start of this workflow listens to "details updated": a branch may ask which field the update changed */
  watchesUpdates: boolean;
  audience: FlowAudience;
}) {
  const branches = data.branches;
  const noun = AUDIENCE_LOOK[audience].noun;
  // the checks since the last message need a stage and work on the person: student and partner leads
  const checks = STAGE_AUDIENCES.includes(audience);
  const set = (next: FlowSplitBranch[]) => onChange({ branches: next });
  const patch = (key: string, change: Partial<FlowSplitBranch>) =>
    set(branches.map((x) => (x.key === key ? { ...x, ...change } : x)));
  const move = (j: number, by: -1 | 1) => {
    const next = [...branches];
    [next[j], next[j + by]] = [next[j + by], next[j]];
    set(next);
  };
  /** new branches, one per list of conditions, as many as fit; says what it did */
  const addBranches = (lists: FilterCondition[][]): string => {
    const next = [...branches];
    let added = 0;
    for (const conditions of lists) {
      const key = newBranchKey(next);
      if (!key) break;
      next.push({ key, conditions, changed: [], sameStage: false, noWork: false });
      added++;
    }
    set(next);
    const left = lists.length - added;
    return left
      ? `${added} added; ${left} more did not fit (a Split holds at most ${SPLIT_MAX_BRANCHES} branches).`
      : `${added} branch${added === 1 ? "" : "es"} added.`;
  };
  const full = branches.length >= SPLIT_MAX_BRANCHES;
  const iconButton =
    "rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-4 text-slate-500">
        Each {noun} goes down the <b>first</b> branch it matches, from the top;
        one that matches none goes down <b>Otherwise</b> (one branch +
        Otherwise = if / else). It checks the {noun} as it is now, after the
        change that brought it here.
      </p>
      <ol className="space-y-2">
        {branches.map((b, j) => {
          const problem =
            errors[`branches.${j}.conditions`] ?? errors[`branches.${j}.key`];
          return (
            <li
              key={b.key}
              className={cn(
                "space-y-1.5 rounded-lg border bg-white p-2.5",
                problem ? "border-red-300" : "border-slate-200",
              )}
            >
              <div className="flex items-center gap-1">
                <span className="rounded-full border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-800">
                  Branch {j + 1}
                </span>
                <span className="ml-auto flex items-center gap-0.5">
                  <button
                    type="button"
                    className={iconButton}
                    disabled={j === 0}
                    onClick={() => move(j, -1)}
                    aria-label={`Move branch ${j + 1} up`}
                    title="Move up: checked earlier"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    disabled={j === branches.length - 1}
                    onClick={() => move(j, 1)}
                    aria-label={`Move branch ${j + 1} down`}
                    title="Move down: checked later"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className={cn(iconButton, "hover:bg-red-50 hover:text-red-600")}
                    disabled={branches.length === 1}
                    onClick={() => set(branches.filter((x) => x.key !== b.key))}
                    aria-label={`Remove branch ${j + 1}`}
                    title={
                      branches.length === 1
                        ? "A Split keeps at least one branch"
                        : "Remove this branch and its link"
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
              {b.conditions.length ? (
                <div className="flex flex-wrap gap-1">
                  {b.conditions.map((c, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-cyan-50 px-2 py-0.5 text-xs text-cyan-900 ring-1 ring-cyan-200"
                    >
                      {describeCondition(c, fields)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {b.changed.length || b.sameStage || b.noWork
                    ? `Any ${noun} (the checks below decide).`
                    : "No condition yet."}
                </p>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onEditBranch(b.key)}
              >
                <Filter className="h-3.5 w-3.5" />{" "}
                {b.conditions.length ? "Change conditions" : "Add conditions"}
              </Button>
              {audience === "leads" &&
                (watchesUpdates || b.changed.length > 0) && (
                  <ChangedFields
                    value={b.changed}
                    onChange={(changed) => patch(b.key, { changed })}
                    error={errors[`branches.${j}.changed`]}
                  />
                )}
              {checks && (
                <div className="space-y-1 rounded-md bg-slate-50 px-2 py-1.5">
                  <p className="text-[11px] text-slate-600">
                    And since its last message in this workflow (optional):
                  </p>
                  <label className="flex items-start gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-3.5 w-3.5 accent-cyan-600"
                      checked={!!b.sameStage}
                      onChange={(e) => patch(b.key, { sameStage: e.target.checked })}
                    />
                    its stage and sub-stage didn’t change
                  </label>
                  <label className="flex items-start gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-3.5 w-3.5 accent-cyan-600"
                      checked={!!b.noWork}
                      onChange={(e) => patch(b.key, { noWork: e.target.checked })}
                    />
                    nobody worked on it (a call, a note, a stage change, an edit)
                  </label>
                </div>
              )}
              {problem && (
                <p className="text-[11px] font-medium text-red-600">
                  {problem}
                </p>
              )}
            </li>
          );
        })}
        <li className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
          <span className="font-semibold">Otherwise</span>: those that match no
          branch
        </li>
      </ol>
      {errors.branches && (
        <p className="text-[11px] font-medium text-red-600">
          {errors.branches}
        </p>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={full}
        title={full ? `At most ${SPLIT_MAX_BRANCHES} branches` : undefined}
        onClick={() => addBranches([[]])}
      >
        <Plus className="h-3.5 w-3.5" /> Add a branch
      </Button>
      {STAGE_AUDIENCES.includes(audience) && (
        <BranchHelper
          branches={branches}
          onAdd={addBranches}
          audience={audience}
          fields={fields}
        />
      )}
      <p className="text-[11px] leading-4 text-slate-500">
        Link each branch to its own step (a Send with that stage’s templates):
        click the label on a link to pick its branch. A branch with no link =
        those {noun}s stop here.
      </p>
    </div>
  );
}

/** Wait for stage change: how long at most, and from when */
function WaitChangeSettings({
  data,
  errors,
  onChange,
}: {
  data: StepData;
  errors: Record<string, string>;
  onChange: (patch: Partial<StepData>) => void;
}) {
  // on while the box is being retyped (an empty box is 0 minutes, which would mean no limit)
  const [limited, setLimited] = useState(() => waitMinutes(data) > 0);
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-4 text-slate-500">
        The lead waits here until its stage or sub-stage changes, then goes
        down <b className="text-violet-700">Changed</b> (link it to a Split that
        sends the new stage’s templates). If time is up first, it goes down{" "}
        <b className="text-amber-700">No change</b> (link it to your nurturing
        message).
      </p>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <Switch
          checked={limited}
          onChange={(on) => {
            setLimited(on);
            onChange(on ? { amount: 2, unit: 1440 } : { amount: 0 });
          }}
          label="Time limit"
        />{" "}
        {limited ? "Time limit" : "No time limit: only a stage change moves it on"}
      </label>
      {limited && (
        <div className="space-y-2">
          {!waitMinutes(data) && (
            <p className="text-[11px] font-medium text-amber-700">
              Enter how long, or switch the time limit off: as it is, there is
              no limit.
            </p>
          )}
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              aria-label="How long at most"
              value={data.amount || ""}
              onChange={(e) => onChange({ amount: Number(e.target.value) })}
              className="w-24"
            />
            <select
              aria-label="Unit"
              value={data.unit}
              onChange={(e) => onChange({ unit: Number(e.target.value) })}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              {DELAY_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <div
            className="space-y-1.5"
            role="radiogroup"
            aria-label="Count the time from"
          >
            <p className="text-xs font-medium text-slate-700">
              Count the time from
            </p>
            {(
              [
                [
                  false,
                  "When the lead reaches this step",
                  "A lead that has sat in its stage for a while still gets the whole time.",
                ],
                [
                  true,
                  "When the lead entered its current stage",
                  "Or this workflow’s last message to it, if later. A lead already longer in its stage moves on at once: use it with a Run now Start to reach old leads.",
                ],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={String(value)}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs",
                  data.fromStageEntry === value
                    ? "border-violet-400 bg-violet-50/60"
                    : "border-slate-200 hover:border-slate-300",
                )}
              >
                <input
                  type="radio"
                  className="mt-0.5 accent-violet-600"
                  checked={data.fromStageEntry === value}
                  onChange={() => onChange({ fromStageEntry: value })}
                />
                <span>
                  <span className="block font-medium text-slate-800">
                    {label}
                  </span>
                  <span className="block text-slate-500">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {errors.delayMinutes && (
        <p className="text-[11px] font-medium text-red-600">
          {errors.delayMinutes}
        </p>
      )}
      <p className="text-[11px] leading-4 text-slate-500">
        To send nurturing again every so often, link No change → Send → back to
        this step. Each time a lead reaches this step after a stage change, its
        time starts over.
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
  onEditBranch,
  watchesUpdates,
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
  /** Split: edit one branch's conditions */
  onEditBranch: (key: string) => void;
  /** a Start of this workflow listens to "details updated" */
  watchesUpdates: boolean;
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
  // a step whose links follow an answer lists them per answer; links following none of them need fixing
  const outputs = outputsOf(data);
  const stray = outputs.length
    ? outgoing.filter((l) => !outputs.some((o) => o.key === l.branch))
    : [];
  const noun = AUDIENCE_LOOK[audience].noun;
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
            {data.kind === "split" && (
              <>
                <p className={heading}>Branches</p>
                <SplitSettings
                  data={data}
                  fields={fields}
                  errors={errors}
                  onChange={onChange}
                  onEditBranch={onEditBranch}
                  watchesUpdates={watchesUpdates}
                  audience={audience}
                />
              </>
            )}
            {data.kind === "wait_change" && (
              <>
                <p className={heading}>Wait for stage change</p>
                <WaitChangeSettings
                  data={data}
                  errors={errors}
                  onChange={onChange}
                />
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
            {outputs.length ? (
              <>
                {outputs.map((o) => {
                  const text = outputText(data.kind, o, noun);
                  return (
                    <LinkList
                      key={o.key}
                      title={text.title}
                      links={outgoing.filter((l) => l.branch === o.key)}
                      editable={editable}
                      onOpen={onOpenStep}
                      onUnlink={onUnlink}
                      empty={text.empty}
                      single
                    />
                  );
                })}
                {stray.length > 0 && (
                  <div className="space-y-1">
                    <LinkList
                      title="Links to fix"
                      links={stray}
                      editable={editable}
                      onOpen={onOpenStep}
                      onUnlink={onUnlink}
                      empty=""
                    />
                    <p className="text-[11px] font-medium text-red-600">
                      These follow no answer of this step (a removed branch):
                      pick one on the link, or remove it.
                    </p>
                  </div>
                )}
                {errors.links && (
                  <p className="text-[11px] font-medium text-red-600">
                    {errors.links}
                  </p>
                )}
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

/** A step of a run in words: "Split → Branch 2", "Send → sent", "Wait → until 16 Dec 10:00" */
const RESULT_TEXT: Record<string, string> = {
  started: "came in",
  else: "Otherwise",
  moved: "Changed",
  still: "No change (time up)",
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
              // a Split's answer: its note names it ("Branch 2", "Otherwise")
              const branch = /^b\d+$/.test(s.result) || s.result === "else";
              return (
                <li key={i} className="text-slate-600">
                  <span className="font-medium" style={{ color: kind?.color }}>
                    {kind?.label ?? "Deleted step"}
                  </span>{" "}
                  →{" "}
                  {branch
                    ? s.note || (RESULT_TEXT[s.result] ?? s.result)
                    : (RESULT_TEXT[s.result] ?? s.result)}
                  {s.note && s.result !== "started" && !branch ? (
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
