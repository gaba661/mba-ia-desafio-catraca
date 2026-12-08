// Área de organizador (F02 guard + F04 páginas). requireOrganizer vale para toda rota registrada neste plugin,
// inclusive as de check-in (F06, checkin-section.ts). Toda consulta desta área leva o organizer_id da sessão;
// evento de outro e inexistente respondem a mesma página 404 (R13).
// Ordem nos POST: dono (404) → cancelado (409) → validação (422) → UPDATE condicional (409).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../../db/client.js';
import { formatDateTime } from '../../domain/dates.js';
import {
  EVENT_FORM_TEXT, EVENT_STATUS_LABEL, formValuesOf, rawFormValues, type EventFormInput, type EventFormValues,
} from '../../domain/event-rules.js';
import { DASHBOARD, TEXT } from '../../domain/messages.js';
import { formatCents } from '../../domain/money.js';
import { getDashboard, type Dashboard } from '../../events/dashboard.js';
import {
  cancelOwnEvent, createDraftEvent, findOwnEvent, listOwnEvents, publishOwnEvent, updateOwnEvent,
  type OwnEvent,
} from '../../events/organizer-events.js';
import { requireOrganizer } from '../guards.js';
import { html, sendHtml, type SafeHtml } from '../html.js';
import { layout } from '../layout.js';
import { checkinRoutes, renderCheckinSection, type CheckinState } from './checkin-section.js';

export type ManagementPageOpts = {
  status?: number; errors?: readonly string[]; values?: EventFormValues; checkin?: CheckinState;
};

type IdParams = { Params: { id: string } };

/** organizer_id da sessão (o guard garante organizador logado). */
function organizerId(req: FastifyRequest): string {
  return req.currentUser!.id;
}

function bodyOf(req: FastifyRequest): EventFormInput {
  return req.body && typeof req.body === 'object' ? (req.body as EventFormInput) : {};
}

function seeOther(reply: FastifyReply, location: string): FastifyReply {
  return reply.code(303).header('Cache-Control', 'no-store').header('Location', location).send();
}

const managementUrl = (id: string) => `/organizador/eventos/${encodeURIComponent(id)}`;

function errorsHtml(errors: readonly string[] | undefined): SafeHtml {
  return html`${(errors ?? []).map((e) => html`<p class="erro">${e}</p>`)}`;
}

/** Formulário de evento (criação e edição): os cinco campos com os valores dados. */
function eventForm(action: string, v: EventFormValues, submit: string): SafeHtml {
  return html`<form class="evento" method="post" action="${action}">
<label>Nome <input type="text" name="name" value="${v.name}"></label>
<label>Data e hora de início <input type="datetime-local" name="startsAt" value="${v.startsAt}"></label>
<label>Local <input type="text" name="venue" value="${v.venue}"></label>
<label>Lotação <input type="number" name="capacity" min="1" step="1" value="${v.capacity}"></label>
<label>Preço em reais <input type="text" name="price" inputmode="decimal" value="${v.price}"></label>
<button type="submit">${submit}</button>
</form>`;
}

const EMPTY_FORM: EventFormValues = { name: '', startsAt: '', venue: '', capacity: '', price: '' };

/** Markup do painel: cada rótulo de DASHBOARD uma vez, como texto do <dt>, valor no <dd> seguinte. */
export function dashboardHtml(d: Dashboard): SafeHtml {
  const rows: [string, string][] = [
    [DASHBOARD.confirmed, String(d.confirmed)],
    [DASHBOARD.pending, String(d.pending)],
    [DASHBOARD.checkIns, String(d.checkIns)],
    [DASHBOARD.availableSeats, String(d.availableSeats)],
    [DASHBOARD.revenue, formatCents(d.revenueCents)],
    [DASHBOARD.refunded, String(d.refunded)],
  ];
  return html`<section class="painel"><h2>Painel</h2><dl>${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl></section>`;
}

/** 404 idêntico para evento inexistente e de outro organizador: sem id, nome nem números. */
export function sendNotFound(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendHtml(
    reply,
    404,
    layout({ title: TEXT.eventNotFound, user: req.currentUser, body: html`<h1>${TEXT.eventNotFound}</h1>` }),
  );
}

function eventHeader(e: OwnEvent): SafeHtml {
  return html`<h1>${e.name}</h1>
<dl class="evento">
<dt>Data e hora</dt><dd>${formatDateTime(e.startsAt)}</dd>
<dt>Local</dt><dd>${e.venue}</dd>
<dt>Preço</dt><dd>${formatCents(e.priceCents)}</dd>
<dt>Lotação</dt><dd>${e.capacity}</dd>
<dt>Status</dt><dd><span class="status status-${e.status}">${EVENT_STATUS_LABEL[e.status]}</span></dd>
</dl>`;
}

function actionsHtml(e: OwnEvent, opts: ManagementPageOpts): SafeHtml {
  const base = managementUrl(e.id);
  if (e.status === 'cancelled') return html`<p class="aviso">${EVENT_FORM_TEXT.cancelledNoEdit}</p>`;
  const edit = html`<section class="edicao"><h2>Editar evento</h2>
${errorsHtml(opts.errors)}
${eventForm(`${base}/editar`, opts.values ?? formValuesOf(e), 'Salvar alterações')}
</section>`;
  const action = e.status === 'draft'
    ? html`<form method="post" action="${base}/publicar"><button type="submit">Publicar</button></form>`
    : html`<form method="post" action="${base}/cancelar"><button type="submit">Cancelar evento</button></form>`;
  return html`${edit}<section class="acoes">${action}</section>`;
}

