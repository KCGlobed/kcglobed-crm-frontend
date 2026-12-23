import { api } from './api'
import type { ReportScheduleBody } from './reportsApi'
import type {
  ApiListResponse, ApiResponse, CallProofFile, FilterField, ReportDefinition, ReportResult, ReportRun, ReportSchedule,
  SavedFilter,
} from '../types/models'
import type {
  CpDocument, CpDocuments, CpProfile, CpProfileValues, CpPricing, CpPricingValues, CpDuplicateCheck, CpFieldChange, CpActivity, CpFollowUp, CpFollowUpSummary, CpFollowUpView,
  CpCustomField, CpCustomFieldBody, CpCustomFieldType,
  CpImportPreview, CpImportResult, CpImportValidation, CpLeadDetail, CpLead, CpLeadListParams, CpLogBody, CpMessage, CpMessageOptions, CpMessagePreview,
  CpSendMessageBody, CpMeta, CpNote, CpSettings, CpSource, CpStage, CpChatMessage, CpWhatsAppChat,
  CpAutomation, CpAutomationBody, CpBulkBody, CpBulkPreview, CpCampaign, CpCall,
  CpStageCounts, CpStageList, CpStageLogEntry, CpTarget, CpTargetBody, CpTargetListParams, CpTargetOptions,
} from '../types/consultants'

/** Channel Partners: /api/v1/consultants. Its own tags, so nothing here refreshes the student screens or the reverse. */
const BASE = '/consultants'

/** File paths for authorizedDownload (lib/download). */
export const cpExportPath = (params: Record<string, string>) => `${BASE}/leads/export?${new URLSearchParams(params)}`
export const cpTemplatePath = `${BASE}/leads/import`
export const cpDocumentPath = (leadId: string, documentId: string) => `${BASE}/leads/${leadId}/documents/${documentId}/download`
/** A Channel Partners report as Excel or CSV: params = dateFrom / dateTo / team (format=csv for CSV). */
export const cpReportExportPath = (key: string, params: Record<string, string>) =>
  `${BASE}/reports/${key}/export?${new URLSearchParams(params)}`
/** The Excel file a report email carried (Send history). */
export const cpReportRunPath = (runId: string) => `${BASE}/reports/runs/${runId}/download`

function cleanParams(params: object) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
}

/** A change on a lead: the lead, the list, its timeline and history, and the follow-ups it may have closed or set. */
const leadChanged = (id: string) => [
  { type: 'CpLead' as const, id },
  { type: 'CpLeads' as const, id: 'LIST' },
  { type: 'CpTimeline' as const, id },
  { type: 'CpHistory' as const, id },
  'CpFollowUps' as const,
]

