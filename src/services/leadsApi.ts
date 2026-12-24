import { api } from './api'
import type {
  ApiListResponse,
  ApiResponse,
  BulkAssignResult,
  CallLog,
  CallProofFile,
  DiscussionData,
  DispositionStage,
  DocumentSlot,
  DuplicateCheck,
  ExportJob,
  FieldChangeEntry,
  FilterFieldsMeta,
  CustomFieldDef,
  ImportPreview,
  ImportValidation,
  ImportJob,
  ImportResult,
  Lead,
  LeadActivity,
  LeadDocumentFile,
  LeadProfile,
  MyDay,
  ProfileStepKey,
  Note,
  PartnerCards,
  RoundRobinExtra,
  RoundRobinExtraBody,
  RoundRobinSettings,
  RoundRobinStatus,
  SavedFilter,
} from '../types/models'

export interface LeadListParams {
  page?: number
  page_size?: number
  search?: string
  sort_by?: string
  sort_order?: 'asc' | 'desc'
  stage?: string
  sub_stage?: string
  /** First Touch: first stage / disposition the lead was moved to (comma-separated ids, `__none__` = not touched) */
  first_stage?: string
  first_sub_stage?: string
  source?: string
  owner?: string
  program?: string
  cohort?: string
  tag?: string
  status?: string
  track?: string
  created_from?: string
  created_to?: string
  unassigned?: string
  assigned?: string
  smart?: string
  /** JSON list of {field, op, value} (GL-34) */
  filters?: string
  [key: string]: unknown
}

/** The list response carries a notice when a search hits someone else's lead (GL-07). */
export type LeadListResponse = ApiListResponse<Lead> & { notice?: string }

export interface GlobalSearchResult {
  items: { _id: string; leadNo: string; name: string; mobile?: string; email?: string; stage?: string; owner?: string }[]
  total: number
  notice: string | null
}

function cleanParams(params: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  )
}

/** Everything a change on one lead can affect. */
const leadChanged = (id: string) => [
  { type: 'Lead' as const, id },
  { type: 'Leads' as const, id: 'LIST' },
  { type: 'LeadTimeline' as const, id },
  { type: 'LeadHistory' as const, id },
  'Tasks' as const,
  'Dashboard' as const,
]

