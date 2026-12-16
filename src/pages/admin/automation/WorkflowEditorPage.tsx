import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  ConnectionMode,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  ChevronDown,
  Info,
  ListChecks,
  Link2,
  Play,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "../../../app/hooks";
import { Button } from "../../../components/ui/Button";
import {
  ConfirmDialog,
  EmptyState,
  Skeleton,
} from "../../../components/ui/feedback";
import { FormField, Input, Switch } from "../../../components/ui/fields";
import { can } from "../../../constants/permissions";
import { cn, parseApiError } from "../../../lib/utils";
import { useCpFilterFieldsQuery } from "../../../services/consultantsApi";
import { useFilterFieldsQuery } from "../../../services/leadsApi";
import {
  useFlowOptionsQuery,
  useGetFlowQuery,
  useListMessageTemplatesQuery,
  useRunFlowNowMutation,
  useUpdateFlowMutation,
} from "../../../services/messagingApi";
import type {
  FlowAudience,
  FlowBody,
  FlowBranch,
  FlowChannel,
  FlowDoc,
  FlowNodeBody,
  FlowNodeDoc,
  FlowNodeType,
  MessageTemplate,
} from "../../../types/models";
import { LeadFilterPanel } from "../../leads/LeadFilterPanel";
import { joinDelay, splitDelay } from "../messaging/automationTime";
import { describeCondition } from "../messaging/automationText";
import {
  LinkEdge,
  RunsList,
  StepCard,
  StepPanel,
  type LinkItem,
} from "./workflowParts";
import { RulesPanel } from "./workflowSchedule";
import {
  ADDABLE,
  AUDIENCE_EVENTS,
  AUDIENCE_LOOK,
  blankData,
  clampPanelWidth,
  facingHandles,
  FLOW_CHANNELS,
  KIND_LOOK,
  linkBranch,
  linksIn,
  nextBranch,
  PANEL_DEFAULT,
  PANEL_WIDTH_KEY,
  placeBeside,
  plusLink,
  startSummary,
  rulesOf,
  rulesSummary,
  waitLabel,
  WorkflowContext,
  type Side,
  type StepData,
  type StepNode,
} from "./workflowShared";

const NODE_TYPES = { step: StepCard };
const EDGE_TYPES = { link: LinkEdge };
const EDGE_DEFAULTS = {
  type: "link",
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
  style: { strokeWidth: 2 },
};
const BACK = "/app/admin/automation?view=workflows";

const toStep = (n: FlowNodeDoc): StepNode => {
  const blank = blankData(n.type);
  const { amount, unit } =
    n.type !== "wait"
      ? { amount: blank.amount, unit: blank.unit }
      : n.atTime // "N days, then at HH:MM": the delay is whole days
        ? { amount: Math.round(n.delayMinutes / 1440), unit: 1440 }
        : splitDelay(n.delayMinutes);
  return {
    id: n._id,
    type: "step",
    position: n.position ?? { x: 0, y: 0 },
    data: {
      ...blank,
      id: n._id,
      trigger: n.trigger ?? "event",
      events: n.events ?? [],
      fields: n.fields ?? [],
      schedule: n.schedule ?? blank.schedule,
      nextRunAt: n.nextRunAt ?? null,
      conditions: n.conditions ?? [],
      sameStage: !!n.sameStage,
      noWork: !!n.noWork,
      sms: {
        template: n.sms.template?._id ?? "",
        variables: n.sms.variables ?? [],
      },
      whatsapp: {
        template: n.whatsapp.template?._id ?? "",
        variables: n.whatsapp.variables ?? [],
      },
      email: { template: n.email.template?._id ?? "" },
      notification: {
        title: n.notification?.title ?? "",
        text: n.notification?.text ?? "",
      },
      amount,
      unit,
      atTime: n.atTime ?? "",
      isActive: n.isActive,
      stats: n.stats,
    },
  };
};
const toEdges = (flow: FlowDoc): Edge[] =>
  flow.edges.map((e) => ({
    id: e._id,
    source: e.source,
    target: e.target,
    data: { branch: e.branch ?? null },
    ...EDGE_DEFAULTS,
  }));
/** a link made on the canvas; the handles (side names) say which sides of the two cards it joins */
const newLink = (
  link: {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  },
  branch: FlowBranch | null,
): Edge => ({
  id: `link-${link.source}-${link.target}`,
  ...link,
  data: { branch },
  ...EDGE_DEFAULTS,
});
/** The answer a new link out of `source` gets: Yes / No out of an If / Else, none out of any other step */
const branchFor = (
  sourceKind: FlowNodeType | undefined,
  source: string,
  edges: Edge[],
): FlowBranch | null =>
  sourceKind === "condition"
    ? nextBranch(
        edges.filter((e) => e.source === source).map((e) => linkBranch(e.data)),
      )
    : null;

