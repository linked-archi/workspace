/**
 * One workspace per page may route through the URL (history or hash); the others route in memory
 * (WD-9, Req 1.8). Two routers on one URL would each take the other's addresses for their own.
 */
let owner: object | null = null;

export function claimUrlRouting(claimant: object): boolean {
  if (owner !== null && owner !== claimant) return false;
  owner = claimant;
  return true;
}

export function releaseUrlRouting(claimant: object): void {
  if (owner === claimant) owner = null;
}

export function urlRoutingOwner(): object | null {
  return owner;
}