export const leadsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listLeads: build.query<LeadListResponse, LeadListParams>({
      query: (params) => ({ url: '/leads', params: cleanParams({ ...params }) }),
      providesTags: (result) =>
        result
          ? [
              ...result.data.map((l) => ({ type: 'Lead' as const, id: l._id })),
              { type: 'Leads', id: 'LIST' },
            ]
          : [{ type: 'Leads', id: 'LIST' }],
    }),
    getLead: build.query<ApiResponse<Lead>, string>({
      query: (id) => `/leads/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'Lead', id }],
      // opening a lead takes its re-enquiries off the caller's red strip
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled
          dispatch(api.util.invalidateTags(['Strip']))
        } catch {
          // not opened: the strip stays as it is
        }
      },
    }),
    createLead: build.mutation<ApiResponse<Lead>, Record<string, unknown>>({
      query: (body) => ({ url: '/leads', method: 'POST', body }),
      invalidatesTags: [{ type: 'Leads', id: 'LIST' }, 'Dashboard'],
    }),
    updateLead: build.mutation<ApiResponse<Lead>, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `/leads/${id}`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { id }) => leadChanged(id),
    }),
    assignLead: build.mutation<ApiResponse<Lead>, { id: string; owner: string; reason: string }>({
      query: ({ id, owner, reason }) => ({ url: `/leads/${id}/assign`, method: 'POST', body: { owner, reason } }),
      invalidatesTags: (_r, _e, { id }) => leadChanged(id),
    }),
    bulkAssign: build.mutation<
      ApiResponse<BulkAssignResult>,
      // unassign: take the owner off the leads (owners is then empty)
      { leadIds?: string[]; selectAll?: boolean; filters?: Record<string, unknown>; owners: string[]; unassign?: boolean; reason: string; preview?: boolean }
    >({
      query: (body) => ({ url: '/leads/bulk-assign', method: 'POST', body }),
      invalidatesTags: (_r, error, { preview }) => (error || preview ? [] : ['Lead', { type: 'Leads', id: 'LIST' }, 'Dashboard', 'Tasks']),
    }),
    bulkChangeStage: build.mutation<
      ApiResponse<{ total: number; moved: number }>,
      {
        leadIds?: string[]
        selectAll?: boolean
        filters?: Record<string, unknown>
        stage: string
        subStage?: string | null
        followUpAt?: string
        followUpType?: string
        reason?: string
      }
    >({
      query: (body) => ({ url: '/leads/bulk-stage', method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['Lead', { type: 'Leads', id: 'LIST' }, 'Dashboard', 'Tasks']),
    }),
    deleteLead: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `/leads/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'Leads', id: 'LIST' }, 'Dashboard'],
    }),
    checkDuplicate: build.query<ApiResponse<DuplicateCheck>, { mobile?: string; email?: string; exclude?: string }>({
      query: (params) => ({ url: '/leads/check-duplicate', params: cleanParams(params) }),
    }),
    filterFields: build.query<ApiResponse<FilterFieldsMeta>, void>({
      query: () => '/leads/filter-fields',
      providesTags: ['Masters'],
    }),
    savedFilters: build.query<ApiResponse<SavedFilter[]>, void>({
      query: () => '/leads/saved-filters',
      providesTags: ['SavedFilters'],
    }),
    saveFilter: build.mutation<ApiResponse<SavedFilter>, { name: string; params: Record<string, string> }>({
      query: (body) => ({ url: '/leads/saved-filters', method: 'POST', body }),
      invalidatesTags: ['SavedFilters'],
    }),
    deleteSavedFilter: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `/leads/saved-filters/${id}`, method: 'DELETE' }),
      invalidatesTags: ['SavedFilters'],
    }),
    globalSearch: build.query<ApiResponse<GlobalSearchResult>, string>({
      query: (q) => ({ url: '/leads/search', params: { q } }),
    }),
    myDay: build.query<ApiResponse<MyDay>, void>({
      query: () => '/leads/my-day',
      providesTags: ['Dashboard'],
    }),
    dispositionOptions: build.query<
      ApiResponse<{ stages: DispositionStage[]; followUpTypes: { value: string; label: string }[] }>,
      void
    >({
      query: () => '/leads/disposition-options',
      providesTags: ['Masters'],
    }),
    saveDisposition: build.mutation<ApiResponse<{ callId: string | null; followUpId: string | null; lead: Lead }>, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `/leads/${id}/disposition`, method: 'POST', body }),
      // 'Telephony': a progressive run sees the outcome at once and moves on to the next lead
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [...leadChanged(id), { type: 'LeadCalls', id }, { type: 'LeadNotes', id }, 'LeadMessages', 'LiveCalls', 'Telephony'],
    }),
    leadCalls: build.query<ApiResponse<CallLog[]>, string>({
      query: (id) => `/leads/${id}/calls`,
      providesTags: (_r, _e, id) => [{ type: 'LeadCalls', id }],
    }),
    leadNotes: build.query<ApiResponse<Note[]>, string>({
      query: (id) => `/leads/${id}/notes`,
      providesTags: (_r, _e, id) => [{ type: 'LeadNotes', id }],
    }),
    addLeadNote: build.mutation<ApiResponse<Note>, { id: string; body: string; category?: string }>({
      query: ({ id, ...body }) => ({ url: `/leads/${id}/notes`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'LeadNotes', id },
        { type: 'LeadTimeline', id },
      ],
    }),
    editLeadNote: build.mutation<ApiResponse<Note>, { id: string; noteId: string; body: string }>({
      query: ({ id, noteId, body }) => ({ url: `/leads/${id}/notes/${noteId}`, method: 'PUT', body: { body } }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'LeadNotes', id },
        { type: 'LeadTimeline', id },
      ],
    }),
    leadTimeline: build.query<ApiListResponse<LeadActivity>, { id: string; page?: number; type?: string }>({
      query: ({ id, page = 1, type }) => ({
        url: `/leads/${id}/timeline`,
        params: { page, page_size: 25, ...(type ? { type } : {}) },
      }),
      providesTags: (_r, _e, { id }) => [{ type: 'LeadTimeline', id }],
    }),
    leadHistory: build.query<ApiListResponse<FieldChangeEntry>, { id: string; page?: number }>({
      query: ({ id, page = 1 }) => ({ url: `/leads/${id}/history`, params: { page, page_size: 50 } }),
      providesTags: (_r, _e, { id }) => [{ type: 'LeadHistory', id }],
    }),
    leadDiscussion: build.query<ApiResponse<DiscussionData>, string>({
      query: (id) => `/leads/${id}/discussion`,
      providesTags: (_r, _e, id) => [{ type: 'LeadDiscussion', id }],
    }),
    saveLeadDiscussion: build.mutation<ApiResponse<DiscussionData>, { id: string; changes: Record<string, unknown> }>({
      query: ({ id, changes }) => ({ url: `/leads/${id}/discussion`, method: 'PUT', body: changes }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        // autosave: write the server's answer straight into the cache (no refetch flicker)
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('leadDiscussion', id, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the form shows the error
        }
      },
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'LeadTimeline', id }, { type: 'LeadHistory', id }, { type: 'LeadProfile', id }, 'Tasks', { type: 'Lead', id }],
    }),
    leadDocuments: build.query<ApiResponse<{ documents: DocumentSlot[]; complete: boolean }>, string>({
      query: (id) => `/leads/${id}/documents`,
      providesTags: (_r, _e, id) => [{ type: 'LeadDocuments', id }],
    }),
    uploadLeadDocument: build.mutation<ApiResponse<LeadDocumentFile>, { id: string; body: FormData }>({
      query: ({ id, body }) => ({ url: `/leads/${id}/documents`, method: 'POST', body }),
      // the lead too: its profile-completion ring changes
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'LeadDocuments', id }, { type: 'LeadProfile', id }, { type: 'LeadTimeline', id }, { type: 'Lead', id }],
    }),
    deleteLeadDocument: build.mutation<ApiResponse<LeadDocumentFile>, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({ url: `/leads/${id}/documents/${documentId}`, method: 'DELETE' }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'LeadDocuments', id }, { type: 'LeadProfile', id }, { type: 'LeadTimeline', id }, { type: 'Lead', id }],
    }),
    // Log Call drawer: a call screenshot / recording, uploaded before the call is saved
    uploadCallProof: build.mutation<ApiResponse<CallProofFile>, FormData>({
      query: (body) => ({ url: '/calls/proofs', method: 'POST', body }),
    }),
    // Lead page → Recent Calls → Re-upload: the kinds sent replace the call's screenshots / recording
    replaceCallProofs: build.mutation<ApiResponse<CallLog>, { callId: string; leadId: string; screenshotIds?: string[]; recordingId?: string }>({
      query: ({ callId, screenshotIds, recordingId }) => ({ url: `/calls/${callId}/proofs`, method: 'PUT', body: { screenshotIds, recordingId } }),
      invalidatesTags: (_r, error, { leadId }) => (error ? [] : [{ type: 'LeadCalls', id: leadId }, { type: 'LeadTimeline', id: leadId }, 'Attendance']),
    }),
    profileOptions: build.query<ApiResponse<{ states: string[]; citiesByState: Record<string, string[]> }>, void>({
      query: () => '/leads/profile-options',
    }),
    /** Masters → Custom field created from the bulk-upload mapping screen (leads.import, not masters.create). */
    createImportCustomField: build.mutation<ApiResponse<CustomFieldDef>, Record<string, unknown>>({
      query: (body) => ({ url: '/leads/import/custom-fields', method: 'POST', body }),
      invalidatesTags: ['Masters', { type: 'MasterList', id: 'custom-fields' }],
    }),
    importPreview: build.mutation<ApiResponse<ImportPreview>, FormData>({
      query: (body) => ({ url: '/leads/import/preview', method: 'POST', body }),
    }),
    /** full-file dry run: would-be counts + downloadable report, nothing written */
    validateImport: build.mutation<ApiResponse<ImportValidation>, FormData>({
      query: (body) => ({ url: '/leads/import/validate', method: 'POST', body }),
    }),
    /** With options.background the import runs as a job: the answer is { job }, polled through importJob. */
    bulkUploadLeads: build.mutation<ApiResponse<ImportResult | { job: ImportJob }>, FormData>({
      query: (body) => ({ url: '/leads/bulk-upload', method: 'POST', body }),
      invalidatesTags: [{ type: 'Leads', id: 'LIST' }, 'Dashboard', 'Notifications'],
    }),
    importJob: build.query<ApiResponse<ImportJob>, string>({
      query: (id) => ({ url: `/leads/import/jobs/${id}`, headers: { 'X-Background': '1' } }),
    }),
    exportJob: build.query<ApiResponse<ExportJob>, string>({
      query: (id) => `/leads/exports/${id}`,
    }),
    leadProfile: build.query<ApiResponse<LeadProfile>, string>({
      query: (id) => `/leads/${id}/profile`,
      providesTags: (_r, _e, id) => [{ type: 'LeadProfile', id }],
    }),
    saveLeadProfileStep: build.mutation<
      ApiResponse<LeadProfile>,
      { id: string; step: ProfileStepKey; body: Record<string, unknown> }
    >({
      query: ({ id, step, body }) => ({ url: `/leads/${id}/profile/${step}`, method: 'PUT', body }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'LeadProfile', id }, { type: 'Lead', id }, { type: 'LeadDiscussion', id }, { type: 'LeadHistory', id }],
    }),
    unlockLeadProfile: build.mutation<ApiResponse<LeadProfile>, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/leads/${id}/profile/unlock`, method: 'POST', body: { reason } }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [{ type: 'LeadProfile', id }]),
    }),
    acceptLeadProfileDeclaration: build.mutation<ApiResponse<LeadProfile>, string>({
      query: (id) => ({ url: `/leads/${id}/profile/declaration`, method: 'POST', body: { accepted: true } }),
      invalidatesTags: (_r, error, id) => (error ? [] : [{ type: 'LeadProfile', id }]),
    }),
    // Round-robin screen. Both mutations answer with the fresh status, which is
    // written straight into the status cache (no refetch flicker).
    roundRobinStatus: build.query<ApiResponse<RoundRobinStatus>, void>({
      query: () => '/leads/round-robin',
      providesTags: ['RoundRobin'],
    }),
    updateRoundRobinSettings: build.mutation<ApiResponse<RoundRobinStatus>, Partial<RoundRobinSettings>>({
      query: (body) => ({ url: '/leads/round-robin', method: 'PUT', body }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('roundRobinStatus', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the form shows the error
        }
      },
      // turning RR on / opening the window hands out pooled leads at once
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Leads', id: 'LIST' }, 'Dashboard']),
    }),
    setRoundRobinUser: build.mutation<ApiResponse<RoundRobinStatus>, { userId: string; receivesLeads: boolean }>({
      query: ({ userId, receivesLeads }) => ({ url: `/leads/round-robin/users/${userId}`, method: 'PATCH', body: { receivesLeads } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('roundRobinStatus', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the row shows the error
        }
      },
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Users', id: 'LIST' }, { type: 'Users', id: 'OPTIONS' }]),
    }),
    // the HOD's (or the Super Admin's) new order for the members they manage, top first
    setRoundRobinSequence: build.mutation<ApiResponse<RoundRobinStatus>, string[]>({
      query: (order) => ({ url: '/leads/round-robin/sequence', method: 'PUT', body: { order } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('roundRobinStatus', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the page shows the error
        }
      },
    }),
    // Round Robin → Inside Sales → Extra leads; saving answers with the fresh card
    roundRobinExtra: build.query<ApiResponse<RoundRobinExtra>, void>({
      query: () => '/leads/round-robin/extra',
      providesTags: ['RoundRobin'],
    }),
    updateRoundRobinExtra: build.mutation<ApiResponse<RoundRobinExtra>, RoundRobinExtraBody>({
      query: (body) => ({ url: '/leads/round-robin/extra', method: 'PUT', body }),
      // turned on in working hours it hands leads out at once: the rotation's counts and the leads lists change
      invalidatesTags: (_r, error) => (error ? [] : ['RoundRobin', { type: 'Leads', id: 'LIST' }, 'Dashboard']),
    }),
    // Round Robin → Partners. Every mutation answers with the fresh cards, written straight into the cache.
    partnerCards: build.query<ApiResponse<PartnerCards>, void>({
      query: () => '/leads/round-robin/partners',
      providesTags: ['RoundRobin'],
    }),
    // turning it on hands out the leads waiting with the partner user (just after the answer)
    setPartnerAutoAssign: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; autoAssign: boolean }>({
      query: ({ sourceId, autoAssign }) => ({ url: `/leads/round-robin/partners/${sourceId}`, method: 'PATCH', body: { autoAssign } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the card shows the error
        }
      },
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Leads', id: 'LIST' }, 'Dashboard']),
    }),
    // the Super Admin: the most new leads a day the Partner Lead API takes for this partner (null = no limit)
    setPartnerApiLimit: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; apiDailyLimit: number | null }>({
      query: ({ sourceId, apiDailyLimit }) => ({ url: `/leads/round-robin/partners/${sourceId}`, method: 'PATCH', body: { apiDailyLimit } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the dialog shows the error
        }
      },
    }),
    setPartnerMember: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; userId: string; on: boolean }>({
      query: ({ sourceId, userId, on }) => ({
        url: `/leads/round-robin/partners/${sourceId}/members/${userId}`,
        method: 'PATCH',
        body: { on },
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the row shows the error
        }
      },
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Leads', id: 'LIST' }]),
    }),
    // Add member: someone put on the card by hand (the Super Admin / All scope); their team and Reporting Manager stay
    addPartnerMember: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; userId: string }>({
      query: ({ sourceId, userId }) => ({ url: `/leads/round-robin/partners/${sourceId}/members`, method: 'POST', body: { user: userId } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the card shows the error
        }
      },
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Leads', id: 'LIST' }, 'Dashboard']),
    }),
    // Remove: takes a member added by hand off the card; the leads they were given stay with them
    removePartnerMember: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; userId: string }>({
      query: ({ sourceId, userId }) => ({ url: `/leads/round-robin/partners/${sourceId}/members/${userId}`, method: 'DELETE' }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the row shows the error
        }
      },
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'Leads', id: 'LIST' }, 'Dashboard']),
    }),
    // every member of the card, top first
    setPartnerSequence: build.mutation<ApiResponse<PartnerCards>, { sourceId: string; order: string[] }>({
      query: ({ sourceId, order }) => ({ url: `/leads/round-robin/partners/${sourceId}/sequence`, method: 'PUT', body: { order } }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(leadsApi.util.updateQueryData('partnerCards', undefined, (draft) => {
            draft.data = data.data
          }))
        } catch {
          // the card shows the error
        }
      },
    }),
  }),
})

export const {
  useListLeadsQuery,
  useGetLeadQuery,
  useCreateLeadMutation,
  useUpdateLeadMutation,
  useAssignLeadMutation,
  useBulkAssignMutation,
  useBulkChangeStageMutation,
  useDeleteLeadMutation,
  useLazyCheckDuplicateQuery,
  useFilterFieldsQuery,
  useSavedFiltersQuery,
  useSaveFilterMutation,
  useDeleteSavedFilterMutation,
  useGlobalSearchQuery,
  useMyDayQuery,
  useDispositionOptionsQuery,
  useSaveDispositionMutation,
  useLeadCallsQuery,
  useLeadNotesQuery,
  useAddLeadNoteMutation,
  useEditLeadNoteMutation,
  useLeadTimelineQuery,
  useLeadHistoryQuery,
  useLeadDiscussionQuery,
  useSaveLeadDiscussionMutation,
  useLeadDocumentsQuery,
  useUploadLeadDocumentMutation,
  useDeleteLeadDocumentMutation,
  useUploadCallProofMutation,
  useReplaceCallProofsMutation,
  useProfileOptionsQuery,
  useImportPreviewMutation,
  useValidateImportMutation,
  useCreateImportCustomFieldMutation,
  useBulkUploadLeadsMutation,
  useLazyImportJobQuery,
  useLazyExportJobQuery,
  useLeadProfileQuery,
  useSaveLeadProfileStepMutation,
  useAcceptLeadProfileDeclarationMutation,
  useUnlockLeadProfileMutation,
  useRoundRobinStatusQuery,
  useUpdateRoundRobinSettingsMutation,
  useSetRoundRobinUserMutation,
  useSetRoundRobinSequenceMutation,
  useRoundRobinExtraQuery,
  useUpdateRoundRobinExtraMutation,
  usePartnerCardsQuery,
  useAddPartnerMemberMutation,
  useRemovePartnerMemberMutation,
  useSetPartnerAutoAssignMutation,
  useSetPartnerApiLimitMutation,
  useSetPartnerMemberMutation,
  useSetPartnerSequenceMutation,
} = leadsApi
