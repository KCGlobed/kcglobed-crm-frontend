/** Where the lead a message went to opens: a Channel Partners lead under /app/consultants, a student lead under /app/leads. */
export function leadPath(lead: { _id: string; section?: 'consultants' }): string {
  return lead.section === 'consultants' ? `/app/consultants/leads/${lead._id}` : `/app/leads/${lead._id}`
}
