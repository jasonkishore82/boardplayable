// The details the Privacy Policy, the Terms and the copyright (DMCA) notice show.
// TODO(owner): fill in every [BRACKETED] value before launch. Keep it in step with backend/app/config.py
// (POSTAL_ADDRESS), which marketing emails would need.

export const LEGAL = {
  /** The person or business that runs Board Playable (the data controller / data fiduciary). */
  operator: '[YOUR NAME OR BUSINESS NAME]',
  /** Where people send privacy, data export and deletion requests. */
  contactEmail: '[YOUR CONTACT EMAIL]',
  postalAddress: '[YOUR POSTAL ADDRESS]',
  /** Copyright (DMCA) agent. In the US, register the agent with the Copyright Office (dmca.copyright.gov). */
  dmcaAgent: {
    name: '[DMCA AGENT NAME]',
    email: '[DMCA AGENT EMAIL]',
    address: '[DMCA AGENT POSTAL ADDRESS]',
  },
  /** Grievance officer for India's DPDP Act (can be the operator). */
  grievanceOfficer: '[GRIEVANCE OFFICER NAME AND EMAIL]',
  /** Country whose courts and law apply to the Terms. */
  governingLaw: '[YOUR COUNTRY / STATE]',
  updated: '16 December 2026',
} as const