/** A new step of `kind` at `position`, selected so its side panel opens */
const blankStep = (
  key: string,
  kind: FlowNodeType,
  position: { x: number; y: number },
  audience: FlowAudience,
): StepNode => ({
  id: key,
  type: "step",
  position,
  selected: true,
  data: blankData(kind, audience),
});

/** One step as the server takes it: only the fields its kind uses */
function toBody(n: StepNode, audience: FlowAudience): FlowNodeBody {
  const d = n.data;
  const base = {
    ...(d.id ? { _id: d.id } : {}),
    key: n.id,
    type: d.kind,
    isActive: d.kind === "send" ? d.isActive : true,
    position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
  };
  if (d.kind === "start")
    return {
      ...base,
      trigger: d.trigger,
      events: d.events,
      fields: d.events.includes("lead_updated") ? d.fields : [],
      schedule: d.trigger === "schedule" ? d.schedule : null,
      conditions: d.conditions,
    };
  if (d.kind === "condition")
    return {
      ...base,
      conditions: d.conditions,
      sameStage: d.sameStage,
      noWork: d.noWork,
    };
  if (d.kind === "wait")
    return d.atTime
      ? { ...base, delayMinutes: joinDelay(d.amount, 1440), atTime: d.atTime }
      : { ...base, delayMinutes: joinDelay(d.amount, d.unit) };
  return {
    ...base,
    sms: { template: d.sms.template || null, variables: d.sms.variables },
    whatsapp: {
      template: d.whatsapp.template || null,
      variables: d.whatsapp.variables,
    },
    email: { template: d.email.template || null },
    ...(audience === "counsellors"
      ? {
          notification: {
            title: d.notification.title.trim(),
            text: d.notification.text.trim(),
          },
        }
      : {}),
  };
}

/** A step emptied of what belonged to the old audience: its events, conditions and templates */
function forAudience(d: StepData, audience: FlowAudience): StepData {
  const blank = blankData(d.kind, audience);
  if (d.kind === "start")
    return {
      ...d,
      conditions: [],
      events: d.events.filter((e) => AUDIENCE_EVENTS[audience].includes(e))
        .length
        ? d.events
        : blank.events,
    };
  if (d.kind === "condition")
    return { ...d, conditions: [], sameStage: false, noWork: false };
  if (d.kind === "send")
    return {
      ...d,
      sms: blank.sms,
      whatsapp: blank.whatsapp,
      email: blank.email,
      notification: blank.notification,
    };
  return d;
}

