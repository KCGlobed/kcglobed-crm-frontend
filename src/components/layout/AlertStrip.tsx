import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Mail, RotateCcw } from "lucide-react";
import { useCurrentUser } from "../../app/hooks";
import { timeAgo } from "../../lib/utils";
import { useStripQuery, type StripRow } from "../../services/supportApi";
import { SupportEmailDrawer } from "../../pages/support/SupportEmailDrawer";
import { Modal } from "../ui/Modal";
import { Tabs } from "../ui/misc";

type StripTab = "reEnquiries" | "emails";

/**
 * The red strip under the top bar (like the Punch In strip, on every page): the signed-in person's re-enquired
 * leads and the mails from their leads that they have not opened yet, moving right to left. A click lists them;
 * a line leaves only when they open it — the lead for a re-enquiry, the mail for a mail.
 */
export function AlertStrip() {
  const user = useCurrentUser();
  if (!user) return null;
  return <Strip />;
}

function Strip() {
  const { data } = useStripQuery(undefined, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
  });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<StripTab>("reEnquiries");
  const [emailId, setEmailId] = useState<string | null>(null);
  const strip = data?.data;
  const total = strip?.total ?? 0;

  const lines = strip
    ? [
        ...strip.reEnquiries.rows.map((r) => ({ ...r, kind: "re" as const })),
        ...strip.emails.rows.map((r) => ({ ...r, kind: "mail" as const })),
      ]
    : [];
  // the longer the lines, the longer one round takes, so they always move at about the same speed
  const chars = lines.reduce((n, l) => n + l.text.length + 6, 0);
  const style = {
    "--strip-seconds": `${Math.max(18, Math.round(chars / 9))}s`,
  } as CSSProperties;

  const openList = () => {
    setTab(strip && strip.reEnquiries.count === 0 ? "emails" : "reEnquiries");
    setOpen(true);
  };

  return (
    <>
      {total > 0 && strip && (
        <button
          type="button"
          onClick={openList}
          className="group flex w-full items-center gap-3 border-b border-red-200 bg-red-50 px-3 py-1.5 text-left text-xs text-red-700 hover:bg-red-100"
          aria-label={`${strip.reEnquiries.count} re-enquired leads and ${strip.emails.count} lead emails not opened yet. Open the list.`}
        >
          <span className="flex shrink-0 items-center gap-2 font-semibold">
            {strip.reEnquiries.count > 0 && (
              <span className="flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 ring-1 ring-red-200">
                <RotateCcw className="h-3.5 w-3.5" /> {strip.reEnquiries.count}{" "}
                re-enquired
              </span>
            )}
            {strip.emails.count > 0 && (
              <span className="flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 ring-1 ring-red-200">
                <Mail className="h-3.5 w-3.5" /> {strip.emails.count} email
                {strip.emails.count === 1 ? "" : "s"}
              </span>
            )}
          </span>
          <span className="relative min-w-0 flex-1 overflow-hidden">
            <span
              className="flex w-max animate-strip-marquee whitespace-nowrap group-hover:[animation-play-state:paused]"
              style={style}
            >
              {[0, 1].map((copy) => (
                <span
                  key={copy}
                  className="flex shrink-0 items-center"
                  aria-hidden={copy === 1}
                >
                  {lines.map((l) => (
                    <span
                      key={`${copy}-${l._id}`}
                      className="flex items-center gap-1.5 pr-10"
                    >
                      {l.kind === "re" ? (
                        <RotateCcw className="h-3 w-3 shrink-0" />
                      ) : (
                        <Mail className="h-3 w-3 shrink-0" />
                      )}
                      {l.text}
                    </span>
                  ))}
                </span>
              ))}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5 font-semibold underline-offset-2 group-hover:underline">
            Open <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {strip && (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          size="lg"
          title="Needs your attention"
          description="Each line stays until you open it: the lead for a re-enquiry, the email for an email."
        >
          {/* the tab row scrolls sideways only: no stray vertical scrollbar beside two tabs */}
          <div className="[&_[role=tablist]]:overflow-y-hidden">
            <Tabs
              tabs={[
                {
                  key: "reEnquiries",
                  label: "Re-enquired leads",
                  count: strip.reEnquiries.count,
                },
                {
                  key: "emails",
                  label: "Email replies",
                  count: strip.emails.count,
                },
              ]}
              active={tab}
              onChange={(k) => setTab(k as StripTab)}
            />
          </div>
          <ul className="mt-2 divide-y divide-slate-100">
            {(tab === "reEnquiries"
              ? strip.reEnquiries
              : strip.emails
            ).rows.map((row) =>
              tab === "reEnquiries" ? (
                <ReEnquiryRow
                  key={row._id}
                  row={row}
                  onOpen={() => setOpen(false)}
                />
              ) : (
                <EmailRow
                  key={row._id}
                  row={row}
                  onOpen={() => {
                    setOpen(false);
                    setEmailId(row.emailId ?? null);
                  }}
                />
              ),
            )}
          </ul>
          {(tab === "reEnquiries" ? strip.reEnquiries : strip.emails).count ===
            0 && (
            <p className="py-8 text-center text-sm text-slate-500">
              Nothing left here.
            </p>
          )}
          {(tab === "reEnquiries" ? strip.reEnquiries : strip.emails).count >
            (tab === "reEnquiries" ? strip.reEnquiries : strip.emails).rows
              .length && (
            <p className="pt-2 text-center text-xs text-slate-500">
              Showing the latest 50 — open them to see the rest.
            </p>
          )}
        </Modal>
      )}

      <SupportEmailDrawer id={emailId} onClose={() => setEmailId(null)} />
    </>
  );
}

function LeadLabel({ row }: { row: StripRow }) {
  return (
    <span className="min-w-0">
      <span className="font-medium text-slate-800">{row.leadNo}</span>
      {row.name && <span className="text-slate-700"> · {row.name}</span>}
      {row.firmName && (
        <span className="text-slate-500"> · {row.firmName}</span>
      )}
      {row.stage && (
        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
          {row.stage}
        </span>
      )}
    </span>
  );
}

function ReEnquiryRow({ row, onOpen }: { row: StripRow; onOpen: () => void }) {
  return (
    <li>
      <Link
        to={`/app/leads/${row.leadId}`}
        onClick={onOpen}
        className="flex items-center gap-3 px-1 py-2.5 hover:bg-slate-50"
      >
        <RotateCcw className="h-4 w-4 shrink-0 text-red-600" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
          <LeadLabel row={row} />
          <span className="text-xs text-slate-500">
            Re-enquired via {row.source || "—"}
            {row.count ? ` · enquiry no. ${row.count + 1}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-xs text-slate-500">
          {timeAgo(row.at)}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
      </Link>
    </li>
  );
}

function EmailRow({ row, onOpen }: { row: StripRow; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-1 py-2.5 text-left hover:bg-slate-50"
      >
        <Mail className="h-4 w-4 shrink-0 text-red-600" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
          <LeadLabel row={row} />
          <span className="truncate text-xs text-slate-600">
            <span className="font-medium">{row.from}</span>{" "}
            {row.kind === "reply" ? "replied" : "emailed"}:{" "}
            {row.subject || "(no subject)"}
          </span>
        </span>
        <span className="shrink-0 text-xs text-slate-500">
          {timeAgo(row.at)}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
    </li>
  );
}
