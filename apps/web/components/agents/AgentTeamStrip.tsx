"use client";

import { ADMIN, AGENTS, agentStatus, STATUS_LABEL, type AgentStatus } from "@/lib/agents";
import { fa, isOptionalStep, type AgentKey, type Project, type StepKey } from "@/lib/data";
import AgentAvatar from "./AgentAvatar";

const PILL: Record<AgentStatus, string> = {
  working: "bg-cyan-400/15 text-cyan-200 ring-cyan-400/40",
  waiting: "bg-amber-400/15 text-amber-200 ring-amber-400/40",
  done: "bg-emerald-400/15 text-emerald-200 ring-emerald-400/40",
  ready: "bg-violet-400/15 text-violet-200 ring-violet-400/40",
  locked: "bg-white/5 text-slate-500 ring-white/10",
};

/** The agent team as a hand-off pipeline: admin → Kaveh → … → Mahsa, then the optional post-delivery agents. Fits the width on desktop. */
export default function AgentTeamStrip({
  project,
  running,
  liveLine,
  selected,
  onSelect,
}: {
  project: Project;
  running: AgentKey | null;
  liveLine: string;
  selected: StepKey;
  onSelect: (s: StepKey) => void;
}) {
  const core = AGENTS.filter((a) => !isOptionalStep(a.step));
  const extra = AGENTS.filter((a) => isOptionalStep(a.step));

  const card = (agent: (typeof AGENTS)[number], n: number) => {
    const status = agentStatus(project, agent, running);
    const isSelected = selected === agent.step;
    const bubble = status === "working" ? liveLine : status === "waiting" ? "کارم آماده است؛ بررسی و تأیید کن." : "";
    return (
      <button
        onClick={() => status !== "locked" && onSelect(agent.step)}
        disabled={status === "locked"}
        title={`${agent.name} · ${agent.role}`}
        className={`relative flex w-full min-w-0 flex-col items-center rounded-3xl border px-2 py-3.5 text-center transition-all duration-300 ${
          isSelected ? "bg-white/[0.07]" : "bg-[#0d1328]/70 hover:bg-white/[0.04]"
        } ${status === "locked" ? "cursor-not-allowed" : ""}`}
        style={{
          borderColor: isSelected ? `${agent.color}99` : "rgba(255,255,255,0.08)",
          boxShadow: isSelected || status === "working" ? `0 20px 50px -25px ${agent.color}` : undefined,
        }}
      >
        {bubble && (
          <span
            className="absolute -top-14 left-1/2 z-10 w-48 -translate-x-1/2 rounded-2xl px-3 py-2 text-[11px] leading-5 text-white shadow-xl animate-rise"
            style={{ backgroundColor: `${agent.from}`, boxShadow: `0 10px 30px -10px ${agent.color}` }}
          >
            {bubble}
            <span className="absolute -bottom-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45" style={{ backgroundColor: agent.from }} />
          </span>
        )}
        <span className="absolute top-2 right-3 text-[10px] font-bold text-slate-500">{fa(n)}</span>
        <AgentAvatar persona={agent} size={isSelected ? 54 : 44} status={status} />
        <p className="mt-2.5 max-w-full truncate text-sm font-extrabold text-white">{agent.name}</p>
        {isSelected && <p className="mt-0.5 max-w-full truncate text-[11px] leading-5 text-slate-400">{agent.role}</p>}
        <span className={`mt-2 max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${PILL[status]}`}>
          {STATUS_LABEL[status]}
        </span>
      </button>
    );
  };

  /** Selected agent gets more room; the others shrink to avatar + name + status. */
  const slot = (agent: (typeof AGENTS)[number]) =>
    `flex min-w-[74px] snap-start items-center transition-all duration-300 ${selected === agent.step ? "flex-[1.7] min-w-[150px]" : "flex-1"}`;

  return (
    <div className="track-scroll -mx-4 snap-x overflow-x-auto px-4 pt-16 pb-4">
      <ol className="flex w-full min-w-max items-stretch xl:min-w-0">
        <li className="flex shrink-0 snap-start items-center">
          <div className="flex w-[84px] flex-col items-center rounded-3xl border border-amber-400/25 bg-amber-500/[0.06] px-2 py-3.5 text-center" title={ADMIN.role}>
            <AgentAvatar persona={ADMIN} size={44} human />
            <p className="mt-2.5 text-sm font-extrabold text-white">{ADMIN.name}</p>
            <p className="mt-0.5 text-[10px] leading-4 text-amber-200/80">مدیر محصول</p>
          </div>
          <Connector active={!!running} color={ADMIN.color} />
        </li>

        {core.map((agent, i) => (
          <li key={agent.key} className={slot(agent)}>
            {card(agent, i + 1)}
            {i < core.length - 1 && <Connector active={agentStatus(project, agent, running) === "done"} color={agent.color} />}
          </li>
        ))}

        {extra.length > 0 && (
          <li
            className="flex items-center transition-all duration-300"
            style={{ flexGrow: extra.length + (extra.some((a) => a.step === selected) ? 0.7 : 0), flexBasis: 0 }}
          >
            <Connector active={!!project.report} color={core[core.length - 1].color} faint />
            <div className="relative flex min-w-0 flex-1 items-stretch gap-2 self-stretch rounded-[28px] border border-dashed border-white/15 p-1.5">
              <span className="absolute -top-2.5 right-4 bg-[#070b19] px-2 text-[10px] font-semibold text-slate-400">اختیاری · بعد از تحویل</span>
              {extra.map((agent, i) => (
                <div key={agent.key} className={slot(agent)}>
                  {card(agent, core.length + i + 1)}
                </div>
              ))}
            </div>
          </li>
        )}
      </ol>
    </div>
  );
}

function Connector({ active, color, faint }: { active: boolean; color: string; faint?: boolean }) {
  return (
    <svg width="16" height="12" viewBox="0 0 40 12" preserveAspectRatio="none" className={`mx-0.5 shrink-0 ${faint ? "opacity-60" : ""}`} aria-hidden>
      <line
        x1="38"
        y1="6"
        x2="2"
        y2="6"
        stroke={active ? color : "rgba(255,255,255,0.15)"}
        strokeWidth="2"
        strokeDasharray="4 5"
        className={active ? "animate-dash" : ""}
      />
      <circle cx="2" cy="6" r="2.5" fill={active ? color : "rgba(255,255,255,0.2)"} />
    </svg>
  );
}