/** The top bar's "Add step": a step of any kind, Start included, not linked to anything yet */
function AddStepMenu({ onPick }: { onPick: (kind: FlowNodeType) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Plus className="h-3.5 w-3.5" /> Add step{" "}
        <ChevronDown className="h-3 w-3" />
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1.5 w-64 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
        >
          {(["start", ...ADDABLE] as FlowNodeType[]).map((kind) => {
            const look = KIND_LOOK[kind];
            const Icon = look.icon;
            return (
              <button
                key={kind}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onPick(kind);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-brand-50 hover:text-brand-700"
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
  );
}

/** Automation → Workflows → one workflow: /app/admin/automation/workflows/<id> */
export default function WorkflowEditorPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, isLoading } = useGetFlowQuery(id, { skip: !id });
  if (isLoading) return <Skeleton className="h-[70vh] w-full" />;
  if (!data) {
    return (
      <EmptyState
        title="Workflow not found"
        action={
          <Button variant="outline" onClick={() => navigate(BACK)}>
            Back to automations
          </Button>
        }
      />
    );
  }
  return (
    <ReactFlowProvider>
      <Editor key={data.data._id} flow={data.data} />
    </ReactFlowProvider>
  );
}

/**
 * The canvas: a Start (which leads come in, and when), then If / Else, Send and Wait steps linked in any shape.
 * Drag a card to move it, drag from one of its dots to another card's dot, or use a + on its side, to link them;
 * a link out of an If / Else is its Yes or its No. Select a link or card and press Delete to remove it. Nothing is
 * stored until Save.
 */
function Editor({ flow }: { flow: FlowDoc }) {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const editable = can(user, "automation", "edit");
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [update, { isLoading: saving }] = useUpdateFlowMutation();
  const [runNow, { isLoading: running }] = useRunFlowNowMutation();
  const [audience, setAudience] = useState<FlowAudience>(
    flow.audience ?? "leads",
  );
  const { data: meta } = useFilterFieldsQuery(undefined, {
    skip: audience !== "leads",
  });
  const { data: partnerMeta } = useCpFilterFieldsQuery(undefined, {
    skip: audience !== "partners",
  });
  const { data: flowOptions } = useFlowOptionsQuery(undefined, {
    skip: audience !== "counsellors",
  });
  const { data: sms } = useListMessageTemplatesQuery({
    channel: "sms",
    active: true,
    useFor: "leads",
  });
  const { data: whatsapp } = useListMessageTemplatesQuery({
    channel: "whatsapp",
    active: true,
    useFor: "leads",
  });
  const { data: email } = useListMessageTemplatesQuery({
    channel: "email",
    active: true,
    useFor: "leads",
  });

  const [nodes, setNodes] = useState<StepNode[]>(() => flow.nodes.map(toStep));
  const [edges, setEdges] = useState<Edge[]>(() => toEdges(flow));
  const [name, setName] = useState(flow.name);
  const [description, setDescription] = useState(flow.description ?? "");
  const [active, setActive] = useState(flow.isActive);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>(
    {},
  );
  const [filtering, setFiltering] = useState(false);
  // the workflow's Rules (window, dates, limits, stop if), edited in the side panel
  const [rules, setRules] = useState(() => rulesOf(flow.rules));
  const [rulesOpen, setRulesOpen] = useState(false);
  const [ruleErrors, setRuleErrors] = useState<Record<string, string>>({});

  // the side panel's width: drag its left edge (or focus it and use ← →), double-click for the default size
  const [panelWidth, setPanelWidth] = useState(() =>
    clampPanelWidth(
      Number(localStorage.getItem(PANEL_WIDTH_KEY)) || PANEL_DEFAULT,
      window.innerWidth,
    ),
  );
  const [resizing, setResizing] = useState(false);
  useEffect(
    () => localStorage.setItem(PANEL_WIDTH_KEY, String(panelWidth)),
    [panelWidth],
  );
  useEffect(() => {
    const fit = () =>
      setPanelWidth((w) => clampPanelWidth(w, window.innerWidth));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const startResize = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panelWidth;
    // the panel is on the right: dragging its edge left makes it wider
    const move = (ev: PointerEvent) =>
      setPanelWidth(
        clampPanelWidth(startWidth + (startX - ev.clientX), window.innerWidth),
      );
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      setResizing(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    setResizing(true);
  };
  /** after + → Connect: the step the link starts at (or, from the left +, ends at) until another step is clicked */
  const [linking, setLinking] = useState<{ from: string; side: Side } | null>(
    null,
  );

  // + → a kind: a new step of that kind on that side of `from`, linked to it, its panel open
  const onAddStep = useCallback(
    (from: string, side: Side, kind: FlowNodeType) => {
      const origin = nodes.find((n) => n.id === from);
      if (!origin) return;
      const key = `new-${Date.now()}`;
      const position = placeBeside(
        origin.position,
        side,
        nodes.map((n) => n.position),
      );
      setNodes((ns) => [
        ...ns.map((n) => ({ ...n, selected: false })),
        blankStep(key, kind, position, audience),
      ]);
      // the link leaves `from` from the + that was clicked (the left + links the new step into `from`)
      const link = plusLink(origin, side, { id: key, position });
      const sourceKind = link.source === key ? kind : origin.data.kind;
      setEdges((es) =>
        origin.data.kind === "start" && linksIn(side)
          ? es
          : [...es, newLink(link, branchFor(sourceKind, link.source, es))],
      );
      setSelected(key);
      setDirty(true);
    },
    [nodes, audience],
  );
  const onStartLink = useCallback(
    (from: string, side: Side) => setLinking({ from, side }),
    [],
  );
  // the × on a link, or Remove in the step panel: drops the link, both steps stay
  const onRemoveLink = useCallback((edgeId: string) => {
    setEdges((es) => es.filter((e) => e.id !== edgeId));
    setDirty(true);
  }, []);
  // Yes ⇄ No on a link out of an If / Else
  const onFlipBranch = useCallback((edgeId: string) => {
    setEdges((es) =>
      es.map((e) =>
        e.id === edgeId
          ? {
              ...e,
              data: { branch: linkBranch(e.data) === "yes" ? "no" : "yes" },
            }
          : e,
      ),
    );
    setDirty(true);
  }, []);
  // the bin on a card, Delete step in the panel, or Delete selected: the steps go, and every link touching them
  const deleteSteps = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    setNodes((ns) => ns.filter((n) => !gone.has(n.id)));
    setEdges((es) =>
      es.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
    );
    setSelected((s) => (s && gone.has(s) ? null : s));
    setLinking((l) => (l && gone.has(l.from) ? null : l));
    setDirty(true);
  }, []);
  /**
   * Steps waiting for "Delete?" to be answered. From a button the dialog deletes them itself; from the Delete key
   * React Flow deletes them and only waits for the answer (`answer`).
   */
  const [confirming, setConfirming] = useState<{
    ids: string[];
    answer?: (ok: boolean) => void;
  } | null>(null);
  const ask = useCallback(
    (next: { ids: string[]; answer?: (ok: boolean) => void }) => {
      // a new question drops one still open (the Delete key pressed twice): its steps stay
      setConfirming((open) => {
        open?.answer?.(false);
        return next;
      });
    },
    [],
  );
  const askDelete = useCallback(
    (ids: string[]) => {
      if (ids.length) ask({ ids });
    },
    [ask],
  );
  const onDeleteStep = useCallback(
    (id: string) => askDelete([id]),
    [askDelete],
  );
  const answerDelete = (ok: boolean) => {
    if (!confirming) return;
    if (confirming.answer) confirming.answer(ok);
    else if (ok) deleteSteps(confirming.ids);
    setConfirming(null);
  };

  // Ctrl+A (⌘A) on the canvas selects every step, so they can be moved or deleted together
  useEffect(() => {
    if (!editable) return;
    const selectAll = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "a") return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]'))
        return;
      e.preventDefault();
      setNodes((ns) => ns.map((n) => ({ ...n, selected: true })));
    };
    window.addEventListener("keydown", selectAll);
    return () => window.removeEventListener("keydown", selectAll);
  }, [editable]);

  /** a link the canvas may make: not into a Start, one per pair of steps */
  const linkProblem = (source: string, target: string, es: Edge[]) => {
    if (source === target) return "A step cannot link to itself";
    if (nodes.find((n) => n.id === target)?.data.kind === "start")
      return "Nothing links into a Start: it is where leads come in";
    if (es.some((e) => e.source === source && e.target === target))
      return "These steps are already linked";
    return null;
  };

  /** links the step being linked with the one clicked; the left + makes the clicked step the earlier one */
  const finishLink = (picked: string) => {
    if (!linking) return;
    const { from, side } = linking;
    setLinking(null);
    const origin = nodes.find((n) => n.id === from);
    const other = nodes.find((n) => n.id === picked);
    if (picked === from || !origin || !other) return;
    // the link leaves `from` from the + that was clicked and meets the picked step on its side facing `from`
    const link = plusLink(origin, side, other);
    const problem = linkProblem(link.source, link.target, edges);
    if (problem) {
      toast.info(problem);
      return;
    }
    const sourceKind = nodes.find((n) => n.id === link.source)?.data.kind;
    setEdges((es) => [
      ...es,
      newLink(link, branchFor(sourceKind, link.source, es)),
    ]);
    setDirty(true);
  };

  // Esc cancels picking a step to link
  useEffect(() => {
    if (!linking) return;
    const cancel = (e: KeyboardEvent) => e.key === "Escape" && setLinking(null);
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [linking]);

  const fields = useMemo(
    () =>
      (audience === "partners"
        ? partnerMeta?.data.fields
        : audience === "counsellors"
          ? flowOptions?.data.staffFields
          : meta?.data.fields) ?? [],
    [audience, meta, partnerMeta, flowOptions],
  );
  // the Start's "who is it for": the events, conditions and templates of the old audience go
  const changeAudience = (next: FlowAudience) => {
    const used = nodes.some(
      (n) =>
        n.data.conditions.length ||
        n.data.sms.template ||
        n.data.whatsapp.template ||
        n.data.email.template ||
        n.data.notification.title,
    );
    if (
      used &&
      !window.confirm(
        `Switch this workflow to ${AUDIENCE_LOOK[next].label}? The conditions and templates of its steps are cleared, since they belong to ${AUDIENCE_LOOK[audience].label}.`,
      )
    )
      return;
    setAudience(next);
    setNodes((ns) =>
      ns.map((n) => ({ ...n, data: forAudience(n.data, next) })),
    );
    setErrors({});
    touch();
  };
  const lookups = useMemo(() => {
    const map = (list?: MessageTemplate[]) =>
      new Map((list ?? []).map((t) => [t._id, t]));
    return {
      audience,
      templates: {
        sms: map(sms?.data),
        whatsapp: map(whatsapp?.data),
        email: map(email?.data),
      } as Record<FlowChannel, Map<string, MessageTemplate>>,
      fields,
      errors,
      editable,
      gapHours: rules.gapHours,
      linkingFrom: linking?.from ?? null,
      onAddStep,
      onStartLink,
      onRemoveLink,
      onFlipBranch,
      onDeleteStep,
    };
  }, [
    audience,
    sms,
    whatsapp,
    email,
    fields,
    errors,
    editable,
    rules.gapHours,
    linking,
    onAddStep,
    onStartLink,
    onRemoveLink,
    onFlipBranch,
    onDeleteStep,
  ]);

  // leaving with unsaved changes: the browser asks first
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = () => setDirty(true);
  const onNodesChange = useCallback((changes: NodeChange<StepNode>[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns));
    if (changes.some((c) => c.type === "position" || c.type === "remove"))
      setDirty(true);
    const removed = changes.filter((c) => c.type === "remove").map((c) => c.id);
    if (removed.length)
      setSelected((s) => (s && removed.includes(s) ? null : s));
  }, []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges((es) => applyEdgeChanges(changes, es));
    if (changes.some((c) => c.type === "remove")) setDirty(true);
  }, []);
  const onConnect = (c: Connection) => {
    const problem = linkProblem(c.source, c.target, edges);
    if (problem) {
      if (c.source !== c.target) toast.info(problem);
      return;
    }
    const sourceKind = nodes.find((n) => n.id === c.source)?.data.kind;
    setEdges((es) =>
      addEdge(newLink(c, branchFor(sourceKind, c.source, es)), es),
    );
    setDirty(true);
  };

  // links that don't say which sides they join (saved ones: the server keeps only the two steps) are drawn
  // between the sides of the two cards that face each other, and follow the cards as they are dragged
  const shownEdges = useMemo(() => {
    const at = new Map(nodes.map((n) => [n.id, n]));
    return edges.map((e) => {
      if (e.sourceHandle && e.targetHandle) return e;
      const source = at.get(e.source);
      const target = at.get(e.target);
      return source && target
        ? { ...e, ...facingHandles(source.position, target.position) }
        : e;
    });
  }, [nodes, edges]);

  const patchNode = (key: string, patch: Partial<StepData>) => {
    setNodes((ns) =>
      ns.map((n) =>
        n.id === key ? { ...n, data: { ...n.data, ...patch } } : n,
      ),
    );
    setErrors((e) => (e[key] ? { ...e, [key]: {} } : e));
    touch();
  };

  const addStep = (kind: FlowNodeType) => {
    const key = `new-${Date.now()}`;
    const centre = screenToFlowPosition({
      x: window.innerWidth / 2 - 200,
      y: window.innerHeight / 2,
    });
    const last = nodes[nodes.length - 1];
    const position = last
      ? placeBeside(
          last.position,
          kind === "start" ? "left" : "right",
          nodes.map((n) => n.position),
        )
      : centre;
    setNodes((ns) => [
      ...ns.map((n) => ({ ...n, selected: false })),
      blankStep(key, kind, position, audience),
    ]);
    setSelected(key);
    touch();
    // bring the new card into view
    setTimeout(() => fitView({ padding: 0.3, maxZoom: 1, duration: 300 }), 50);
  };

  const body = (isActive: boolean): FlowBody => ({
    name: name.trim(),
    description: description.trim() || null,
    isActive,
    audience,
    rules,
    nodes: nodes.map((n) => toBody(n, audience)),
    edges: edges.map((e) => ({
      source: e.source,
      target: e.target,
      branch: linkBranch(e.data),
    })),
  });

  const save = async (isActive = active) => {
    const order = nodes.map((n) => n.id);
    const selectedIndex = selected ? order.indexOf(selected) : -1;
    try {
      const res = await update({ id: flow._id, body: body(isActive) }).unwrap();
      const saved = res.data;
      setNodes(
        saved.nodes
          .map(toStep)
          .map((n, i) => ({ ...n, selected: i === selectedIndex })),
      );
      // the server doesn't keep the sides a link joins: carry them over to the saved links (steps keep their order,
      // so a canvas key maps to the saved id at the same index), else every link would jump to the facing sides
      const savedId = new Map(
        order.map((key, i) => [key, saved.nodes[i]?._id]),
      );
      const sides = new Map(
        edges
          .filter((e) => e.sourceHandle && e.targetHandle)
          .map((e) => [`${savedId.get(e.source)}>${savedId.get(e.target)}`, e]),
      );
      setEdges(
        toEdges(saved).map((e) => {
          const was = sides.get(`${e.source}>${e.target}`);
          return was
            ? {
                ...e,
                sourceHandle: was.sourceHandle,
                targetHandle: was.targetHandle,
              }
            : e;
        }),
      );
      setActive(saved.isActive);
      setRules(rulesOf(saved.rules));
      setRuleErrors({});
      setSelected(
        selectedIndex >= 0 ? (saved.nodes[selectedIndex]?._id ?? null) : null,
      );
      setErrors({});
      setDirty(false);
      toast.success(
        isActive !== flow.isActive && isActive !== active
          ? isActive
            ? "Workflow saved and switched on"
            : "Workflow saved and switched off"
          : "Workflow saved",
      );
    } catch (err) {
      const parsed = parseApiError(err);
      // "nodes.2.sms.variables.0" → the step's key → { "sms.variables.0": … }
      const perStep: Record<string, Record<string, string>> = {};
      const other: string[] = [];
      const inRules: Record<string, string> = {};
      Object.entries(parsed.errors).forEach(([k, v]) => {
        if (k.startsWith("rules.")) {
          inRules[k] = v;
          other.push(`Rules: ${v}`);
          return;
        }
        const m = /^nodes\.(\d+)\.?(.*)$/.exec(k);
        const key = m ? order[Number(m[1])] : undefined;
        if (key) perStep[key] = { ...perStep[key], [m![2] || "step"]: v };
        else other.push(k === "name" ? `Name: ${v}` : v);
      });
      setErrors(perStep);
      setRuleErrors(inRules);
      if (Object.keys(inRules).length) {
        setSelected(null);
        setRulesOpen(true);
      }
      const first = Object.keys(perStep)[0];
      if (first && !selected && !Object.keys(inRules).length)
        setSelected(first);
      const count = Object.keys(perStep).length;
      toast.error(
        count
          ? `${count} step${count === 1 ? " needs" : "s need"} attention — ${Object.values(perStep[first])[0]}`
          : (other[0] ?? parsed.message),
      );
    }
  };

  const toggleActive = (next: boolean) => {
    if (!editable) return;
    void save(next);
  };

  // Run now: a saved, switched-on workflow with a "When I press Run now" Start
  const manualStart = nodes.some(
    (n) => n.data.kind === "start" && n.data.trigger === "manual" && n.data.id,
  );
  const runBlocked = !active
    ? "Switch the workflow on first"
    : dirty
      ? "Save your changes first"
      : null;
  const startRun = async () => {
    try {
      const res = await runNow(flow._id).unwrap();
      toast.success(
        res.message ||
          `Workflow started for up to ${res.data.leads} ${AUDIENCE_LOOK[audience].noun}(s)`,
      );
    } catch (err) {
      toast.error(parseApiError(err).message);
    }
  };

  const goBack = () => {
    if (
      dirty &&
      !window.confirm(
        "Leave without saving? Your changes to this workflow will be lost.",
      )
    )
      return;
    navigate(BACK);
  };

  // several steps selected (Ctrl + click, Shift + drag a box, Ctrl+A): moved together, deleted together
  const picked = nodes.filter((n) => n.selected);
  const many = picked.length > 1;
  const deletePicked = () => askDelete(picked.map((n) => n.id));
  const clearPicked = () => {
    setNodes((ns) =>
      ns.map((n) => (n.selected ? { ...n, selected: false } : n)),
    );
    setSelected(null);
  };
  const current = many ? undefined : nodes.find((n) => n.id === selected);
  /** A step in a line: "Send: DAY 1 - 24 HOURS A", "Wait: 1 day", "If / Else: Gender is Male" */
  const stepName = (key: string) => {
    const d = nodes.find((x) => x.id === key)?.data;
    if (!d) return "A step";
    const label = KIND_LOOK[d.kind].label;
    if (d.kind === "start") return `${label}: ${startSummary(d, audience)}`;
    if (d.kind === "wait") return `${label}: ${waitLabel(d)}`;
    if (d.kind === "condition")
      return d.conditions[0]
        ? `${label}: ${describeCondition(d.conditions[0], fields)}${d.conditions.length > 1 ? " …" : ""}`
        : label;
    const names = [
      audience === "counsellors" && d.notification.title
        ? d.notification.title
        : null,
      ...FLOW_CHANNELS.map((c) =>
        d[c].template
          ? (lookups.templates[c].get(d[c].template)?.name ?? c)
          : null,
      ),
    ].filter(Boolean);
    return names.length ? `${label}: ${names.join(", ")}` : label;
  };
  const linkItem = (e: Edge, other: string): LinkItem => ({
    edgeId: e.id,
    id: other,
    label: stepName(other),
    branch: linkBranch(e.data),
  });
  const incoming = current
    ? edges
        .filter((e) => e.target === current.id)
        .map((e) => linkItem(e, e.source))
    : [];
  const outgoing = current
    ? edges
        .filter((e) => e.source === current.id)
        .map((e) => linkItem(e, e.target))
    : [];
  // Open on a linked step: that step alone is selected, its panel opens, and the canvas moves to it
  const openStep = (id: string) => {
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
    setSelected(id);
    setTimeout(
      () =>
        fitView({ nodes: [{ id }], maxZoom: 1, padding: 0.6, duration: 300 }),
      0,
    );
  };

  return (
    <WorkflowContext.Provider value={lookups}>
      <div className="flex h-[calc(100vh-8rem)] min-h-[32rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* top bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <Button variant="ghost" size="sm" onClick={goBack}>
            <ArrowLeft className="h-3.5 w-3.5" /> Automations
          </Button>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              touch();
            }}
            disabled={!editable}
            maxLength={150}
            aria-label="Workflow name"
            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-slate-800 hover:border-slate-200 focus:border-brand-400 focus:outline-none sm:max-w-sm"
          />
          {dirty && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
              Unsaved changes
            </span>
          )}
          <div className="ml-auto flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <Switch
                checked={active}
                onChange={toggleActive}
                loading={saving}
                disabled={!editable}
                label={active ? "Workflow on" : "Workflow off"}
              />
              {active ? "On" : "Off"}
            </label>
            {editable && manualStart && (
              <Button
                size="sm"
                variant="outline"
                onClick={startRun}
                loading={running}
                disabled={!!runBlocked}
                title={
                  runBlocked ?? "Send every live lead through the workflow now"
                }
              >
                <Play className="h-3.5 w-3.5" /> Run now
              </Button>
            )}
            <Button
              size="sm"
              variant={rulesOpen && !current ? "secondary" : "outline"}
              onClick={() => {
                setNodes((ns) => ns.map((n) => ({ ...n, selected: false })));
                setSelected(null);
                setRulesOpen(true);
              }}
              title="Sending window, active dates, limits, stop if"
            >
              <ListChecks className="h-3.5 w-3.5" /> Rules
              {Object.keys(ruleErrors).length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
              )}
            </Button>
            {editable && (
              <>
                <AddStepMenu onPick={addStep} />
                <Button
                  size="sm"
                  onClick={() => save()}
                  loading={saving}
                  disabled={!dirty && !Object.keys(errors).length}
                >
                  <Save className="h-3.5 w-3.5" /> Save
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* canvas */}
          <div className="relative min-w-0 flex-1 bg-slate-50">
            <ReactFlow<StepNode, Edge>
              nodes={nodes}
              edges={shownEdges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              connectionMode={ConnectionMode.Loose}
              onNodesChange={editable ? onNodesChange : undefined}
              onEdgesChange={editable ? onEdgesChange : undefined}
              onConnect={editable ? onConnect : undefined}
              onNodeClick={(_, n) =>
                linking ? finishLink(n.id) : setSelected(n.id)
              }
              onPaneClick={() =>
                linking ? setLinking(null) : setSelected(null)
              }
              onSelectionChange={({ nodes: chosen }) => {
                // a box that picks exactly one step opens it, like a click
                if (chosen.length === 1 && !linking) setSelected(chosen[0].id);
              }}
              nodesDraggable={editable}
              nodesConnectable={editable}
              elementsSelectable
              // Ctrl (⌘) + click adds a step to the selection; Shift + drag on the canvas draws a selection box
              multiSelectionKeyCode={["Control", "Meta"]}
              selectionKeyCode={editable ? "Shift" : null}
              selectionMode={SelectionMode.Partial}
              deleteKeyCode={editable ? ["Backspace", "Delete"] : null}
              // the Delete key on steps asks first (a link alone goes straight away)
              onBeforeDelete={({ nodes: going }) =>
                going.length
                  ? new Promise<boolean>((answer) =>
                      ask({ ids: going.map((n) => n.id), answer }),
                    )
                  : Promise.resolve(true)
              }
              isValidConnection={(c) => c.source !== c.target}
              fitView
              fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
              minZoom={0.2}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
            </ReactFlow>
            {linking && (
              <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
                <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-brand-200 bg-white py-1.5 pl-3 pr-1.5 text-xs text-slate-700 shadow-md">
                  <Link2 className="h-3.5 w-3.5 text-brand-600" />
                  {linksIn(linking.side) ? (
                    <span>
                      Click the step that should lead into{" "}
                      <b>{stepName(linking.from)}</b>
                    </span>
                  ) : (
                    <span>
                      Click the step <b>{stepName(linking.from)}</b> should lead
                      to
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setLinking(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {many && editable && !linking && (
              <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
                <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-200 bg-white py-1 pl-3 pr-1 text-xs text-slate-700 shadow-md">
                  <span className="mr-1 font-medium">
                    {picked.length} steps selected
                  </span>
                  <span className="mr-1 hidden text-slate-400 lg:inline">
                    · drag any of them to move all
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600"
                    onClick={deletePicked}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={clearPicked}>
                    Clear
                  </Button>
                </div>
              </div>
            )}
            {nodes.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="pointer-events-auto max-w-sm rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
                  <p className="text-sm font-semibold text-slate-800">
                    Start with a Start
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    A Start decides which leads come in and when: a new lead, a
                    stage change, a schedule, or Run now. Then add If / Else,
                    Send and Wait steps from its +.
                  </p>
                  {editable && (
                    <Button
                      size="sm"
                      className="mt-3"
                      onClick={() => addStep("start")}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add a Start
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* side panel: the selected step, or the workflow and its latest leads */}
          <aside
            className="relative hidden shrink-0 border-l border-slate-200 bg-white md:block"
            style={{ width: panelWidth }}
          >
            {/* the resize grip on the panel's left edge */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the side panel"
              aria-valuenow={panelWidth}
              tabIndex={0}
              title="Drag to resize · double-click for the default size"
              onPointerDown={startResize}
              onDoubleClick={() =>
                setPanelWidth(clampPanelWidth(PANEL_DEFAULT, window.innerWidth))
              }
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                setPanelWidth((w) =>
                  clampPanelWidth(
                    w + (e.key === "ArrowLeft" ? 24 : -24),
                    window.innerWidth,
                  ),
                );
              }}
              className="group absolute inset-y-0 -left-1.5 z-20 flex w-3 cursor-col-resize justify-center focus:outline-none"
            >
              <span
                className={cn(
                  "h-full w-0.5 transition-colors group-hover:bg-brand-400 group-focus-visible:bg-brand-500",
                  resizing && "bg-brand-500",
                )}
              />
              <span
                className={cn(
                  "absolute top-1/2 flex h-8 w-1.5 -translate-y-1/2 items-center justify-center rounded-full border border-slate-300 bg-white shadow-sm transition-colors group-hover:border-brand-400",
                  resizing && "border-brand-500",
                )}
              />
            </div>
            {many ? (
              <div className="flex h-full flex-col">
                <div className="border-b border-slate-200 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">
                    {picked.length} steps selected
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Drag any of them to move them together. Ctrl + click a step
                    to add or drop it.
                  </p>
                </div>
                <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3">
                  {picked.map((n) => (
                    <li
                      key={n.id}
                      className="flex items-center gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {stepName(n.id)}
                      </span>
                      <button
                        type="button"
                        className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200 hover:text-slate-700"
                        onClick={() =>
                          setNodes((ns) =>
                            ns.map((x) =>
                              x.id === n.id ? { ...x, selected: false } : x,
                            ),
                          )
                        }
                      >
                        Unselect
                      </button>
                    </li>
                  ))}
                </ul>
                {editable && (
                  <div className="flex gap-2 border-t border-slate-200 px-4 py-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-600"
                      onClick={deletePicked}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete {picked.length}{" "}
                      steps
                    </Button>
                    <Button size="sm" variant="ghost" onClick={clearPicked}>
                      Clear selection
                    </Button>
                  </div>
                )}
              </div>
            ) : current ? (
              <StepPanel
                key={current.id}
                node={current}
                fields={fields}
                incoming={incoming}
                outgoing={outgoing}
                errors={errors[current.id] ?? {}}
                editable={editable}
                onChange={(patch) => patchNode(current.id, patch)}
                onDelete={() => askDelete([current.id])}
                onUnlink={onRemoveLink}
                onOpenStep={openStep}
                onClose={() => setSelected(null)}
                onEditConditions={() => setFiltering(true)}
                flowId={flow._id}
                audience={audience}
                onAudience={changeAudience}
              />
            ) : rulesOpen ? (
              <RulesPanel
                rules={rules}
                onChange={(next) => {
                  setRules(next);
                  touch();
                }}
                errors={ruleErrors}
                audience={audience}
                editable={editable}
                onClose={() => setRulesOpen(false)}
              />
            ) : (
              <div className="flex h-full flex-col">
                <div className="space-y-4 border-b border-slate-200 px-4 py-4">
                  <FormField
                    label="Description"
                    hint="Optional — what this workflow is for"
                  >
                    <Input
                      value={description}
                      maxLength={500}
                      disabled={!editable}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        touch();
                      }}
                    />
                  </FormField>
                  <div className="flex gap-2 rounded-lg bg-brand-50/60 p-3 text-xs leading-5 text-slate-600">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                    <div className="space-y-1">
                      <p>
                        For <b>{AUDIENCE_LOOK[audience].label}</b> (change it on
                        the Start). <b>Start</b> picks when they come in.{" "}
                        <b>If / Else</b> sends each down its Yes or No link on
                        any condition of their list. <b>Send</b> messages them,{" "}
                        <b>Wait</b> pauses.
                      </p>
                      <p>
                        Each is in a workflow once at a time: coming in again
                        restarts it. A Send step reaches each at most once in{" "}
                        {rules.gapHours
                          ? `${rules.gapHours} hours`
                          : "any time (no gap set)"}
                        .
                      </p>
                      <p>
                        Opted-out channels are skipped, and promotional SMS wait
                        for the bulk-send window.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5 border-b border-slate-200 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Rules
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => setRulesOpen(true)}
                    >
                      {editable ? "Edit rules" : "View rules"}
                    </Button>
                  </div>
                  {rulesSummary(rules).length ? (
                    <ul className="space-y-0.5 text-xs text-slate-600">
                      {rulesSummary(rules).map((line) => (
                        <li key={line}>· {line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-500">
                      None set: messages go any time, every time it starts.
                    </p>
                  )}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Recent leads
                  </p>
                  <RunsList flowId={flow._id} />
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
      {/* while the panel is resized: keep the resize cursor everywhere and stop the canvas and text reacting */}
      {resizing && (
        <div className="fixed inset-0 z-[70] cursor-col-resize select-none" />
      )}
      <ConfirmDialog
        open={!!confirming}
        onClose={() => answerDelete(false)}
        onConfirm={() => answerDelete(true)}
        danger
        title={
          confirming && confirming.ids.length > 1
            ? `Delete ${confirming.ids.length} steps?`
            : "Delete this step?"
        }
        message={
          confirming
            ? `${
                confirming.ids.length > 1
                  ? `These ${confirming.ids.length} steps and all their links will be removed`
                  : `"${stepName(confirming.ids[0])}" and its links will be removed`
              } from the workflow. Nothing is stored until you Save, so leaving without saving brings ${confirming.ids.length > 1 ? "them" : "it"} back.`
            : ""
        }
        confirmLabel={
          confirming && confirming.ids.length > 1
            ? `Delete ${confirming.ids.length} steps`
            : "Delete step"
        }
      />
      {filtering && current && (
        <LeadFilterPanel
          open
          title={`If the ${AUDIENCE_LOOK[audience].noun}…`}
          onClose={() => setFiltering(false)}
          fields={fields}
          value={current.data.conditions}
          onApply={(next) => patchNode(current.id, { conditions: next })}
        />
      )}
    </WorkflowContext.Provider>
  );
}
