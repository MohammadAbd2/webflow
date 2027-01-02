// Show a contract as signed only when both project parties have recorded signatures.
export function contractDisplayStatus(contract) {
  if (!['approved_pending_signatures', 'signed'].includes(contract.status)) return contract.status;

  const signedUserIds = new Set((contract.signatures || []).map((signature) => String(signature.user_id)));
  const partyIds = [contract.project_client_id, contract.project_owner_id]
    .filter((userId) => userId != null)
    .map(String);
  const hasBothParties =
    partyIds.length === 2 &&
    partyIds[0] !== partyIds[1] &&
    partyIds.every((userId) => signedUserIds.has(userId));

  if (hasBothParties) return 'signed';
  return partyIds.some((userId) => signedUserIds.has(userId)) ? 'partially signed' : 'unsigned';
}

// Work is ready after an administrator's final approval and both parties' signatures.
export function ownerAgreementReadyForWork(contract, clientId, ownerId) {
  if (
    !contract ||
    contract.status !== 'approved' ||
    clientId == null ||
    ownerId == null ||
    String(clientId) === String(ownerId)
  ) {
    return false;
  }
  const signedUserIds = new Set((contract.signatures || []).map((signature) => String(signature.user_id)));
  return [clientId, ownerId].every((userId) => signedUserIds.has(String(userId)));
}

// Explain which agreement step is preventing project delivery from starting.
export function ownerAgreementLockMessage(contracts, clientId, ownerId) {
  const projectContracts = contracts || [];
  const ownerAgreement = [...projectContracts]
    .filter((contract) => String(contract.uploaded_by) === String(ownerId))
    .sort((left, right) => Number(right.version) - Number(left.version) || Number(right.id) - Number(left.id))[0];
  if (!ownerAgreement) {
    const hasSignedClientProposal = projectContracts.some((contract) => {
      if (String(contract.uploaded_by) !== String(clientId) || contract.status !== 'signed') return false;
      const signedUserIds = new Set((contract.signatures || []).map((signature) => String(signature.user_id)));
      return [clientId, ownerId].every((userId) => signedUserIds.has(String(userId)));
    });
    return hasSignedClientProposal
      ? 'The signed client proposal does not replace a product-owner agreement. The product owner must send an agreement, then an administrator approves it for signatures, both parties sign, and an administrator gives final approval.'
      : 'The product owner must send an agreement, then an administrator approves it for signatures, both parties sign, and an administrator gives final approval.';
  }
  if (!['approved_pending_signatures', 'signed', 'approved'].includes(ownerAgreement.status)) {
    return 'The product-owner agreement must be approved by an administrator for signatures before work can start.';
  }
  if (!ownerAgreementReadyForWork(ownerAgreement, clientId, ownerId)) {
    const signedUserIds = new Set((ownerAgreement.signatures || []).map((signature) => String(signature.user_id)));
    const hasBothSignatures = [clientId, ownerId].every((userId) => signedUserIds.has(String(userId)));
    if (!hasBothSignatures) {
      return 'Both the client and product owner must sign the approved product-owner agreement before final approval.';
    }
    return 'The fully signed product-owner agreement must receive final approval from an administrator before work can start.';
  }
  return '';
}