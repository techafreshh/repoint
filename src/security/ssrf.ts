import { lookup } from 'node:dns/promises';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/**
 * Outbound target address policy: a probe may only connect to globally
 * routable addresses. The decision is made on resolved addresses, never on the
 * hostname string, so alternate IPv4 encodings, IPv6 forms and DNS answers are
 * all judged the same way.
 */

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface ResolveOptions {
  family?: number;
  hints?: number;
}

export type ResolveHost = (hostname: string, options?: ResolveOptions) => Promise<ResolvedAddress[]>;

export interface AddressPolicyOptions {
  /** Test-only: local fixtures listen on loopback. Production never sets it. */
  allowPrivateTargets?: boolean;
  resolve?: ResolveHost;
}

export type BlockedReason = 'private-address' | 'unresolved' | 'unsupported-protocol';

export const BLOCKED_DETAILS: Readonly<Record<BlockedReason, string>> = {
  'private-address': 'blocked: non-public address',
  unresolved: 'blocked: host did not resolve',
  'unsupported-protocol': 'blocked: unsupported protocol',
};

export function blockedDetail(reason: BlockedReason): string {
  return BLOCKED_DETAILS[reason];
}

export class BlockedTargetError extends Error {
  readonly code = 'ERR_BLOCKED_TARGET';
  readonly reason: BlockedReason;

  constructor(reason: BlockedReason) {
    // Fixed text only: a resolved address, internal status or redirect host
    // must never reach a stored health detail.
    super(blockedDetail(reason));
    this.name = 'BlockedTargetError';
    this.reason = reason;
  }
}

const SPECIAL_USE = new BlockList();

const IPV4_SPECIAL_USE: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const IPV6_SPECIAL_USE: ReadonlyArray<readonly [string, number]> = [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
];

for (const [network, prefix] of IPV4_SPECIAL_USE) SPECIAL_USE.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of IPV6_SPECIAL_USE) SPECIAL_USE.addSubnet(network, prefix, 'ipv6');

/** URL hostnames arrive bracketed for IPv6 and may carry a trailing root dot. */
export function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase();
  const unbracketed = lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower;
  return unbracketed.endsWith('.') ? unbracketed.slice(0, -1) : unbracketed;
}

/** Fails closed: anything that is not a recognizable address is blocked. */
export function isBlockedAddress(address: string): boolean {
  const normalized = normalizeHostname(address);
  const family = isIP(normalized);
  if (family === 0) return true;
  return SPECIAL_USE.check(normalized, family === 6 ? 'ipv6' : 'ipv4');
}

const systemResolve: ResolveHost = async (hostname, options = {}) => {
  const family = options.family === 4 || options.family === 6 ? options.family : 0;
  return lookup(hostname, { all: true, verbatim: true, family, hints: options.hints });
};

async function resolveAddresses(
  hostname: string,
  options: ResolveOptions,
  policy: AddressPolicyOptions,
): Promise<ResolvedAddress[]> {
  const literalFamily = isIP(hostname);
  if (literalFamily !== 0) return [{ address: hostname, family: literalFamily }];

  let addresses: ResolvedAddress[];
  try {
    addresses = await (policy.resolve ?? systemResolve)(hostname, options);
  } catch {
    throw new BlockedTargetError('unresolved');
  }
  if (addresses.length === 0) throw new BlockedTargetError('unresolved');
  return addresses;
}

function requestedFamily(family: number | 'IPv4' | 'IPv6' | undefined): number {
  if (family === 'IPv4') return 4;
  if (family === 'IPv6') return 6;
  return family === 4 || family === 6 ? family : 0;
}

/**
 * Throws unless the URL is http(s) and every address its host resolves to is
 * public. Called before a request is built and again on every redirect hop.
 */
export async function assertPublicUrl(url: URL, options: AddressPolicyOptions = {}): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BlockedTargetError('unsupported-protocol');
  }
  if (options.allowPrivateTargets === true) return;

  const addresses = await resolveAddresses(normalizeHostname(url.hostname), {}, options);
  if (addresses.some(({ address }) => isBlockedAddress(address))) {
    throw new BlockedTargetError('private-address');
  }
}

/**
 * The connect-time half of the policy: Node calls this immediately before it
 * opens the socket, so a DNS answer that changed after the URL pre-check is
 * still judged. Signature matches `net.LookupFunction`.
 */
export function createGuardedLookup(options: AddressPolicyOptions = {}): LookupFunction {
  return (hostname, lookupOptions, callback) => {
    const family = requestedFamily(lookupOptions.family);
    resolveAddresses(normalizeHostname(hostname), { family, hints: lookupOptions.hints }, options)
      .then((addresses) => {
        const usable = family === 0 ? addresses : addresses.filter((item) => item.family === family);
        const [first] = usable;
        if (first === undefined) throw new BlockedTargetError('unresolved');
        if (
          options.allowPrivateTargets !== true &&
          usable.some(({ address }) => isBlockedAddress(address))
        ) {
          throw new BlockedTargetError('private-address');
        }
        // autoSelectFamily passes all: true and expects the whole array back.
        if (lookupOptions.all === true) callback(null, usable);
        else callback(null, first.address, first.family);
      })
      .catch((error: unknown) => {
        callback(error instanceof Error ? error : new Error('lookup failed'), '', 0);
      });
  };
}