/**
 * Página de gestão (R04): cabeçalho, painel, edição e publicação/cancelamento conforme o status, seção de
 * check-in. Evento que não é do organizador logado → 404. Reusada pela F06 (opts.checkin).
 */
export async function sendManagementPage(
  req: FastifyRequest,
  reply: FastifyReply,
  db: Db,
  eventId: string,
  opts: ManagementPageOpts = {},
): Promise<FastifyReply> {
  const org = organizerId(req);
  const event = await findOwnEvent(db, org, eventId);
  const dashboard = event ? await getDashboard(db, org, eventId) : null;
  if (!event || !dashboard) return sendNotFound(req, reply);
  const extraErrors = event.status === 'cancelled' ? errorsHtml(opts.errors) : html``;
  return sendHtml(
    reply,
    opts.status ?? 200,
    layout({
      title: event.name,
      user: req.currentUser,
      body: html`${eventHeader(event)}
${extraErrors}
${dashboardHtml(dashboard)}
${actionsHtml(event, opts)}
${renderCheckinSection(event, opts.checkin)}`,
    }),
  );
}

function listPage(req: FastifyRequest, list: OwnEvent[]): SafeHtml {
  const rows = list.map((e) => html`<tr><td><a href="${managementUrl(e.id)}">${e.name}</a></td>\
<td>${formatDateTime(e.startsAt)}</td><td>${e.venue}</td><td>${EVENT_STATUS_LABEL[e.status]}</td></tr>`);
  const table = list.length === 0
    ? html`<p>Nenhum evento por aqui ainda.</p>`
    : html`<table><thead><tr><th>Evento</th><th>Data</th><th>Local</th><th>Status</th></tr></thead>
<tbody>${rows}</tbody></table>`;
  return layout({
    title: 'Meus eventos',
    user: req.currentUser,
    body: html`<h1>Meus eventos</h1>
<p><a href="/organizador/eventos/novo">Novo evento</a></p>
${table}`,
  });
}

function newEventPage(req: FastifyRequest, values: EventFormValues, errors?: readonly string[]): SafeHtml {
  return layout({
    title: 'Novo evento',
    user: req.currentUser,
    body: html`<h1>Novo evento</h1>
${errorsHtml(errors)}
${eventForm('/organizador/eventos/novo', values, 'Criar rascunho')}`,
  });
}

export async function organizerRoutes(app: FastifyInstance, { db }: { db: Db }): Promise<void> {
  app.addHook('preHandler', requireOrganizer);

  app.get('/organizador', async (req, reply) =>
    sendHtml(reply, 200, listPage(req, await listOwnEvents(db, organizerId(req)))),
  );

  app.get('/organizador/eventos/novo', async (req, reply) => sendHtml(reply, 200, newEventPage(req, EMPTY_FORM)));

  app.post('/organizador/eventos/novo', async (req, reply) => {
    const body = bodyOf(req);
    const r = await createDraftEvent(db, organizerId(req), body);
    if (r.ok) return seeOther(reply, managementUrl(r.id));
    return sendHtml(reply, 422, newEventPage(req, rawFormValues(body), r.errors));
  });

  app.get<IdParams>('/organizador/eventos/:id', async (req, reply) =>
    sendManagementPage(req, reply, db, req.params.id),
  );

  app.post<IdParams>('/organizador/eventos/:id/editar', async (req, reply) => {
    const id = req.params.id;
    const body = bodyOf(req);
    const r = await updateOwnEvent(db, organizerId(req), id, body);
    if (r.ok) return seeOther(reply, managementUrl(id));
    switch (r.reason) {
      case 'not_found':
        return sendNotFound(req, reply);
      case 'cancelled':
        return sendManagementPage(req, reply, db, id, { status: 409 });
      case 'invalid':
        return sendManagementPage(req, reply, db, id, { status: 422, errors: r.errors, values: rawFormValues(body) });
      case 'capacity_below_occupied':
        return sendManagementPage(req, reply, db, id, {
          status: 409, errors: [TEXT.capacityBelowOccupied], values: rawFormValues(body),
        });
    }
  });

  app.post<IdParams>('/organizador/eventos/:id/publicar', async (req, reply) => {
    const id = req.params.id;
    const r = await publishOwnEvent(db, organizerId(req), id);
    if (r === 'not_found') return sendNotFound(req, reply);
    if (r === 'cancelled') return sendManagementPage(req, reply, db, id, { status: 409 });
    return seeOther(reply, managementUrl(id));
  });

  app.post<IdParams>('/organizador/eventos/:id/cancelar', async (req, reply) => {
    const id = req.params.id;
    const r = await cancelOwnEvent(db, organizerId(req), id);
    if (r === 'not_found') return sendNotFound(req, reply);
    if (r === 'draft') return sendManagementPage(req, reply, db, id, { status: 409, errors: [EVENT_FORM_TEXT.draftNoCancel] });
    return seeOther(reply, managementUrl(id));
  });

  await app.register(checkinRoutes, { db });
}
