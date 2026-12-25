import { PageHeader } from "@/components/org/OrgShell";
import { callAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";
import { readCounts, type DayCounts } from "@/lib/server/visitCounts";
import { ACTIONS } from "@/lib/visit-names";

export const metadata = { title: "Site visits · AMS Access" };
export const dynamic = "force-dynamic";

const DAYS = 30;

async function mayRead() {
  const subject = await requireSubject();
  if (!subject) return false;
  const me = await callAmsApi<{ role?: unknown; status?: unknown }>("GET", "/auth/me", null, subject);
  return me.ok && (me.data?.role === "owner" || me.data?.role === "admin");
}

const sum = (days: DayCounts[], name: string) =>
  days.reduce((total, { counts }) => total + Number(counts[name] ?? 0), 0);

function Totals({ title, rows, days }: { title: string; rows: [name: string, label: string][]; days: DayCounts[] }) {
  const cell = "px-4 py-2.5 text-right tabular-nums";
  return (
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 text-slate-500">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-medium">{title}</th>
            <th scope="col" className={`${cell} font-medium`}>Today</th>
            <th scope="col" className={`${cell} font-medium`}>7 days</th>
            <th scope="col" className={`${cell} font-medium`}>{DAYS} days</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-900">
          {rows.map(([name, label]) => (
            <tr key={name}>
              <th scope="row" className="px-4 py-2.5 text-left font-normal">{label}</th>
              <td className={cell}>{sum(days.slice(0, 1), name)}</td>
              <td className={cell}>{sum(days.slice(0, 7), name)}</td>
              <td className={cell}>{sum(days, name)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default async function VisitsPage() {
  let days: DayCounts[] | null = null;
  let problem = "";
  if (!(await mayRead())) problem = "Only owners and admins can see these numbers.";
  else {
    days = await readCounts(DAYS).catch(() => null);
    if (!days) problem = "The numbers could not be read. Try again in a minute.";
  }
  const pages = days
    ? [...new Set(days.flatMap(({ counts }) => Object.keys(counts)))]
        .filter((name) => name.startsWith("/"))
        .sort((a, b) => sum(days, b) - sum(days, a))
    : [];
  return (
    <>
      <PageHeader
        title="Site visits"
        subtitle="Totals from the public website. Days start at midnight in India. Visitors who ask not to be tracked are not counted."
      />
      <div className="space-y-6 p-4 sm:p-6 md:p-8">
        {days ? (
          <>
            <Totals title="What people did" rows={Object.entries(ACTIONS)} days={days} />
            {pages.length > 0 ? (
              <Totals title="Page visits" rows={pages.map((name) => [name, name === "/" ? "Home" : name])} days={days} />
            ) : (
              <p className="text-sm text-slate-500">No page visits counted yet.</p>
            )}
          </>
        ) : (
          <p role="alert" className="text-sm text-slate-600">{problem}</p>
        )}
      </div>
    </>
  );
}
