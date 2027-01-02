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
export function projectContractReadyForWork(contract, clientId, ownerId) {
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

// Explain which contract step is preventing project delivery from starting.
export function projectContractLockMessage(contracts, clientId, ownerId) {
  const projectContracts = contracts || [];
  const latestContract = [...projectContracts]
    .sort((left, right) => Number(right.version) - Number(left.version) || Number(right.id) - Number(left.id))[0];
  if (!latestContract) {
    return 'A project contract must be uploaded, approved by an administrator, and signed by both parties before work can start.';
  }
  const signedUserIds = new Set((latestContract.signatures || []).map((signature) => String(signature.user_id)));
  const hasBothSignatures = [clientId, ownerId].every((userId) => signedUserIds.has(String(userId)));
  if (latestContract.status !== 'approved') {
    if (hasBothSignatures) {
      return 'The fully signed project contract must receive final approval from an administrator before work can start.';
    }
    if (['approved_pending_signatures', 'signed'].includes(latestContract.status)) {
      return 'Both the client and product owner must sign the contract before an administrator gives final approval.';
    }
    return 'An administrator must approve the project contract for signatures before work can start.';
  }
  if (!projectContractReadyForWork(latestContract, clientId, ownerId)) {
    return 'Both the client and product owner must sign the approved project contract before work can start.';
  }
  return '';
}