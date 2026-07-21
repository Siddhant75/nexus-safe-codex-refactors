import { evaluateProposalHealth } from './proposal-health'
import type { AnalysisResult, ProposalHealth, RefactorContract, ReviewResult, Runbook } from '../shared/types'

interface ProposalEvidenceInput {
  contract: RefactorContract
  runbook: Runbook
  baseline: AnalysisResult
  proposal: AnalysisResult
  review: Pick<ReviewResult, 'changedFiles' | 'fingerprint'>
}

export interface ProposalEvidenceRefresh {
  health: ProposalHealth
  proposalFingerprint?: string
}

export function refreshProposalEvidence(input: ProposalEvidenceInput): ProposalEvidenceRefresh | undefined {
  const validation = input.runbook.proposalValidation
  if (!validation) return undefined
  const canAdoptLegacyEvidence = !input.runbook.proposalFingerprint && input.runbook.status === 'completed' && validation.status === 'passed'
  const proposalFingerprint = input.runbook.proposalFingerprint ?? (canAdoptLegacyEvidence ? input.review.fingerprint : undefined)
  const validationCurrent = validation.status === 'passed' && proposalFingerprint === input.review.fingerprint
  return {
    proposalFingerprint,
    health: evaluateProposalHealth({
      contract: input.contract,
      baseline: input.baseline,
      proposal: input.proposal,
      validation,
      changedFiles: input.review.changedFiles,
      codexStatus: input.runbook.status,
      validationCurrent,
      lastValidatedAt: validation.recordedAt
    })
  }
}
