"use client";

import { useCallback, useEffect, useState } from "react";
import { LogOut, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { useHost } from "@/app/components/organizer/shell";
import { Field, input, panel, problem, shortTime, useRun } from "@/app/components/organizer/ui";
import { ActivityList } from "@/app/components/organizer/updates";
import { PageHeader } from "@/app/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HashLoader } from "@/components/ui/hash-loader";
import { clearHostToken, errorField, hostApi, type Activity, type HostMember, type HostRole } from "@/lib/organizer-api";
import { cn } from "@/lib/utils";

const ROLES: [HostRole, string, string][] = [
  ["owner", "Owner", "Everything, also the team and the organization details."],
  ["manager", "Manager", "Tournaments, entries, results, prizes and messages."],
  ["referee", "Referee", "Check-in, rooms and match results."],
];

export default function TeamPage() {
  const router = useRouter();
  const { me, can } = useHost();
  const [team, setTeam] = useState<HostMember[] | null>(null);
  const [log, setLog] = useState<Activity[]>([]);
  const [form, setForm] = useState({ email: "", name: "", role: "referee" as HostRole });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [members, activity] = await Promise.all([hostApi<HostMember[]>("/team"), hostApi<Activity[]>("/activity")]);
    setTeam(members);
    setLog(activity);
  }, []);
  useEffect(() => { load().catch((cause) => setErrors({ form: problem(cause) })); }, [load]);
  const { run, busy } = useRun(load);
  const owner = can("owner") && me.organizer.status !== "suspended";

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    let failed: unknown;
    setErrors({});
    await run("add", async () => {
      try { await hostApi("/team", "POST", form); } catch (cause) { failed = cause; }
    });
    if (failed) setErrors({ [errorField(failed) || "email"]: problem(failed) });
    else setForm({ email: "", name: "", role: "referee" });
  };

  if (!team) return <div className="py-16 text-center">{errors.form ? <p role="alert" className="text-[13px] text-red-300">{errors.form}</p> : <HashLoader label="Loading team…" />}</div>;
  return (
    <>
      <PageHeader title="Team" count={team.length} description="Everyone signs in with their own email, so you see who did what." />
      {owner && (
        <form onSubmit={add} className={`${panel} grid items-start gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]`}>
          <Field id="m-email" label="Email" error={errors.email}>{(p) => <input {...p} type="email" className={input} maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
          <Field id="m-name" label="Name" error={errors.name}>{(p) => <input {...p} className={input} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field id="m-role" label="Role" error={errors.role}>{(p) => <select {...p} className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as HostRole })}>{ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>
          <Button type="submit" className="sm:mt-5" disabled={!!busy || !form.email.trim()}><Plus />Invite</Button>
          <p className="text-xs text-muted-foreground sm:col-span-4">{ROLES.find(([id]) => id === form.role)![2]}</p>
        </form>
      )}
      <ul className="divide-y divide-border rounded-xl border border-border">
        {team.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1 break-words">
              <span className="block text-[13px] font-semibold">{m.name || m.email}{m.id === me.member.id && <span className="font-normal text-muted-foreground"> (you)</span>}</span>
              <span className="text-xs text-muted-foreground">{m.name ? `${m.email} · ` : ""}{m.last_login_at ? `last here ${shortTime(m.last_login_at)}` : "has not signed in yet"}</span>
            </span>
            {owner ? <select aria-label={`Role of ${m.name || m.email}`} className={cn(input, "w-32")} value={m.role} disabled={!!busy}
              onChange={(e) => run(`role-${m.id}`, () => hostApi(`/team/${m.id}`, "PATCH", { role: e.target.value }), "Role changed")}>{ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              : <Badge variant="neutral">{ROLES.find(([id]) => id === m.role)?.[1]}</Badge>}
            {owner && m.id !== me.member.id && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${m.name || m.email}`} disabled={!!busy}
              onClick={async () => { if (await confirmDialog(`Remove ${m.name || m.email}? They are signed out at once.`)) void run(`rm-${m.id}`, () => hostApi(`/team/${m.id}`, "DELETE"), "Removed"); }}><X /></Button>}
          </li>
        ))}
      </ul>
      <div className="flex justify-end">
        <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={async () => {
          if (!(await confirmDialog("Sign out on every phone and computer where you are signed in?"))) return;
          if (await run("out", () => hostApi("/auth/sign-out-everywhere", "POST"))) { clearHostToken(); router.replace("/organizer/login"); }
        }}><LogOut />Sign me out everywhere</Button>
      </div>
      {log.length > 0 && (
        <section>
          <h2 className="text-[13px] font-semibold">Latest changes</h2>
          <ActivityList rows={log} />
        </section>
      )}
    </>
  );
}