export const consultantsApi = api.injectEndpoints({
  endpoints: (build) => ({
    cpMeta: build.query<ApiResponse<CpMeta>, void>({
      query: () => `${BASE}/meta`,
      providesTags: ['CpMeta'],
    }),

    // ---------------------------------------------------------------- leads
    cpLeads: build.query<ApiListResponse<CpLead>, CpLeadListParams>({
      query: (params) => ({ url: `${BASE}/leads`, params: cleanParams(params) }),
      providesTags: [{ type: 'CpLeads', id: 'LIST' }],
    }),
    cpStageCounts: build.query<ApiResponse<CpStageCounts>, CpLeadListParams>({
      query: (params) => ({ url: `${BASE}/leads/stage-counts`, params: cleanParams(params) }),
      providesTags: [{ type: 'CpLeads', id: 'LIST' }],
    }),
    cpCheckDuplicate: build.query<ApiResponse<CpDuplicateCheck>, { mobile?: string; email?: string; exclude?: string }>({
      query: (params) => ({ url: `${BASE}/leads/check-duplicate`, params: cleanParams(params) }),
    }),
    cpLead: build.query<ApiResponse<CpLeadDetail>, string>({
      query: (id) => `${BASE}/leads/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'CpLead', id }],
    }),
    cpCreateLead: build.mutation<ApiResponse<CpLeadDetail>, Record<string, unknown>>({
      query: (body) => ({ url: `${BASE}/leads`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'CpLeads', id: 'LIST' }, 'CpFollowUps']),
    }),
    cpUpdateLead: build.mutation<ApiResponse<CpLeadDetail>, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}`, method: 'PUT', body }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : leadChanged(id)),
    }),
    cpDeleteLead: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `${BASE}/leads/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'CpLeads', id: 'LIST' }, 'CpFollowUps']),
    }),
    /** `reason` (Workload, Leave …) goes on each lead's timeline */
    cpAssign: build.mutation<
      ApiResponse<{ updated: number; skipped: number }>,
      { ids: string[]; owner: string | null; reason?: string }
    >({
      query: (body) => ({ url: `${BASE}/leads/assign`, method: 'POST', body }),
      invalidatesTags: (_r, error, { ids }) => (error ? [] : ids.flatMap(leadChanged)),
    }),
    cpImport: build.mutation<ApiResponse<CpImportResult>, FormData>({
      query: (body) => ({ url: `${BASE}/leads/import`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : [{ type: 'CpLeads', id: 'LIST' }]),
    }),
    /** Bulk Upload steps 2–5: the file read with the page's mapping and value choices (nothing written). */
    cpImportPreview: build.mutation<ApiResponse<CpImportPreview>, FormData>({
      query: (body) => ({ url: `${BASE}/leads/import/preview`, method: 'POST', body }),
    }),
    /** The whole file checked before Confirm (nothing written). */
    cpImportValidate: build.mutation<ApiResponse<CpImportValidation>, FormData>({
      query: (body) => ({ url: `${BASE}/leads/import/validate`, method: 'POST', body }),
    }),
    /** Log Call / Update: stage, sub-stage, remark, next follow-up. */
    cpLog: build.mutation<ApiResponse<CpLeadDetail>, { id: string; body: CpLogBody }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/log`, method: 'POST', body }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : leadChanged(id)),
    }),
    cpTimeline: build.query<ApiListResponse<CpActivity>, { id: string; page?: number; page_size?: number }>({
      query: ({ id, ...params }) => ({ url: `${BASE}/leads/${id}/timeline`, params: cleanParams(params) }),
      providesTags: (_r, _e, { id }) => [{ type: 'CpTimeline', id }],
    }),
    cpHistory: build.query<ApiResponse<CpFieldChange[]>, string>({
      query: (id) => `${BASE}/leads/${id}/history`,
      providesTags: (_r, _e, id) => [{ type: 'CpHistory', id }],
    }),
    cpNotes: build.query<ApiResponse<CpNote[]>, string>({
      query: (id) => `${BASE}/leads/${id}/notes`,
      providesTags: (_r, _e, id) => [{ type: 'CpNotes', id }],
    }),
    cpAddNote: build.mutation<ApiResponse<CpNote>, { id: string; body: string }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/notes`, method: 'POST', body: { body } }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [{ type: 'CpNotes', id }, { type: 'CpTimeline', id }]),
    }),
    /** Send login credentials (Onboarding / Onboarded): creates the partner's GCC portal login, which emails it */
    cpSendCredentials: build.mutation<ApiResponse<{ email: string }>, string>({
      query: (id) => ({ url: `${BASE}/leads/${id}/send-credentials`, method: 'POST' }),
      invalidatesTags: (_r, error, id) => (error ? [] : leadChanged(id)),
    }),
    /** Partner Profile tab ('' clears a field): pre-filled from the lead until first saved; a save logs History and the timeline */
    cpProfile: build.query<ApiResponse<CpProfile>, string>({
      query: (id) => `${BASE}/leads/${id}/profile`,
      providesTags: (_r, _e, id) => [{ type: 'CpProfile', id }],
    }),
    cpSaveProfile: build.mutation<ApiResponse<CpProfile>, { id: string; body: Partial<Record<keyof CpProfileValues, string | null>> }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/profile`, method: 'PUT', body }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'CpProfile', id }, { type: 'CpTimeline', id }, { type: 'CpHistory', id }],
    }),
    /** Pricing Structure: a partner's (own or the default), set / reset; and the default every partner follows */
    cpPricing: build.query<ApiResponse<CpPricing>, string>({
      query: (id) => `${BASE}/leads/${id}/pricing`,
      providesTags: (_r, _e, id) => [{ type: 'CpPricing', id }],
    }),
    cpSavePricing: build.mutation<ApiResponse<CpPricing>, { id: string; body: CpPricingValues }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/pricing`, method: 'PUT', body }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'CpPricing', id }, { type: 'CpTimeline', id }, { type: 'CpHistory', id }],
    }),
    cpResetPricing: build.mutation<ApiResponse<CpPricing>, string>({
      query: (id) => ({ url: `${BASE}/leads/${id}/pricing`, method: 'DELETE' }),
      invalidatesTags: (_r, error, id) =>
        error ? [] : [{ type: 'CpPricing', id }, { type: 'CpTimeline', id }, { type: 'CpHistory', id }],
    }),
    cpDefaultPricing: build.query<ApiResponse<CpPricing>, void>({
      query: () => `${BASE}/pricing/default`,
      providesTags: [{ type: 'CpPricing', id: 'DEFAULT' }],
    }),
    cpSaveDefaultPricing: build.mutation<ApiResponse<CpPricing>, CpPricingValues>({
      query: (body) => ({ url: `${BASE}/pricing/default`, method: 'PUT', body }),
      // partners without their own pricing follow the default
      invalidatesTags: (_r, error) => (error ? [] : ['CpPricing']),
    }),
    /** Channel Partners › Communication: the lead's messages, what Send message offers, the preview and the send. */
    cpMessages: build.query<ApiResponse<CpMessage[]>, string>({
      query: (id) => `${BASE}/leads/${id}/messages`,
      providesTags: (_r, _e, id) => [{ type: 'CpMessages', id }],
    }),
    cpMessageOptions: build.query<ApiResponse<CpMessageOptions>, string>({
      query: (id) => `${BASE}/leads/${id}/messages/options`,
      providesTags: (_r, _e, id) => [{ type: 'CpDocuments', id }],
    }),
    cpPreviewMessage: build.mutation<ApiResponse<CpMessagePreview>, { id: string; template: string; variables?: string[] }>({
      query: ({ id, ...body }) => ({ url: `${BASE}/leads/${id}/messages/preview`, method: 'POST', body }),
    }),
    cpSendMessage: build.mutation<ApiResponse<CpMessage>, { id: string; body: CpSendMessageBody }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/messages`, method: 'POST', body }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'CpMessages', id }, { type: 'CpChat', id }, { type: 'CpTimeline', id }, { type: 'CpLead', id }],
    }),
    /** Phase 2: the lead's WhatsApp chat (opening it reads the consultant's replies) and a typed reply in the 24 h. */
    cpWhatsAppChat: build.query<ApiResponse<CpWhatsAppChat>, string>({
      query: (id) => `${BASE}/leads/${id}/whatsapp`,
      providesTags: (_r, _e, id) => [{ type: 'CpChat', id }],
    }),
    cpSendWhatsAppText: build.mutation<ApiResponse<CpChatMessage>, { id: string; text: string }>({
      query: ({ id, text }) => ({ url: `${BASE}/leads/${id}/whatsapp`, method: 'POST', body: { text } }),
      invalidatesTags: (_r, error, { id }) =>
        error ? [] : [{ type: 'CpChat', id }, { type: 'CpMessages', id }, { type: 'CpTimeline', id }, { type: 'CpLead', id }],
    }),
    /** Log Call → "Call made": a screenshot / recording uploaded before the call is saved, and the lead page's Re-upload. */
    cpUploadCallProof: build.mutation<ApiResponse<CallProofFile>, FormData>({
      query: (body) => ({ url: `${BASE}/calls/proofs`, method: 'POST', body }),
    }),
    cpReplaceCallProofs: build.mutation<ApiResponse<CpCall>, { callId: string; leadId: string; screenshotIds?: string[]; recordingId?: string }>({
      query: ({ callId, screenshotIds, recordingId }) => ({ url: `${BASE}/calls/${callId}/proofs`, method: 'POST', body: { screenshotIds, recordingId } }),
      invalidatesTags: (_r, error, { leadId }) => (error ? [] : [{ type: 'CpLead', id: leadId }, { type: 'CpTimeline', id: leadId }]),
    }),
    /** Phase 3: cancel a send still waiting for its time; bulk sends; stage automations. */
    cpCancelScheduled: build.mutation<ApiResponse<CpMessage>, { id: string; messageId: string }>({
      query: ({ id, messageId }) => ({ url: `${BASE}/leads/${id}/messages/${messageId}/cancel`, method: 'POST' }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [{ type: 'CpMessages', id }, { type: 'CpTimeline', id }]),
    }),
    cpBulkOptions: build.query<ApiResponse<Pick<CpMessageOptions, 'templates' | 'fields' | 'savedTexts'>>, void>({
      query: () => `${BASE}/campaigns/options`,
    }),
    cpBulkPreview: build.mutation<ApiResponse<CpBulkPreview>, CpBulkBody>({
      query: (body) => ({ url: `${BASE}/campaigns/preview`, method: 'POST', body }),
    }),
    cpBulkSend: build.mutation<ApiResponse<CpBulkPreview & { campaign: CpCampaign }>, CpBulkBody>({
      query: (body) => ({ url: `${BASE}/campaigns`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCampaigns', 'CpMessages', 'CpTimeline']),
    }),
    cpCampaigns: build.query<ApiResponse<CpCampaign[]>, void>({
      query: () => `${BASE}/campaigns`,
      providesTags: ['CpCampaigns'],
    }),
    cpCampaign: build.query<ApiResponse<CpCampaign>, string>({
      query: (id) => `${BASE}/campaigns/${id}`,
      providesTags: ['CpCampaigns'],
    }),
    cpCancelCampaign: build.mutation<ApiResponse<CpCampaign>, string>({
      query: (id) => ({ url: `${BASE}/campaigns/${id}/cancel`, method: 'POST' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCampaigns']),
    }),
    cpAutomations: build.query<ApiResponse<CpAutomation[]>, void>({
      query: () => `${BASE}/automations`,
      providesTags: ['CpAutomations'],
    }),
    cpSaveAutomation: build.mutation<ApiResponse<CpAutomation>, { id?: string; body: Partial<CpAutomationBody> }>({
      query: ({ id, body }) => (id ? { url: `${BASE}/automations/${id}`, method: 'PUT', body } : { url: `${BASE}/automations`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpAutomations']),
    }),
    cpDeleteAutomation: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `${BASE}/automations/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpAutomations']),
    }),
    cpDocuments: build.query<ApiResponse<CpDocuments>, string>({
      query: (id) => `${BASE}/leads/${id}/documents`,
      providesTags: (_r, _e, id) => [{ type: 'CpDocuments', id }],
    }),
    cpUploadDocument: build.mutation<ApiResponse<CpDocument>, { id: string; body: FormData }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/documents`, method: 'POST', body }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [{ type: 'CpDocuments', id }, { type: 'CpTimeline', id }]),
    }),
    cpDeleteDocument: build.mutation<ApiResponse<CpDocument>, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({ url: `${BASE}/leads/${id}/documents/${documentId}`, method: 'DELETE' }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [{ type: 'CpDocuments', id }, { type: 'CpTimeline', id }]),
    }),
    cpLeadFollowUps: build.query<ApiResponse<CpFollowUp[]>, string>({
      query: (id) => `${BASE}/leads/${id}/follow-ups`,
      providesTags: ['CpFollowUps'],
    }),
    cpCreateFollowUp: build.mutation<ApiResponse<CpFollowUp>, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `${BASE}/leads/${id}/follow-ups`, method: 'POST', body }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : leadChanged(id)),
    }),

    // ---------------------------------------------------------------- follow-ups
    cpFollowUps: build.query<
      ApiListResponse<CpFollowUp>,
      { view?: CpFollowUpView | 'open'; assignee?: string; type?: string; search?: string; page?: number; page_size?: number }
    >({
      query: (params) => ({ url: `${BASE}/follow-ups`, params: cleanParams(params) }),
      providesTags: ['CpFollowUps'],
    }),
    cpFollowUpSummary: build.query<ApiResponse<CpFollowUpSummary>, { assignee?: string }>({
      query: (params) => ({ url: `${BASE}/follow-ups/summary`, params: cleanParams(params) }),
      providesTags: ['CpFollowUps'],
    }),
    cpUpdateFollowUp: build.mutation<ApiResponse<CpFollowUp>, { id: string; leadId: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `${BASE}/follow-ups/${id}`, method: 'PUT', body }),
      invalidatesTags: (_r, error, { leadId }) => (error ? [] : leadChanged(leadId)),
    }),

    // ---------------------------------------------------------------- Lead Stages
    cpStages: build.query<ApiResponse<CpStageList>, void>({
      query: () => `${BASE}/stages`,
      providesTags: ['CpStages'],
    }),
    cpCreateStage: build.mutation<ApiResponse<CpStage>, Record<string, unknown>>({
      query: (body) => ({ url: `${BASE}/stages`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpStages', 'CpMeta', 'CpStageLog']),
    }),
    cpUpdateStage: build.mutation<ApiResponse<CpStage>, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `${BASE}/stages/${id}`, method: 'PUT', body }),
      // a rename shows on every lead
      invalidatesTags: (_r, error) => (error ? [] : ['CpStages', 'CpMeta', 'CpStageLog', 'CpLead', { type: 'CpLeads', id: 'LIST' }]),
    }),
    cpDeleteStage: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `${BASE}/stages/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpStages', 'CpMeta', 'CpStageLog']),
    }),
    cpReorderStages: build.mutation<ApiResponse<CpStage[]>, string[]>({
      query: (ids) => ({ url: `${BASE}/stages/reorder`, method: 'POST', body: { ids } }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpStages', 'CpMeta', 'CpStageLog']),
    }),
    cpUpdateSettings: build.mutation<ApiResponse<CpSettings>, Partial<CpSettings>>({
      query: (body) => ({ url: `${BASE}/stages/settings`, method: 'PUT', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpStages', 'CpMeta', 'CpStageLog']),
    }),
    cpStageLog: build.query<ApiResponse<CpStageLogEntry[]>, void>({
      query: () => `${BASE}/stages/log`,
      providesTags: ['CpStageLog'],
    }),
    cpSources: build.query<ApiResponse<CpSource[]>, void>({
      query: () => `${BASE}/sources`,
      providesTags: ['CpSources'],
    }),
    cpSaveSource: build.mutation<ApiResponse<CpSource>, { id?: string; body: { name?: string; isActive?: boolean } }>({
      query: ({ id, body }) => ({ url: id ? `${BASE}/sources/${id}` : `${BASE}/sources`, method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpSources', 'CpMeta', 'CpStageLog']),
    }),
    /** Partner Leads → Filters: every lead field and Custom Field with its operators and choices. */
    cpFilterFields: build.query<ApiResponse<{ fields: FilterField[] }>, void>({
      query: () => `${BASE}/leads/filter-fields`,
      providesTags: ['CpMeta', 'CpCustomFields'],
    }),
    /** Partner Leads → My Saved Filters: the caller's own. */
    cpSavedFilters: build.query<ApiResponse<SavedFilter[]>, void>({
      query: () => `${BASE}/leads/saved-filters`,
      providesTags: ['CpSavedFilters'],
    }),
    cpSaveFilter: build.mutation<ApiResponse<SavedFilter>, { name: string; params: Record<string, string> }>({
      query: (body) => ({ url: `${BASE}/leads/saved-filters`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpSavedFilters']),
    }),
    cpDeleteSavedFilter: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `${BASE}/leads/saved-filters/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpSavedFilters']),
    }),
    /** Lead Stages → Custom Fields: every field (switched-off ones too) and the types. */
    cpCustomFields: build.query<ApiResponse<{ fields: CpCustomField[]; types: CpCustomFieldType[] }>, void>({
      query: () => `${BASE}/custom-fields`,
      providesTags: ['CpCustomFields'],
    }),
    cpCreateCustomField: build.mutation<ApiResponse<CpCustomField>, CpCustomFieldBody>({
      query: (body) => ({ url: `${BASE}/custom-fields`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCustomFields', 'CpMeta', 'CpStageLog']),
    }),
    cpUpdateCustomField: build.mutation<ApiResponse<CpCustomField>, { id: string; body: Partial<CpCustomFieldBody> & { isActive?: boolean } }>({
      query: ({ id, body }) => ({ url: `${BASE}/custom-fields/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCustomFields', 'CpMeta', 'CpStageLog']),
    }),
    cpReorderCustomFields: build.mutation<ApiResponse<CpCustomField[]>, string[]>({
      query: (ids) => ({ url: `${BASE}/custom-fields/order`, method: 'PUT', body: { ids } }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCustomFields', 'CpMeta', 'CpStageLog']),
    }),
    /** Bulk Upload → "+ Create new custom field…" (Import on Partner Leads is enough). */
    cpImportCreateCustomField: build.mutation<ApiResponse<CpCustomField>, CpCustomFieldBody>({
      query: (body) => ({ url: `${BASE}/leads/import/custom-fields`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpCustomFields', 'CpMeta', 'CpStageLog']),
    }),

    // ---------------------------------------------------------------- Target Manager (counted on every fetch)
    cpTargets: build.query<ApiListResponse<CpTarget>, CpTargetListParams>({
      query: (params) => ({ url: `${BASE}/targets`, params: cleanParams(params) }),
      providesTags: ['CpTargets'],
    }),
    // the banner on Partner Leads: polled, so marked as background (it must not keep an idle session alive)
    cpMyTargets: build.query<ApiResponse<CpTarget[]>, void>({
      query: () => ({ url: `${BASE}/targets/mine`, headers: { 'X-Background': '1' } }),
      providesTags: ['CpTargets'],
    }),
    cpTargetOptions: build.query<ApiResponse<CpTargetOptions>, void>({
      query: () => `${BASE}/targets/options`,
      providesTags: ['CpTargets', 'CpStages'],
    }),
    cpCreateTarget: build.mutation<ApiResponse<CpTarget>, CpTargetBody>({
      query: (body) => ({ url: `${BASE}/targets`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpTargets']),
    }),
    cpUpdateTarget: build.mutation<ApiResponse<CpTarget>, { id: string; body: Partial<CpTargetBody> }>({
      query: ({ id, body }) => ({ url: `${BASE}/targets/${id}`, method: 'PUT', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpTargets']),
    }),
    cpCancelTarget: build.mutation<ApiResponse<CpTarget>, string>({
      query: (id) => ({ url: `${BASE}/targets/${id}/cancel`, method: 'POST' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpTargets']),
    }),

    // ---------------------------------------------------------------- Reports (same shapes as the student Reports)
    cpReportCatalog: build.query<ApiResponse<ReportDefinition[]>, void>({
      query: () => `${BASE}/reports`,
      providesTags: ['CpReports', 'CpStages'],
    }),
    cpReportData: build.query<ApiResponse<ReportResult>, { key: string; dateFrom: string; dateTo?: string; team?: string }>({
      query: ({ key, ...params }) => ({ url: `${BASE}/reports/${key}/data`, params: cleanParams(params) }),
      providesTags: ['CpReports', 'CpStages'],
      keepUnusedDataFor: 30,
    }),
    cpReportSchedules: build.query<ApiResponse<ReportSchedule[]>, void>({
      query: () => `${BASE}/reports/schedules`,
      providesTags: ['CpReportSchedules'],
    }),
    cpCreateReportSchedule: build.mutation<ApiResponse<ReportSchedule>, ReportScheduleBody>({
      query: (body) => ({ url: `${BASE}/reports/schedules`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpReportSchedules']),
    }),
    cpUpdateReportSchedule: build.mutation<ApiResponse<ReportSchedule>, { id: string; body: Partial<ReportScheduleBody> }>({
      query: ({ id, body }) => ({ url: `${BASE}/reports/schedules/${id}`, method: 'PUT', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpReportSchedules']),
    }),
    cpDeleteReportSchedule: build.mutation<ApiResponse<{ _id: string }>, string>({
      query: (id) => ({ url: `${BASE}/reports/schedules/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, error) => (error ? [] : ['CpReportSchedules', 'CpReportRuns']),
    }),
    // sends at once (the request waits for the email), so the run comes back sent or failed
    cpRunReportSchedule: build.mutation<ApiResponse<ReportRun>, string>({
      query: (id) => ({ url: `${BASE}/reports/schedules/${id}/run`, method: 'POST' }),
      invalidatesTags: ['CpReportSchedules', 'CpReportRuns'],
    }),
    cpReportRuns: build.query<ApiListResponse<ReportRun>, Record<string, unknown>>({
      query: (params) => ({ url: `${BASE}/reports/runs`, params: cleanParams(params) }),
      providesTags: ['CpReportRuns'],
    }),
    cpResendReportRun: build.mutation<ApiResponse<ReportRun>, string>({
      query: (id) => ({ url: `${BASE}/reports/runs/${id}/resend`, method: 'POST' }),
      invalidatesTags: ['CpReportSchedules', 'CpReportRuns'],
    }),
  }),
})

