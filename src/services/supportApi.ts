import { api } from './api'
import type { ApiListResponse, ApiResponse } from '../types/models'

export type SupportTab = 'students' | 'partners' | 'others'

export interface SupportPerson {
  _id: string
  name: string
}

/** A student lead or a partner lead the sender matched. */
export interface SupportLeadLink {
  kind: 'student' | 'partner'
  _id: string
  leadNo: string
  name: string
  firmName?: string | null
  stage: string | null
  /** the student lead's owner / the partner's contact person (its support person once handed over); null = nobody */
  assignedTo: SupportPerson | null
  /** who was told when the mail came (bell + push + the copy by email) */
  notified: SupportPerson | null
  forwarded: string | null
}

export interface SupportEmailRow {
  _id: string
  receivedAt: string
  fromName: string | null
  fromAddress: string
  subject: string
  preview: string
  kind: 'reply' | 'new'
  mailbox: string
  alsoIn: string[]
  hasAttachments: boolean
  isRead: boolean
  leads: SupportLeadLink[]
}

export interface SupportEmailDetail extends SupportEmailRow {
  tabs: SupportTab[]
  to: { name: string; address: string }[]
  cc: { name: string; address: string }[]
  bodyHtml: string
  bodyText: string
  attachments: { index: number; name: string; size: number; contentType: string; isInline: boolean }[]
  readAt: string | null
  readBy: SupportPerson | null
  /** the CRM email it answers */
  repliedTo: { _id: string; subject: string | null; body: string; to: string; sentAt: string | null; sentBy: string | null; from: string | null } | null
}

export interface SupportMailbox {
  _id: string
  address: string
  label: string
  isActive: boolean
  notifyFrom: string
  coveredUntil: string | null
  lastPolledAt: string | null
  lastError: string | null
  lastErrorAt: string | null
  emails: number
}

export interface SupportListArgs {
  tab: SupportTab
  page: number
  page_size: number
  search?: string
  mailbox?: string
  kind?: string
  read?: string
  attachments?: string
  assignedTo?: string
  dateFrom?: string
  dateTo?: string
}

/** One line of the red strip: a re-enquiry on the caller's lead, or a mail from one of their leads. */
export interface StripRow {
  _id: string
  text: string
  at: string
  leadNo?: string
  name?: string | null
  firmName?: string | null
  stage?: string | null
  /** a student lead */
  leadId?: string
  /** a partner (Channel Partners) lead */
  consultantLeadId?: string
  // re-enquiry
  source?: string | null
  count?: number | null
  // mail
  emailId?: string
  from?: string | null
  subject?: string | null
  kind?: 'reply' | 'new' | null
}

export interface StripSummary {
  total: number
  reEnquiries: { count: number; rows: StripRow[] }
  emails: { count: number; rows: StripRow[] }
}

const clean = (params: object) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))

/** Support: the mail the support mailboxes receive, a tab per kind of sender. Attachments download via lib/download. */
export const supportApi = api.injectEndpoints({
  endpoints: (build) => ({
    supportSummary: build.query<ApiResponse<{ tabs: SupportTab[]; unread: Partial<Record<SupportTab, number>> }>, void>({
      query: () => '/support/summary',
      providesTags: ['Support'],
    }),
    strip: build.query<ApiResponse<StripSummary>, void>({
      query: () => '/support/strip',
      providesTags: ['Strip'],
    }),
    listSupportEmails: build.query<ApiListResponse<SupportEmailRow>, SupportListArgs>({
      query: (args) => ({ url: '/support/emails', params: clean(args) }),
      providesTags: ['Support'],
    }),
    supportEmail: build.query<ApiResponse<SupportEmailDetail>, string>({
      query: (id) => `/support/emails/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'Support', id }],
      // opening a mail takes it off the caller's red strip
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled
          dispatch(api.util.invalidateTags(['Strip']))
        } catch {
          // not opened: the strip stays as it is
        }
      },
    }),
    markSupportEmail: build.mutation<ApiResponse<{ _id: string; isRead: boolean }>, { id: string; read: boolean }>({
      query: ({ id, read }) => ({ url: `/support/emails/${id}/read`, method: 'POST', body: { read } }),
      invalidatesTags: (_r, error) => (error ? [] : ['Support']),
    }),
    supportMailboxes: build.query<ApiResponse<{ configured: boolean; mailboxes: SupportMailbox[] }>, void>({
      query: () => '/support/mailboxes',
      providesTags: ['SupportMailboxes'],
    }),
    addSupportMailbox: build.mutation<ApiResponse<SupportMailbox>, { address: string; label?: string }>({
      query: (body) => ({ url: '/support/mailboxes', method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['SupportMailboxes']),
    }),
    updateSupportMailbox: build.mutation<ApiResponse<SupportMailbox>, { id: string; label?: string; isActive?: boolean }>({
      query: ({ id, ...body }) => ({ url: `/support/mailboxes/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['SupportMailboxes']),
    }),
    syncSupportMailboxes: build.mutation<ApiResponse<{ mailboxes: { address: string; newEmails: number; error: string | null }[] }>, void>({
      query: () => ({ url: '/support/sync', method: 'POST' }),
      invalidatesTags: (_r, error) => (error ? [] : ['Support', 'SupportMailboxes']),
    }),
  }),
})

export const {
  useSupportSummaryQuery,
  useStripQuery,
  useListSupportEmailsQuery,
  useSupportEmailQuery,
  useMarkSupportEmailMutation,
  useSupportMailboxesQuery,
  useAddSupportMailboxMutation,
  useUpdateSupportMailboxMutation,
  useSyncSupportMailboxesMutation,
} = supportApi
