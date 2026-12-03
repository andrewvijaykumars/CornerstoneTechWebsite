import { $, toast } from './util';

type Lead = {
  id: number;
  email: string;
  name: string | null;
  company: string | null;
  status: string;
  newsletter: number;
  score: number;
  tier: string;
  source: string | null;
  last_activity: number | null;
  created_at: number;
};
type Summary = {
  stats: Record<string, number>;
  topPages: { path: string; views: number; reads: number; visitors: number }[];
  sources: { source: string; medium: string; visitors: number }[];
};
type Detail = {
  lead: Lead & { role?: string; medium?: string; campaign?: string; referrer?: string; confirmed_at?: number | null };
  consents: { purpose: string; granted: number; wording_version: string; page: string; ts: number }[];
  events: { type: string; path: string; meta: string | null; ts: number }[];
};

const root = $('[data-admin]');
const fmt = (ts?: number | null) => (ts ? new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

function cell(text: string | number, cls?: string) {
  const td = document.createElement('td');
  td.textContent = String(text);
  if (cls) td.className = cls;
  return td;
}

function row(...cells: HTMLTableCellElement[]) {
  const tr = document.createElement('tr');
  tr.append(...cells);
  return tr;
}

function showError(msg: string) {
  const el = $('[data-error]');
  if (!el) return;
  el.textContent = msg;
  el.hidden = !msg;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin', ...init, headers: { Accept: 'application/json', ...(init?.headers ?? {}) } });
  if (res.status === 401 || res.status === 403) throw new Error('You are not signed in. Reload the page to sign in with Cloudflare Access.');
  if (!res.ok) throw new Error(`Request failed (${res.status}).`);
  return res.json() as Promise<T>;
}

async function loadSummary() {
  const days = $<HTMLSelectElement>('[data-range]')?.value ?? '30';
  const s = await api<Summary>(`/api/admin/summary?days=${days}`);
  for (const [k, v] of Object.entries(s.stats)) {
    const el = $(`[data-stat="${k}"]`);
    if (el) el.textContent = v.toLocaleString('en-IN');
  }
  $('[data-top-pages]')?.replaceChildren(...s.topPages.map((p) => row(cell(p.path), cell(p.views), cell(p.reads), cell(p.visitors))));
  $('[data-sources]')?.replaceChildren(...s.sources.map((r) => row(cell(r.source || '(direct)'), cell(r.medium || '–'), cell(r.visitors))));
}

async function loadLeads() {
  const form = $<HTMLFormElement>('[data-filters]');
  const params = new URLSearchParams(form ? (new FormData(form) as unknown as Record<string, string>) : {});
  const { leads } = await api<{ leads: Lead[] }>(`/api/admin/leads?${params}`);
  const body = $('[data-leads]');
  if (!body) return;
  if (!leads.length) {
    const td = cell('No leads match these filters yet.');
    td.colSpan = 8;
    body.replaceChildren(row(td));
    return;
  }
  body.replaceChildren(
    ...leads.map((l) => {
      const score = cell(`${l.score} · ${l.tier}`, `tier tier--${l.tier}`);
      const email = document.createElement('td');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'admin__link';
      b.textContent = l.email;
      b.addEventListener('click', () => openLead(l.id));
      email.append(b);
      return row(score, email, cell(l.name ?? ''), cell(l.company ?? ''), cell(l.status), cell(l.newsletter ? 'Yes' : 'No'), cell(l.source ?? '(direct)'), cell(fmt(l.last_activity)));
    }),
  );
}

let current = 0;
async function openLead(id: number) {
  const dialog = $<HTMLDialogElement>('[data-lead-dialog]');
  if (!dialog) return;
  const d = await api<Detail>(`/api/admin/lead?id=${id}`);
  current = id;
  $('[data-lead-title]')!.textContent = d.lead.name ? `${d.lead.name} <${d.lead.email}>` : d.lead.email;
  const info: [string, string | number | null | undefined][] = [
    ['Score', `${d.lead.score} (${d.lead.tier})`],
    ['Status', d.lead.status],
    ['Company', d.lead.company],
    ['Newsletter', d.lead.newsletter ? 'Subscribed' : 'No'],
    ['First source', [d.lead.source, d.lead.medium, d.lead.campaign].filter(Boolean).join(' / ') || d.lead.referrer || '(direct)'],
    ['Created', fmt(d.lead.created_at)],
    ['Confirmed', fmt(d.lead.confirmed_at)],
    ['Last active', fmt(d.lead.last_activity)],
  ];
  $('[data-lead-info]')?.replaceChildren(
    ...info.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v == null || v === '' ? '–' : String(v);
      return [dt, dd];
    }),
  );
  $('[data-lead-consents]')?.replaceChildren(
    ...d.consents.map((c) => {
      const li = document.createElement('li');
      li.textContent = `${c.granted ? 'Granted' : 'Withdrawn'}: ${c.purpose} (wording ${c.wording_version}) on ${fmt(c.ts)} from ${c.page || '–'}`;
      return li;
    }),
  );
  $('[data-lead-timeline]')?.replaceChildren(
    ...d.events.map((e) => {
      const li = document.createElement('li');
      const t = document.createElement('time');
      t.textContent = fmt(e.ts);
      const s = document.createElement('span');
      s.textContent = `${e.type} ${e.path}${e.meta ? ` (${e.meta})` : ''}`;
      li.append(t, s);
      return li;
    }),
  );
  dialog.showModal();
}

function initDialog() {
  const dialog = $<HTMLDialogElement>('[data-lead-dialog]');
  $('[data-close]')?.addEventListener('click', () => dialog?.close());
  $('[data-delete]')?.addEventListener('click', async () => {
    if (!current || !confirm('Permanently delete this person, their consents and their activity? This cannot be undone.')) return;
    try {
      await api(`/api/admin/lead?id=${current}`, { method: 'DELETE' });
      dialog?.close();
      toast('Deleted.', undefined, undefined, 2500);
      await Promise.all([loadLeads(), loadSummary()]);
    } catch (e) {
      showError((e as Error).message);
    }
  });
}

function initUpload() {
  const form = $<HTMLFormElement>('[data-upload]');
  const status = $('[data-upload-status]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = (form.elements.namedItem('key') as HTMLInputElement).value.trim();
    const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0];
    if (!file || !status) return;
    status.textContent = 'Uploading…';
    try {
      await api(`/api/admin/upload?key=${encodeURIComponent(key)}`, { method: 'PUT', body: file, headers: { 'Content-Type': 'application/pdf' } });
      status.textContent = `Uploaded to ${key}.`;
      form.reset();
    } catch (err) {
      status.textContent = (err as Error).message;
    }
  });
}

async function refresh() {
  showError('');
  try {
    await Promise.all([loadSummary(), loadLeads()]);
  } catch (e) {
    showError((e as Error).message);
  }
}

if (root) {
  $('[data-range]')?.addEventListener('change', refresh);
  $('[data-filters]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadLeads().catch((err) => showError((err as Error).message));
  });
  initDialog();
  initUpload();
  refresh();
}
