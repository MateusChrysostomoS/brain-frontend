// Pure logic behind the admin "Cadastros" view (/admin/inbound): people who confirmed
// their e-mail at signup, whether or not they finished paying. These rows are personal
// data (LGPD): nothing here logs them, stores them or puts name, e-mail or phone in a URL.

import type { AdminInboundLead, InboundContactStatus, InboundLeadStage, Page } from "./manage-api";

export const INBOUND_PAGE_SIZE = 50;

export type InboundLeadFilters = {
  stage?: InboundLeadStage;
  abandoned?: boolean;
  skip?: number;
  limit?: number;
};

// Query string for GET /admin/inbound-leads. `abandoned` only ever narrows the list, so
// false means "not asked" and is left out.
export function inboundLeadsQuery({
  stage,
  abandoned,
  skip = 0,
  limit = INBOUND_PAGE_SIZE,
}: InboundLeadFilters): string {
  const params = new URLSearchParams();
  if (stage) params.set("stage", stage);
  if (abandoned) params.set("abandoned", "true");
  params.set("skip", String(skip));
  params.set("limit", String(limit));
  return `?${params}`;
}

export const STAGE_LABEL: Record<InboundLeadStage, string> = {
  verified: "E-mail confirmado",
  checkout_started: "Foi para o pagamento",
  subscribed: "Assinou", // courtesy-coupon subscriptions count too, so no "(teste grátis)"
  paid: "Pagou",
  lost: "Perdido",
};

export const CONTACT_LABEL: Record<InboundContactStatus, string> = {
  new: "Novo",
  contacted: "Contatado",
  converted: "Convertido",
  dismissed: "Descartado",
};

type ContactAction = { status: InboundContactStatus; label: string };

// Same status machine as the demo requests on this page. The wording differs on purpose:
// here "convertido" only records the contact outcome, it never creates a clinic.
const CONTACT_ACTIONS: Record<InboundContactStatus, ContactAction[]> = {
  new: [
    { status: "contacted", label: "Marcar como contatado" },
    { status: "converted", label: "Marcar como convertido" },
    { status: "dismissed", label: "Descartar" },
  ],
  contacted: [
    { status: "converted", label: "Marcar como convertido" },
    { status: "dismissed", label: "Descartar" },
  ],
  converted: [],
  dismissed: [],
};

export function contactActions(status: InboundContactStatus): ContactAction[] {
  return CONTACT_ACTIONS[status] ?? [];
}

// --- List state -------------------------------------------------------------

export type LeadListFilter = { stage?: InboundLeadStage; abandoned: boolean };

export type LeadListState = {
  filter: LeadListFilter;
  // Newest list request. Answers carrying an older id are dropped, so a slow response
  // for a previous filter can never overwrite or mix into the current list.
  requestId: number;
  items: AdminInboundLead[] | null; // null until the first page of `filter` arrives
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  busyIds: string[]; // leads with a PATCH or DELETE in flight
  rowErrors: Record<string, string>;
};

export type LeadListAction =
  | { type: "request"; requestId: number; filter: LeadListFilter; append: boolean }
  | { type: "page"; requestId: number; page: Page<AdminInboundLead> }
  | { type: "requestFailed"; requestId: number }
  | { type: "mutationStarted"; id: string }
  | { type: "patched"; lead: AdminInboundLead }
  | { type: "removed"; id: string }
  | { type: "mutationFailed"; id: string; message: string };

export const INITIAL_LEAD_LIST: LeadListState = {
  filter: { abandoned: false },
  requestId: 0,
  items: null,
  hasMore: false,
  loading: true,
  failed: false,
  busyIds: [],
  rowErrors: {},
};

export function leadListReducer(state: LeadListState, action: LeadListAction): LeadListState {
  const idle = (id: string) => state.busyIds.filter((busy) => busy !== id);

  switch (action.type) {
    case "request":
      return {
        ...state,
        filter: action.filter,
        requestId: action.requestId,
        items: action.append ? state.items : null,
        hasMore: action.append && state.hasMore,
        rowErrors: action.append ? state.rowErrors : {},
        loading: true,
        failed: false,
      };
    case "page": {
      if (action.requestId !== state.requestId) return state;
      const { page } = action;
      const current = state.items ?? [];
      // Offsets shift when new leads arrive between two pages: never show a row twice.
      const shown = new Set(current.map((lead) => lead.id));
      return {
        ...state,
        items: [...current, ...page.items.filter((lead) => !shown.has(lead.id))],
        hasMore: page.items.length > 0 && page.skip + page.items.length < page.total,
        loading: false,
      };
    }
    case "requestFailed":
      return action.requestId === state.requestId
        ? { ...state, loading: false, failed: true }
        : state;
    case "mutationStarted": {
      const rowErrors = { ...state.rowErrors };
      delete rowErrors[action.id];
      return { ...state, busyIds: [...state.busyIds, action.id], rowErrors };
    }
    case "patched":
      return {
        ...state,
        items: state.items?.map((lead) => (lead.id === action.lead.id ? action.lead : lead)) ?? null,
        busyIds: idle(action.lead.id),
      };
    case "removed":
      return {
        ...state,
        items: state.items?.filter((lead) => lead.id !== action.id) ?? null,
        busyIds: idle(action.id),
      };
    case "mutationFailed":
      return {
        ...state,
        busyIds: idle(action.id),
        rowErrors: { ...state.rowErrors, [action.id]: action.message },
      };
  }
}