export const {
  useCpMetaQuery,
  useCpFilterFieldsQuery,
  useCpSavedFiltersQuery,
  useCpSaveFilterMutation,
  useCpDeleteSavedFilterMutation,
  useCpLeadsQuery,
  useCpStageCountsQuery,
  useLazyCpCheckDuplicateQuery,
  useCpLeadQuery,
  useCpCreateLeadMutation,
  useCpUpdateLeadMutation,
  useCpDeleteLeadMutation,
  useCpSendCredentialsMutation,
  useCpProfileQuery,
  useCpSaveProfileMutation,
  useCpPricingQuery,
  useCpSavePricingMutation,
  useCpResetPricingMutation,
  useCpDefaultPricingQuery,
  useCpSaveDefaultPricingMutation,
  useCpAssignMutation,
  useCpImportMutation,
  useCpImportPreviewMutation,
  useCpImportValidateMutation,
  useCpLogMutation,
  useCpTimelineQuery,
  useCpHistoryQuery,
  useCpNotesQuery,
  useCpAddNoteMutation,
  useCpMessagesQuery,
  useCpMessageOptionsQuery,
  useCpPreviewMessageMutation,
  useCpSendMessageMutation,
  useCpWhatsAppChatQuery,
  useCpSendWhatsAppTextMutation,
  useCpCancelScheduledMutation,
  useCpUploadCallProofMutation,
  useCpReplaceCallProofsMutation,
  useCpBulkOptionsQuery,
  useCpBulkPreviewMutation,
  useCpBulkSendMutation,
  useCpCampaignsQuery,
  useCpCampaignQuery,
  useCpCancelCampaignMutation,
  useCpAutomationsQuery,
  useCpSaveAutomationMutation,
  useCpDeleteAutomationMutation,
  useCpDocumentsQuery,
  useCpUploadDocumentMutation,
  useCpDeleteDocumentMutation,
  useCpLeadFollowUpsQuery,
  useCpCreateFollowUpMutation,
  useCpFollowUpsQuery,
  useCpFollowUpSummaryQuery,
  useCpUpdateFollowUpMutation,
  useCpStagesQuery,
  useCpCreateStageMutation,
  useCpUpdateStageMutation,
  useCpDeleteStageMutation,
  useCpReorderStagesMutation,
  useCpUpdateSettingsMutation,
  useCpStageLogQuery,
  useCpSourcesQuery,
  useCpSaveSourceMutation,
  useCpCustomFieldsQuery,
  useCpCreateCustomFieldMutation,
  useCpUpdateCustomFieldMutation,
  useCpReorderCustomFieldsMutation,
  useCpImportCreateCustomFieldMutation,
  useCpTargetsQuery,
  useCpMyTargetsQuery,
  useCpTargetOptionsQuery,
  useCpCreateTargetMutation,
  useCpUpdateTargetMutation,
  useCpCancelTargetMutation,
  useCpReportCatalogQuery,
  useCpReportDataQuery,
  useCpReportSchedulesQuery,
  useCpCreateReportScheduleMutation,
  useCpUpdateReportScheduleMutation,
  useCpDeleteReportScheduleMutation,
  useCpRunReportScheduleMutation,
  useCpReportRunsQuery,
  useCpResendReportRunMutation,
} = consultantsApi
